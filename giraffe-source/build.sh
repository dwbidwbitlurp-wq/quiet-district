#!/usr/bin/env bash
# Offline rebuild of the original animal, coat, glove and fabric assets.
# Run from any working directory with: bash giraffe-source/build.sh
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p work ../dist/assets/giraffe
export OMP_NUM_THREADS="${OMP_NUM_THREADS:-2}"
export VTK_SMP_MAX_THREADS="$OMP_NUM_THREADS"
export OPENBLAS_NUM_THREADS=1
export PYTHONDONTWRITEBYTECODE=1
im=magick
command -v magick >/dev/null || im=convert
for tool in python3 blender g++ "$im"; do
  command -v "$tool" >/dev/null || { printf 'Missing %s\n' "$tool" >&2; exit 1; }
done
python3 -c 'import numpy, scipy, vtk'
uv() {
  blender -b -t "$OMP_NUM_THREADS" --factory-startup --python-exit-code 1 \
    --python studio.py -- uv "$@"
}
compress() {
  local asset="$1" q="$2"
  "$im" "work/$asset.ppm" -quality "$q" -define webp:method=5 \
    "work/$asset.webp"
  mv "work/$asset.webp" "../dist/assets/giraffe/$asset.webp"
}
python3 sculpt.py
uv pack
uv lite
uv herd pack
python3 atlas.py body head bodyLite headLite bodyHerd headHerd
python3 pack.py
g++ -std=c++17 -O3 -ffast-math -fopenmp -Wall -Wextra coat.cpp -o work/coat
./work/coat body head bodyLite headLite bodyHerd headHerd
for name in body head; do compress "$name" 89; done
for name in bodyLite headLite; do compress "$name" 91; done
python3 herd.py
compress herd 86

python3 glove.py sculpt
uv glove pack
uv glove lite
python3 atlas.py glove gloveLite
python3 glove.py pack
python3 leather.py
for name in glove gloveLite canvas; do compress "$name" 91; done

python3 velvet.py
compress velvet 88

python3 traces.py
"$im" work/spoor.pam -quality 83 -define webp:method=5 work/spoor.webp
mv work/spoor.webp ../dist/assets/giraffe/spoor.webp

printf 'Rebuilt assets in dist/assets/giraffe/\n'


