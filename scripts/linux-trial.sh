#!/bin/bash
# Tries everything in one browser with an empty profile in a folder of its own, and removes it all again.
#   scripts/linux-trial.sh <vivaldi|chrome> <the browser's program> [test...]
# A browser window opens on your screen for some minutes. Nothing is typed or clicked in it by itself, and no
# other profile is touched. Needs Node 22 or newer and what scripts/build.sh has built.
# Results: the folder named at the end, which is yours to delete.
set -euo pipefail
cd "$(dirname "$0")/.."
kind=${1:?vivaldi or chrome} program=$(command -v "${2:?the program of the browser}"); shift 2
dir=$(mktemp -d "${TMPDIR:-/tmp}/undertab-trial-XXXXXXXX")
trap 'rm -rf "$dir"' EXIT
export LAB_PLAIN=1 LAB_DIR=$dir LAB_PROFILE=$(basename "$dir") VIVALDI=$program CHROME_FOR_TESTING=$program
code=0; node tests/browser/trial.mjs "$kind" "$@" || code=$?
out=trial-results-$(date +%Y%m%d-%H%M%S)
cp -r "$dir/results" "$out"
echo "Results: $PWD/$out"
exit $code
