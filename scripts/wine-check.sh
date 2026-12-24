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

# `key` closes the file while it is empty, and keeps no key in one that others can read. Wine's own icacls does
# nothing and its whoami knows no csv, so these stand in for them, with what they print on Windows. This icacls
# writes down what it is told, and gives the list in the file `list`.
cat > "$work/icacls.c" <<'C'
#include <stdio.h>
#include <string.h>
int main(int c, char **v) {
  FILE *f = fopen(v[1], "rb"), *o; long size = -1; char list[600] = ""; int i;
  if (f) { fseek(f, 0, SEEK_END); size = ftell(f); fclose(f); }
  if (c > 3 && !strcmp(v[2], "/save")) {
    if ((f = fopen("C:\\list", "rb"))) { fgets(list, 600, f); fclose(f); }
    if (!(o = fopen(v[3], "wb"))) return 1;
    for (i = 0; list[i]; i++) { fputc(list[i], o); fputc(0, o); }
    fclose(o); return 0;
  }
  o = fopen("C:\\told", "ab"); fprintf(o, "%ld", size);
  for (i = 2; i < c; i++) fprintf(o, " %s", v[i]);
  fprintf(o, "\n"); fclose(o); return 0;
}
C
drive=$WINEPREFIX/drive_c secret=AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8
save() { printf %s "$secret" | "$work/host" key helper --replace; }
key() { find "$drive/users" -path '*undertab*' -type f ! -name '*.host.json'; }
must "a key is not kept when Windows does not say who the user is" not save
must "and nothing of it is left" test -z "$(key)"
me=S-1-5-21-1-2-3-1001
cat > "$work/whoami.c" <<C
#include <stdio.h>
int main(void) { puts("\\"desk\\\\someone\\",\\"$me\\""); return 0; }
C
export WINEDLLOVERRIDES="$WINEDLLOVERRIDES;whoami.exe=n;icacls.exe=n"
$gcc "$work/whoami.c" -o "$drive/windows/system32/whoami.exe"
must "nor when it cannot be closed" not save # There is no icacls that may be used yet.
$gcc "$work/icacls.c" -o "$drive/windows/system32/icacls.exe"
printf 'D:PAI(A;;FA;;;SY)(A;;FA;;;BA)(A;;0x1200a9;;;S-1-5-21-1-2-3-1005)(A;;FA;;;%s)' "$me" > "$drive/list"
must "nor when others still can" not save
must "and nothing of it is left" test -z "$(key)"
printf 'D:PAI(A;;FA;;;SY)(A;;FA;;;BA)(A;;FA;;;%s)' "$me" > "$drive/list"
must "it is kept in a file that is closed" save
must "with the key in it" grep -q "$secret" "$(key)"
must "and the file was empty when it was closed" sh -c '! grep -v "^0 /inheritance:r /grant:r \*$2:F \*S-1-5-18:F \*S-1-5-32-544:F /q" "$1"' _ "$drive/told" "$me"
echo "all under Wine: passed"
