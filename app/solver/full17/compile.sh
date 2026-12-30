#!/bin/bash
set -eu
g++ -std=c++17 -Ofast -fno-fast-math -ffp-contract=off -march=native -mprefer-vector-width=512 -fopenmp -funroll-loops -o "$1"/os17 plus17.cpp
