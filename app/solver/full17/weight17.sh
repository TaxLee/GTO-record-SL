#!/usr/bin/env bash
# Auxiliary reweighting for the 200 BB CFR+ average. The raw solution stays intact.
set -euo pipefail
run=$(realpath "$1/run17"); final=$(realpath "$1/final17")
src=$run/200; base=$run/smooth; dest=$final/smooth
mkdir -p "$base" "$dest"
for i in case.json public.bin map.npz meta.json ts450.txt ts450.rows ts600.txt ts600.rows ts800.txt ts800.rows ts800.bin;do
 if [[ ! -e "$base/$i" ]];then ln "$src/$i" "$base/$i";fi
done
for n in 800 1000 1200;do
 if [[ ! -s "$base/os$n.mixture.json" ]];then
  python late17.py "$src" 400 "$n" "$base/os$n.bin" --keep .05
 fi
 if [[ ! -s "$base/os$n.txt" ]];then
  "$run/ev" "$base" "$base/os$n.bin" "$base/os$n.bin" "$base/os$n"
 fi
done
python -u inspect17.py "$base" os800 os1000 os1200
if awk 'NR==1 {exit ($4>.09?0:1)}' "$src/os1200.txt" &&
    awk 'NR==1 {exit ($4<=.09?0:1)}' "$base/os1200.txt";then
    bash reference/check.sh "$base/os1200.bin" "$dest/ref/os1200"
    python -u paired17.py "$base" ts800 os1200 "$run/pair" "$run/ev"
    python -u main17.py "$base" 450,600,800 800,1000,1200 "$dest/main"
    python -u confirm17.py "$base" "$src" "$dest"
fi
