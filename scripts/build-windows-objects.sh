#!/bin/bash
# Writes the host as LLVM IR for Windows and proves every part compiles. Linking needs the Windows
# SDK, so scripts/windows-spike.ps1 does that on Windows from build/windows/.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$root"
rm -rf build/windows
mkdir -p build
blood --db build/store-win build host.main --emit ir --target x86_64-pc-windows-msvc -o build/windows
objects=$(mktemp -d); trap 'rm -rf "$objects"' EXIT
flags=$(sed -n 's/^cflags: //p' build/windows/MANIFEST.txt)
ls build/windows/*.ll | xargs -P"$(nproc)" -I{} sh -c "\"$BLOOD_CC\" -c $flags \"\$1\" -o \"$objects/\$(basename \"\$1\").obj\"" _ {}
echo "$(ls "$objects" | wc -l) Windows objects compiled"
