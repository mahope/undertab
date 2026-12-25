#!/bin/bash
# Makes two folders to try on a real computer, and publishes nothing:
#   build/package/undertab-linux/    the extension and the program
#   build/package/undertab-windows/  the extension and the program's parts, which link.ps1 puts together there
# Both also hold the tests that can run beside somebody's own browser. How to use them: docs/install.md, which
# is in each folder. FILES.txt has the SHA-256 of every file, to compare after the folder has been moved.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$root"
[ "${1:-}" = built ] || { scripts/build.sh & main=$!; scripts/build-windows-objects.sh & windows=$!; wait $main; wait $windows; (cd tests && npm ci --ignore-scripts --no-audit --no-fund --silent); }
for part in build/undertab build/windows/bootstrap.ps1 extension/dist/worker.js tests/node_modules; do [ -e "$part" ] || { echo "$part is missing; run scripts/package.sh without 'built'" >&2; exit 1; }; done
out=build/package; rm -rf "$out"
version=$(sed -n 's/.*VERSION: str = "\(.*\)"/\1/p' cli/name.blood) commit=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)

# The tests find what they need by the repository's own folders, so `trial` looks like it.
trial() {
  local to=$1/trial
  mkdir -p "$to"/{tests,cli,extension/src,scripts}
  cp cli/name.blood "$to/cli/"; cp extension/src/name.ts "$to/extension/src/"
  cp -r extension/dist "$to/extension/dist"
  cp tests/package.json tests/host.mjs tests/client.mjs tests/host-protocol.test.mjs "$to/tests/"
  mkdir "$to/tests/browser"; cp tests/browser/*.{mjs,js} "$to/tests/browser/"
  # The frameworks that the test pages are written in, without what only a compiler reads.
  tar -C tests -cf - --exclude='*.map' --exclude='*.d.ts' --exclude='*.d.cts' --exclude='*.d.mts' --exclude='*.md' --exclude='.bin' \
    --exclude='@types' --exclude='@modelcontextprotocol' --exclude='@opentelemetry' --exclude='zod' --exclude='jose' --exclude='@babel' node_modules | tar -C "$to/tests" -xf -
}
common() {
  cp -r extension/dist "$1/extension"; cp LICENSE "$1/"; cp docs/install.md "$1/INSTALL.md"
  echo "undertab $version, $commit" > "$1/VERSION.txt"
}
sums() { (cd "$1" && find . -type f ! -name FILES.txt -print0 | sort -z | xargs -0 sha256sum > FILES.txt); }

linux=$out/undertab-linux; mkdir -p "$linux"
common "$linux"; trial "$linux"
cp build/undertab "$linux/undertab"
cp scripts/linux-trial.sh "$linux/trial/scripts/"
printf '#!/bin/bash\n# trial.sh <vivaldi|chrome> <the browser program> [test...]\nhere=$(cd "$(dirname "$0")" && pwd)\nHOST_PROGRAM=$here/undertab exec "$here/trial/scripts/linux-trial.sh" "$@"\n' > "$linux/trial.sh"
chmod +x "$linux/trial.sh"
sums "$linux"

windows=$out/undertab-windows; mkdir -p "$windows/program"
common "$windows"; trial "$windows"
# Everything the compiler wrote, whatever it is: a new version can add a kind of file that linking needs.
find build/windows -maxdepth 1 -type f ! -name bootstrap.sh -exec cp {} "$windows/program/" \;
cp scripts/windows-link.ps1 "$windows/link.ps1"; cp scripts/windows-trial.ps1 "$windows/trial.ps1"
rmdir "$windows/trial/scripts"
sums "$windows"

(cd "$out" && for p in undertab-linux undertab-windows; do python3 -c 'import shutil,sys; shutil.make_archive(sys.argv[1], "zip", ".", sys.argv[1])' "$p"; done)
du -sh "$out"/*
