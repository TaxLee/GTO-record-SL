#!/usr/bin/env bash
# B1 only. bash scripts/b1/small.sh "$RUNNER_TEMP/small"
# Archive report/summary.json only. The disposable work area holds solver sources and binaries.
set -euo pipefail
[[ $# == 1 && -n $1 && ! -e $1 && ! -L $1 ]] || { echo "Expected one new output path" >&2; exit 2; }
[[ $(uname -sm) == "Linux x86_64" ]] || { echo "Requires Linux x86-64" >&2; exit 2; }
repo=$(realpath "$(dirname "$0")/../..")
job=$(realpath -m "$1")
[[ $job != "$repo" && $job != "$repo/"* ]] || { echo "Use an output directory outside the checkout" >&2; exit 2; }
mkdir "$job"
mkdir "$job/report" "$job/tmp"
export TMPDIR="$job/tmp" POCKET_SOLVER="$repo/app/solver" POCKET_FULL17="$repo/app/solver/full17"
export OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
unset PYTHONOPTIMIZE POCKET_RUNOUT POCKET_SNAPSHOTS POCKET_DEPTH POCKET_CASE POCKET_AUDIT_ONLY POCKET_AUDIT_RANGES
cd "$POCKET_FULL17"
python -c 'import sys, pyspiel, numpy, eval7, treys; assert sys.version_info[:2] == (3, 12) and __debug__'
flags=(-O3 -std=c++17 -march=native -mprefer-vector-width=512 -ffp-contract=off -fopenmp)
g++ "${flags[@]}" dcfr.cpp -o "$job/dcfr"
g++ "${flags[@]}" proof/trace_dcfr.cpp -o "$job/trace_dcfr"
bash compile.sh "$job"
python prepare17.py "$job" small100 small200
steps=(1 2 4 10 20 50 100)
for depth in 100 200; do
    small="$job/small$depth"
    "$job/trace_dcfr" "$small"
    python proof/verify_dcfr.py "$small" > "$job/dcfr$depth.json"
    "$job/os17" "$small" "${steps[@]}"
    python -u reference/small.py "$small" "$job/spiel$depth.json" "${steps[@]}"
done

rev=02c8021ee1307c18aa1e76b772c6ae1451601bc6
ts="$job/upstream"
git init -q "$ts"
git -C "$ts" fetch --depth=1 --no-tags https://github.com/bupticybee/TexasSolver.git "$rev"
git -C "$ts" checkout -q --detach "$rev"
test "$(git -C "$ts" rev-parse HEAD)" = "$rev"
test -s "$ts/resources/compairer/card5_dic_sorted.txt"
bash native/reproduce17.sh "$ts" "$job/dcfr" "$job/native"

# Check the new files, never the reference results under native/evidence.
python - "$job" "$rev" "${flags[*]}" <<'PY'
import hashlib
import json
import os
import platform
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path("native").resolve()))
from check_saved17 import check

job, rev, flags = Path(sys.argv[1]), *sys.argv[2:]
check(job / "native")
solver = Path(os.environ["POCKET_SOLVER"])
patches = ["pocket-cfrplus.patch", "pocket-dcfr-reach.patch", "position15/pocket-weighted-flop.patch",
           "full17/native/native-ranges17.patch", "full16/tx/pocket-native-snapshot.patch"]

def read(path):
    return json.loads(path.read_text())

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

result = {
    "scope": "B1 small-tree comparisons and native menu verification only",
    "source": os.environ.get("GITHUB_SHA"), "texasCommit": rev,
    "patches": {p: digest(solver / p) for p in patches},
    "python": platform.python_version(), "threads": 1,
    "gcc": subprocess.check_output(["g++", "-dumpfullversion"], text=True).strip(),
    "dcfrFlags": flags, "cfrPlusBuild": Path("compile.sh").read_text().splitlines()[-1],
    "nativeBuild": digest(solver / "texas_console.mk"), "nativeInputs": {}, "small": {},
}
for key in ("100", "200", "200_100", "100_200", "small100", "small200"):
    record = read(job / "native" / key / "native.json")
    result["nativeInputs"][key] = {k: v for k, v in record.items() if k != "case"}
    result["nativeInputs"][key]["caseSHA256"] = digest(job / "native" / key / "case.json")
for depth, count in [(100, 1889712), (200, 3478783)]:
    small = job / f"small{depth}"
    native = job / "native" / small.name
    proof = read(job / f"dcfr{depth}.json")
    spiel = read(job / f"spiel{depth}.json")
    assert read(small / "case.json") == read(native / "case.json") == spiel["case"]
    assert spiel["pairs"] == 6
    assert [r["t"] for r in proof["records"]] == [1, 2, 3, 4]
    assert [r["step"] for r in spiel["records"]] == [1, 2, 4, 10, 20, 50, 100]
    assert all(sum(r["n"]) == count for r in proof["records"])
    assert all(sum(s["n"] for s in r["policyByStreet"]) == count for r in spiel["records"])
    # Preserve the native program's pass flags, including known late numerical divergence.
    passed = [r["step"] for r in spiel["records"] if r["passed"]]
    result["small"][depth] = {
        "dcfr": proof, "openSpiel": spiel["records"], "openSpielVersion": spiel["version"],
        "openSpielMatchingSteps": passed, "texasComparison": read(native / "comparison.json"),
        "binary32Replay": read(native / "replay_float.json"),
        "inputs": {p: digest(small / p) for p in ("case.json", "meta.json", "public.bin", "map.npz")},
        "checkpoints": {p.name: digest(p) for pattern in ("ts*.bin", "os*.bin") for p in small.glob(pattern)},
    }
    print(f"{depth} BB: {count} comparisons per checkpoint, matching OpenSpiel steps {passed}")
(job / "report/summary.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
PY
