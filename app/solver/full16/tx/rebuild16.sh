#!/usr/bin/env bash
# From a clean copy of this directory underneath solver/, run e.g.
#   bash rebuild16.sh /path/to/fresh/TexasSolver 50 100 200 400
# Supply source at 02c8021 (console) with the original dictionaries.
set -euo pipefail
cd "$(dirname "$0")"
TS=$(realpath "${1:?provide a fresh TexasSolver source directory at 02c8021}"); shift
BASE=$(python -c "from setup16 import SOLVER;print(SOLVER)")
if [ "$#" -eq 0 ]; then set -- 50 100 200 400; fi
if [ -e cache/stop ]; then echo 'Use a fresh run directory or remove cache/stop before re-running.' >&2; exit 1; fi
export OPENBLAS_NUM_THREADS=1
unset POCKET_RUNOUT
python setup16.py
python prep16.py
cmp evidence/cmd.txt ref/cmd.txt
for p in "$BASE"/pocket-cfrplus.patch "$BASE"/pocket-dcfr-reach.patch "$BASE"/position15/pocket-weighted-flop.patch "$PWD"/pocket-native-snapshot.patch; do
    git -C "$TS" apply --check "$p"
    git -C "$TS" apply "$p"
done
make -C "$TS" -f "$BASE/texas_console.mk" -j2
(cd ref && POCKET_SNAPSHOTS='1 2 4' "$TS/console_solver" -i cmd.txt -r "$TS/resources" >native.log 2>&1)
g++ -O3 -march=native -mprefer-vector-width=512 -ffp-contract=off -std=c++17 -fopenmp replay16.cpp -o replay16
export OMP_NUM_THREADS=${OMP_NUM_THREADS:-3} OMP_WAIT_POLICY=PASSIVE
./replay16 cache/input.bin cache/step 1 2 4 "$@" | tee train.log
python export16.py --compare 1 2 4 --export "$@"
