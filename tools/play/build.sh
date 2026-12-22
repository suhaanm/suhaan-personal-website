#!/usr/bin/env bash
# Compile the /play page's engine to WebAssembly, with and without SIMD (older iPhones need the second).
# Needs Emscripten: put its em++ on the PATH, or run  EMXX=<emsdk>/upstream/emscripten/em++ tools/play/build.sh
set -euo pipefail
cd "$(dirname "$0")"
OUT=../../site/assets/play
FLAGS="-O3 -std=c++17 -fno-exceptions -fno-rtti --no-entry -sSTANDALONE_WASM -sINITIAL_MEMORY=8MB -sSTACK_SIZE=256KB -sFILESYSTEM=0"
${EMXX:-em++} $FLAGS -msimd128 play.cpp -o $OUT/engine-simd.wasm
${EMXX:-em++} $FLAGS play.cpp -o $OUT/engine.wasm
ls -l $OUT
