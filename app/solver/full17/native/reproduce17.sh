#!/usr/bin/env bash
# TexasSolver native input and early-policy cross-check. Linux, gcc, Python 3.12.
set -euo pipefail
src="$(cd "$(dirname "$0")" && pwd)"
export POCKET_SOLVER="${POCKET_SOLVER:-$(realpath "$src/../..")}"
S=$POCKET_SOLVER
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
ts=$(realpath "${1:?First argument must point to clean TexasSolver console 02c8021 sources.}")
dcfr=$(realpath "${2:?Second argument must point to the compiled DCFR 1.7 executable.}")
job=$(realpath -m "${3:?Third argument must point to a new directory for output.}")
mkdir "$job"
for p in "$S"/pocket-cfrplus.patch "$S"/pocket-dcfr-reach.patch "$S"/position15/pocket-weighted-flop.patch "$src"/native-ranges17.patch "$S"/full16/tx/pocket-native-snapshot.patch;do
  git -C "$ts" apply --check "$p"
  git -C "$ts" apply "$p"
done
make -j1 -C "$ts" -f "$S/texas_console.mk"
python "$S/full17/prepare17.py" "$job" small100 small200
for d in small100 small200;do "$dcfr" "$job/$d" 1 2 4;done
python "$src/native17.py" "$job" --native "$ts/console_solver" --metadata
python "$src/native17.py" "$job" --native "$ts/console_solver"
python "$src/compare17.py" "$job"
python "$src/check_float17.py" "$job"
python "$src/trace17.py" "$job"
