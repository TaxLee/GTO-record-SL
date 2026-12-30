#!/usr/bin/env bash
# Pocket 1.7 / Linux x86-64 / Bash, GNU coreutils, GCC with OpenMP, Python 3.12.
# Start in the extracted project root. Use an empty virtual environment:
#   S="$(realpath solver)"
#   python -m pip install -r "$S/position15/requirements.txt"
#   git clone --branch console https://github.com/bupticybee/TexasSolver.git ts15
#   git -C ts15 checkout --detach 02c8021ee1307c18aa1e76b772c6ae1451601bc6
#   for p in "$S/pocket-cfrplus.patch" "$S/pocket-dcfr-reach.patch" "$S/position15/pocket-weighted-flop.patch"; do
#       git -C ts15 apply --check "$p" && git -C ts15 apply "$p" || exit 1
#   done
#   make -C ts15 -f "$S/texas_console.mk" -j1
#   bash "$S/full17/reproduce_full17.sh" ./job17 ts15/console_solver ts15
#
# Argument 2 must be the v1.5 JSON-snapshot executable, with upstream resources/
# next to it. Argument 3 is a local git repo containing the pinned upstream commit.
# The extra native regression uses a separate in-job checkout of that commit.
# Omit argument 3 only to skip that extra binary-snapshot regression. The full
# runs, small OpenSpiel and DCFR comparisons, and native river checks still run.
# Allow space for checkpoints (~20 GiB recommended), plus ~2 GiB in /tmp for
# paired17's C++ tmpfile(). This script neither edits solver/ nor deploys a site.
set -euo pipefail
if (( $# < 2 || $# > 3 )); then
    echo "Usage: bash $0 NEW_DIRECTORY V15_JSON_CONSOLE [TEXASSOLVER_GIT_REPO]" >&2
    exit 2
fi
here=$(cd "$(dirname "$0")" && pwd)
POCKET_SOLVER=$(realpath "${POCKET_SOLVER:-$here/..}")
export POCKET_SOLVER POCKET_FULL17="$POCKET_SOLVER/full17"
export OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 OMP_NUM_THREADS="${OMP_NUM_THREADS:-2}"
export PYTHONDONTWRITEBYTECODE=1 LC_ALL=C
unset PYTHONOPTIMIZE POCKET_RUNOUT POCKET_SNAPSHOTS POCKET_DEPTH POCKET_CASE POCKET_AUDIT_ONLY POCKET_AUDIT_RANGES
job=$(realpath -m "$1")
console=$(realpath "$2")
rev=02c8021ee1307c18aa1e76b772c6ae1451601bc6
if [[ ! -x "$console" || ! -s "$(dirname "$console")/resources/compairer/card5_dic_sorted.txt" ]] ||
   ! grep -aq POCKET_DEPTH "$console" || ! grep -aq POCKET_SNAPSHOTS "$console" || ! grep -aq POCKET_RUNOUT "$console"; then
    echo "Expected v1.5 JSON console and its upstream dictionary. See the three patches at the top of this script." >&2
    exit 2
fi
if (( $# == 3 )); then
    upstream=$(realpath "$3")
    git -C "$upstream" cat-file -e "$rev^{commit}"
fi
cd "$POCKET_FULL17"
python -c 'import main17, paired17, eval7, treys, numpy, pyspiel, scipy; assert __debug__'
mkdir "$job"
run="$job/run17"
out="$job/final17"
mkdir "$run" "$out" "$job/reference" "$job/tmp"
export TMPDIR="$job/tmp"
# check.sh compiles panel.so next to its sources. Give it a private build tree.
cp reference/*.py reference/panel.cpp reference/check.sh "$job/reference/"
flags=(-O3 -std=c++17 -march=native -mprefer-vector-width=512 -ffp-contract=off -fopenmp)
g++ "${flags[@]}" dcfr.cpp -o "$run/dcfr"
g++ "${flags[@]}" evaluate17.cpp -o "$run/ev"
g++ "${flags[@]}" proof/trace_dcfr.cpp -o "$run/trace_dcfr"
bash compile.sh "$run"
python -u paired17.py "$run/pair"
python -u prepare17.py "$run" small100 small200 100 200 100_200 200_100

# Regressions preserve the three-street menu and all physical runouts with 3 x 4 holdings.
for depth in 100 200; do
    small="$run/small$depth"
    OMP_NUM_THREADS=1 "$run/trace_dcfr" "$small"
    python proof/verify_dcfr.py "$small" > "$out/dcfr$depth.json"
    steps=(1 2 4 10 20 50 100)
    OMP_NUM_THREADS=1 "$run/os17" "$small" "${steps[@]}"
    python -u reference/small.py "$small" "$out/small$depth.json" "${steps[@]}"
done
if (( $# == 3 )); then
    git clone --no-checkout --no-hardlinks "$upstream" "$job/ts-native"
    git -C "$job/ts-native" checkout --detach "$rev"
    bash native/reproduce17.sh "$job/ts-native" "$run/dcfr" "$job/native"
fi

audit_profile() {
    local folder=$1 name=$2
    "$run/ev" "$folder" "$folder/$name.bin" "$folder/$name.bin" "$folder/$name"
    head -1 "$folder/$name.txt"
}

# Each solver runs from its initial state. All snapshot numbers below are explicit.
for depth in 100 200 100_200 200_100; do
    root="$run/$depth"
    dest="$out/$depth"
    mkdir "$dest"
    ts_steps=(150 300 450 600)
    tc=300,450,600
    ts=ts600
    if [[ $depth == 200 || $depth == 200_100 ]]; then
        ts_steps+=(800)
        tc=450,600,800
        ts=ts800
    fi
    "$run/dcfr" "$root" "${ts_steps[@]}" > "$root/logts"
    names=()
    for n in "${ts_steps[@]}"; do
        audit_profile "$root" "ts$n"
        names+=("ts$n")
    done
    if [[ $depth == 100_200 || $depth == 200_100 ]]; then
        # Counterfactual controls with the preflop weights swapped. No scored items.
        python -u inspect17.py "$root" "${names[@]}"
        cp "$root/$ts.json" "$dest/$ts.json"
        printf '%s\n' "$ts" > "$dest/last"
        continue
    fi

    # os17 atomically publishes os1000.bin and checks stopOS every ten iterations.
    # At 100 BB take os1000 if three-street NashConv <= 0.09 chips (= 0.1% of 90).
    # Otherwise take os1200. The 200 BB run uses os1200 unconditionally.
    "$run/os17" "$root" 200 400 600 800 1000 1200 2>&1 |
    while IFS= read -r line; do
        printf '%s\n' "$line" >> "$root/logos"
        if [[ $depth == 100 && -s "$root/os1000.bin" && ! -s "$root/os1000.txt" ]]; then
            audit_profile "$root" os1000
            if awk 'NR==1 {exit ($4<=.09 ? 0 : 1)}' "$root/os1000.txt"; then
                touch "$root/stopOS"
            fi
        fi
    done
    os=os1200
    oc=800,1000,1200
    if [[ $depth == 100 && -e "$root/stopOS" ]]; then
        os=os1000
        oc=600,800,1000
    fi
    for n in 200 400 600 800 1000 1200; do
        [[ -s "$root/os$n.txt" ]] || audit_profile "$root" "os$n"
        if [[ os$n == "$os" ]]; then break; fi
    done
    printf '%s %s\n' "$ts" "$os" > "$dest/last"
    mkdir "$dest/ref"
    for profile in "$ts" "$os"; do
        bash "$job/reference/check.sh" "$root/$profile.bin" "$dest/ref/$profile"
    done
    python -u paired17.py "$root" "$ts" "$os" "$run/pair" "$run/ev"
    python -u main17.py "$root" "$tc" "$oc" "$dest/main"
    python -u turn/turn.py "$root" "$ts" "$os" "$dest/turn" --steps 500 1000 2000 --bins "$job/turn-bin"
    python -u turn/turn_cross.py "$dest/turn" --all
    python -u local17.py "$dest/turn"
    if (( $# == 3 )); then
        python -u turn/native_turn.py "$dest/turn/ts" "$job/ts-native/console_solver" "$dest/turn/native-ts" --steps 2 500 --port "$job/turn-bin/ts"
    fi
    python -u river17.py "$root" "$ts" "$os" "$dest/river" "$console" --deal 9h2d
    python -u local17.py "$dest/river"
done
printf 'Completed. Checkpoints and audits in %s, analysis and filtered exercises in %s\n' "$run" "$out"
bash weight17.sh "$job"
python collect17.py "$job" "$job/export"
python verify17.py --data "$job/export/data" --web "$job/export"
