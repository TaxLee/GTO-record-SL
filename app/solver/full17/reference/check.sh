#!/usr/bin/env bash
# Given a full strategy checkpoint and evaluate17's matching prefix, run the full EFG comparison.
# Run serially. Example: bash check.sh /tmp/run17/100/os400.bin /tmp/verification/100/os400
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
export OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 OMP_NUM_THREADS=1
SOURCE=$(realpath "$1")
DEST=$(realpath -m "$2")
PREFIX=${3:-${SOURCE%.bin}}
test -f "$PREFIX.txt" && test -f "$PREFIX.rows" || { echo "missing audit rows: $PREFIX" >&2; exit 1; }
if [ ! -f "$HERE/panel.so" ] || [ "$HERE/panel.cpp" -nt "$HERE/panel.so" ]; then
 g++ -O3 -march=native -mprefer-vector-width=512 -std=c++17 -ffp-contract=off -fPIC -shared "$HERE/panel.cpp" -o "$HERE/panel.so"
fi
POCKET_CASE="$(dirname "$SOURCE")" python -u "$HERE/freeze.py" "$SOURCE" "$DEST"
export POCKET_CASE="$DEST"
python -u "$HERE/audit.py"
python -u "$HERE/compare_rows.py" "$PREFIX"
