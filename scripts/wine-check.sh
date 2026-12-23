#!/bin/bash
# Links the Windows objects against MinGW's libraries and runs the protocol tests under Wine,
# and then `install` and `uninstall` against Wine's registry.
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
printf 'int _fltused = 1;\n__asm__(".text\\n.globl __chkstk\\n__chkstk: jmp ___chkstk_ms\\n");\n' > "$work/shim.c"
$gcc -c "$work/shim.c" -o "$work/shim.o"
ld.lld-19 -m i386pep --subsystem console --stack 8388608 -o "$work/host.exe" "$lib/crt2.o" "$gcclib/crtbegin.o" "$work/shim.o" "$work"/*.obj \
  -L"$lib" -L"$gcclib" --start-group -lmingw32 -lgcc -lmingwex -lmsvcrt -lkernel32 -lsynchronization -lbcrypt -lws2_32 -ladvapi32 -luser32 -lucrt --end-group "$gcclib/crtend.o"
printf '#!/bin/sh\nexec wine "%s" "$@"\n' "$work/host.exe" > "$work/host"; chmod +x "$work/host"
wine wineboot -i >/dev/null 2>&1
HOST_PROGRAM=$work/host node --test "$root/tests/host-protocol.test.mjs"

# What `install` writes in the registry, and that `uninstall` takes that back and leaves what others have.
under='HKCU\Software\Google\Chrome\NativeMessagingHosts'
has() { wine reg query "$1" >/dev/null 2>&1; }
must() { echo "$1"; shift; "$@" || { echo "FAILED"; exit 1; }; }
not() { ! "$@"; }
must "nothing there before" not has "$under"
must "a try changes nothing" "$work/host" install --browser vivaldi --dry-run
must "still nothing there" not has "$under"
must "install" "$work/host" install --browser vivaldi
must "the key is there" has "$under\\undertab.host"
must "and points to a file that names this program" sh -c 'grep -rql "host.exe" "$1" --include=undertab.host.json' _ "$WINEPREFIX/drive_c/users"
must "uninstall" "$work/host" uninstall
must "the keys above it are gone as well" not has 'HKCU\Software\Google'
wine reg add "$under\\somebody.else" /ve /d x /f >/dev/null 2>&1
must "install beside another program" "$work/host" install --browser chrome
must "uninstall" "$work/host" uninstall
must "ours is gone" not has "$under\\undertab.host"
must "the other one's is not" has "$under\\somebody.else"
echo "install and uninstall under Wine: passed"

# A command line as Windows gives it, with letters that its old code page has in another way.
cat > "$work/line.c" <<'C'
#include <stdio.h>
#include <windows.h>
int main(int c, char **v) {
  STARTUPINFOW s = { sizeof s }; PROCESS_INFORMATION p; wchar_t line[600]; DWORD code;
  swprintf(line, 600, L"\"%hs\" script 1 \"\x00e6\x00f8\x00e5\" --frame", v[1]);
  if (!CreateProcessW(0, line, 0, 0, 1, 0, 0, 0, &s, &p)) return 9;
  WaitForSingleObject(p.hProcess, 9999); GetExitCodeProcess(p.hProcess, &code); return code;
}
C
$gcc "$work/line.c" -o "$work/line.exe"
said=$(wine "$work/line.exe" "Z:${work//\//\\}\\host.exe" 2>&1 || true)
must "letters outside ASCII are taken" sh -c '! echo "$1" | grep -q UTF-8 && echo "$1" | grep -q -- --frame' _ "$said"
echo "all under Wine: passed"
