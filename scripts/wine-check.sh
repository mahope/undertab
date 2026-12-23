#!/bin/bash
# Links the Windows objects against MinGW's libraries and runs the protocol tests under Wine.
# A hint about the Windows code paths, not proof: Wine is not Windows and this is not the real CRT.
# Needs clang-19, lld-19, gcc-mingw-w64-x86-64-posix and wine64. Run build-windows-objects.sh first.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$root/build/windows"
gcc=x86_64-w64-mingw32-gcc-posix
lib=/usr/x86_64-w64-mingw32/lib; gcclib=$(dirname "$($gcc -print-libgcc-file-name)")
work=$(mktemp -d)
export WINEPREFIX=$work/wine WINEDEBUG=-all WINEDLLOVERRIDES="mscoree=;mshtml="
trap 'wineserver -k || true; rm -rf "$work"' EXIT
flags=$(sed -n 's/^cflags: //p' MANIFEST.txt)
ls *.ll | xargs -P"$(nproc)" -I{} sh -c "\"$BLOOD_CC\" -c $flags \"\$1\" -o \"$work/\$1.obj\"" _ {}
# Two symbols the Microsoft runtime has and MinGW names differently.
printf 'int _fltused = 1;\n__asm__(".globl __chkstk\\n__chkstk: jmp ___chkstk_ms\\n");\n' > "$work/shim.c"
$gcc -c "$work/shim.c" -o "$work/shim.o"
ld.lld-19 -m i386pep --subsystem console --stack 8388608 -o "$work/host.exe" "$lib/crt2.o" "$gcclib/crtbegin.o" "$work/shim.o" "$work"/*.obj \
  -L"$lib" -L"$gcclib" --start-group -lmingw32 -lgcc -lmingwex -lmsvcrt -lkernel32 -lsynchronization -lbcrypt -lws2_32 -ladvapi32 -luser32 -lucrt --end-group "$gcclib/crtend.o"
printf '#!/bin/sh\nexec wine "%s" "$@"\n' "$work/host.exe" > "$work/host"; chmod +x "$work/host"
wine wineboot -i >/dev/null 2>&1
HOST_PROGRAM=$work/host node --test "$root/tests/host-protocol.test.mjs"
