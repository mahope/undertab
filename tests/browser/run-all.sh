#!/bin/bash
# Every browser test and measurement, about half an hour. Run it in tests/browser/sandbox/run.sh or on
# another disposable machine, never beside a profile in use.
#   VIVALDI=/path CHROME_FOR_TESTING=/path tests/browser/run-all.sh [name...]
# Names: messaging keys frames typing clicks outline fill press steps cookies recover hostile newtabs popups hangs away open calls nested price ask soon handoff message stop chain
#   alone windows moments screens speed picture many redraw stacks upload download script through attack secrets paused guess late dialogs knock. Without any, all of them.
# Needs Xvfb, fluxbox, xdotool and ffmpeg, and what scripts/build.sh has built. The two browsers run side
# by side, never two of one kind: with four Vivaldis at once on four cores, `nested` ran out of time.
# Each script takes about a minute at most. On a busy machine SLOWER=3 gives it three times as long before
# it is given up, and a whole number is needed. In `hangs` a password field may then also be unknown for
# longer, so the result that counts for that one is from a run without it.
# Results: build/results/<browser>-<test>.json
set -uo pipefail
cd "$(dirname "$0")/../.."
names=" ${*:-messaging keys frames typing clicks outline fill press steps cookies recover hostile newtabs popups hangs away open calls nested price ask soon handoff message stop chain alone windows moments screens speed picture many redraw stacks upload download script through attack secrets paused guess late dialogs knock} "
[ -x build/undertab ] && [ -f extension/dist/worker.js ] && [ -f build/policy.wasm ] && [ -d tests/node_modules ] || { echo "run scripts/build.sh, and npm ci --ignore-scripts in tests/" >&2; exit 1; }
mkdir -p build/results
one() { # result name, script, arguments
  local name=$1; shift
  if timeout $((175 * ${SLOWER:-1})) node "tests/browser/$1.mjs" "${@:2}" > "build/results/$name.json" 2> "build/results/$name.err"
  then echo "done   $name"; else echo "FAILED $name: $(grep -m1 -E 'Error|limit' "build/results/$name.err")"; return 1; fi
}
browser() {
  local kind=$1 failed=0
  want() { [[ $names == *" $1 "* ]]; }
  want messaging && { one "$kind-messaging" messaging "$kind" profile || failed=1; one "$kind-messaging-home" messaging "$kind" home || failed=1; }
  want typing && { one "$kind-typing-page" typing "$kind" page || failed=1; one "$kind-typing-debugger" typing "$kind" debugger || failed=1; }
  [ "$kind" = vivaldi ] && real="" || real=debugger_click # In Vivaldi it is never made.
  want clicks && for m in click $real; do one "$kind-clicks-$m" clicks "$kind" "$m" || failed=1; done
  want newtabs && for m in click $real; do one "$kind-newtabs-$m" newtabs "$kind" "$m" || failed=1; done
  want nested && [ -n "$real" ] && for m in one random; do one "$kind-nested-real-$m" nested "$kind" real "$m" || failed=1; done
  want nested && { for m in one random; do one "$kind-nested-$m" nested "$kind" "$m" || failed=1; done
    for p in 0 1 2 3; do one "$kind-nested-two-$p" nested "$kind" two "$p" 4 || failed=1; done
    for p in 0 1 2 3 4 5 6 7 8 9 10 11; do one "$kind-nested-three-$p" nested "$kind" three "$p" 12 || failed=1; done; }
  want screens && for m in panel pages knock files; do one "$kind-screens-$m" screens "$kind" "$m" || failed=1; done
  want stop && for m in stop pause last; do one "$kind-stop-$m" stop "$kind" "$m" || failed=1; done
  want knock && for m in first user host; do one "$kind-knock-$m" knock "$kind" "$m" || failed=1; done
  want paused && for m in none pause stop visit; do one "$kind-paused-$m" paused "$kind" "$m" || failed=1; done
  want dialogs && for m in click itself frames ordinary; do one "$kind-dialogs-$m" dialogs "$kind" "$m" || failed=1; done
  want dialogs && [ -n "$real" ] && { one "$kind-dialogs-real" dialogs "$kind" real || failed=1; }
  want stacks && [ "$kind" = vivaldi ] && { one "$kind-stacks" stacks "$kind" || failed=1; }
  want chain && { one "$kind-chain-seen" chain "$kind" seen mcp || failed=1; one "$kind-chain-held-out" chain "$kind" held-out cli || failed=1; }
  want download && for m in get refuse led asks; do one "$kind-download-$m" download "$kind" "$m" || failed=1; done
  want script && { for m in run shut ends seen; do one "$kind-script-$m" script "$kind" "$m" || failed=1; done
    for m in opens left storage; do one "$kind-script-attacks-$m" script-attacks "$kind" "$m" || failed=1; done; }
  want attack && { one "$kind-attack-host" attack-host "$kind" || failed=1; one "$kind-attack-agents" attack-agents "$kind" || failed=1; for m in words reach; do one "$kind-attack-page-$m" attack-page "$kind" "$m" || failed=1; done; }
  for n in keys frames outline fill press steps cookies recover hostile popups hangs away open calls price ask soon handoff message alone windows moments speed picture many redraw upload through secrets guess late; do want $n && { one "$kind-$n" "$n" "$kind" || failed=1; }; done
  return $failed
}
browser chrome & a=$!
browser vivaldi & b=$!
wait $a; x=$?; wait $b; y=$?
exit $((x | y))
