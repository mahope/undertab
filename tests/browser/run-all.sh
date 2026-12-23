#!/bin/bash
# Every browser measurement of phase 0, about eight minutes. Run it on a disposable machine.
#   VIVALDI=/path CHROME_FOR_TESTING=/path tests/browser/run-all.sh [repeats of the click test]
# Needs Xvfb, fluxbox, xdotool and ffmpeg. The two browsers run side by side, never two of one kind.
# Results: build/results/<browser>-<test>.json
set -uo pipefail
cd "$(dirname "$0")/../.."
repeats=${1:-1}
scripts/build.sh && (cd tests && npm ci --ignore-scripts --no-audit --no-fund --silent) || exit 1
mkdir -p build/results
one() { # result name, script, arguments
  local name=$1; shift
  if timeout 115 node "tests/browser/$1.mjs" "${@:2}" > "build/results/$name.json" 2> "build/results/$name.err"
  then echo "done   $name"; else echo "FAILED $name: $(grep -m1 -E 'Error|limit' "build/results/$name.err")"; return 1; fi
}
browser() {
  local kind=$1 failed=0 n m
  one "$kind-messaging" messaging "$kind" profile || failed=1
  one "$kind-messaging-home" messaging "$kind" home || failed=1
  one "$kind-frames" frames "$kind" || failed=1
  one "$kind-typing-page" typing "$kind" page || failed=1
  one "$kind-typing-debugger" typing "$kind" debugger || failed=1
  for n in $(seq "$repeats"); do for m in plain_click click debugger_click; do
    one "$kind-clicks-$m-$n" clicks "$kind" "$m" || failed=1
  done; done
  return $failed
}
browser chrome & a=$!
browser vivaldi & b=$!
wait $a; x=$?; wait $b; y=$?
exit $((x | y))
