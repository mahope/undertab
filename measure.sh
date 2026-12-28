#!/bin/bash
# node: tests without a browser. again: the tests that failed once, many times. all: every browser test.
set -uo pipefail
export CI=true DEBIAN_FRONTEND=noninteractive; mkdir -p out; f=0
sudo apt-get update -qq >/dev/null; sudo apt-get install -y -qq --no-install-recommends clang-19 lld-19 libc6-dev jq unzip curl xvfb fluxbox xdotool ffmpeg procps dbus dbus-x11 fonts-dejavu-core fonts-noto-color-emoji >/dev/null
if [ "$1" = race ] || [ "$1" = guards ]; then
  ( source scripts/env.sh && scripts/build.sh ) >out/build.txt 2>&1 || { tail -60 out/build.txt; exit 1; }
  source scripts/env.sh 2>/dev/null; set +e
  (cd tests && npm ci --ignore-scripts --no-audit --no-fund --silent)
  sudo prlimit --pid $$ --nofile=65536 || true
  if [ "$1" = guards ]; then
    for m in "a cancelled call" "yes goes before" "click goes before" "first answer goes before"; do node tests/mutants-mcp.mjs "$m" >out/mutant.txt 2>&1; rc=$?; tail -6 out/mutant.txt | cut -c1-600; echo "broken server exit $rc"; [ $rc = 0 ] || f=1; done
    load() { for i in $(seq $(( $(nproc) * 8 ))); do ( while :; do :; done ) & done; }
    turn() { r=0; for i in $(seq $2); do node --test tests/$1.test.mjs >out/$1-$3-$i.txt 2>&1 || { r=$((r+1)); grep -hE "^✖|!==|never came" out/$1-$3-$i.txt | sort -u | head -6 | cut -c1-240; }; done; echo "CANCEL $3 $1: $r of $2 red"; [ $r = 0 ] || f=1; }
    turn cancel 20 quiet; turn mcp 10 quiet
    load; turn cancel 30 busy; kill $(jobs -p) 2>/dev/null
    exit $f
  fi
  for v in before after; do
    d=build/trace-$v; mkdir -p $d; cp -r cli $d/cli; [ $v = before ] && git show 2691cf9e210a15f369130e48df7efe8ff98f464b:cli/call.blood >$d/cli/call.blood
    printf 'Workspace {\n    members: ["cli"]\n}\n' >$d/workspace.blood
    python3 trace-patch.py $d && (cd $d && blood --db store build host.main -o undertab) >out/trace-$v.txt 2>&1 || { tail -40 out/trace-$v.txt; exit 1; }
  done
  for v in before after; do HOST_PROGRAM=$PWD/build/trace-$v/undertab timeout 600 node tests/trace.mjs "$v quiet" 6000 || f=1; done
  for i in $(seq $(( $(nproc) * 8 ))); do ( while :; do :; done ) & done
  for v in before after; do HOST_PROGRAM=$PWD/build/trace-$v/undertab timeout 1500 node tests/trace.mjs "$v busy" 6000 || f=1; done
  kill $(jobs -p) 2>/dev/null
  exit $f
fi
# end of race
curl -fsSL https://downloads.vivaldi.com/stable/vivaldi-stable_8.3.4191.64-1_amd64.deb -o ~/vivaldi.deb && sudo apt-get install -y -qq ~/vivaldi.deb >/dev/null 2>&1
curl -fsSL https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.112/linux64/chrome-linux64.zip -o ~/chrome.zip && unzip -q ~/chrome.zip -d ~
export VIVALDI=/opt/vivaldi/vivaldi CHROME_FOR_TESTING=$HOME/chrome-linux64/chrome; $CHROME_FOR_TESTING --version; $VIVALDI --version
( source scripts/env.sh && scripts/build.sh ) >out/build.txt 2>&1 || { tail -40 out/build.txt; exit 1; }
source scripts/env.sh 2>/dev/null; set +e
(cd tests && npm ci --ignore-scripts --no-audit --no-fund --silent)
export DEBIAN_FRONTEND=noninteractive
if [ "$1" = node ]; then
  sudo apt-get install -y -qq --no-install-recommends openssh-server openssh-client >/dev/null; sudo install -d -m 755 /run/sshd
  node --test tests/*.test.mjs >out/node.txt 2>&1; rc=$?; echo "node tests exit $rc"; [ $rc = 0 ] || f=1
  grep -E '^# (tests|pass|fail|skipped)|^not ok|^✖|^ℹ (tests|pass|fail|skipped)' out/node.txt | sort -u | head -40; [ $rc = 0 ] || grep -A25 -E '^✖|^not ok' out/node.txt | cut -c1-400 | head -120
  for i in $(seq 20); do node --test tests/cancel.test.mjs >out/cancel-$i.txt 2>&1 && echo "cancel $i green" || { echo "cancel $i RED"; tail -30 out/cancel-$i.txt | cut -c1-300; f=1; }; done
  for m in "yes goes before" "click goes before" "first answer goes before"; do node tests/mutants-mcp.mjs "$m" >out/mutant.txt 2>&1; rc=$?; tail -5 out/mutant.txt | cut -c1-400; echo "broken server exit $rc"; [ $rc = 0 ] || f=1; done
  node tests/browser/broken.mjs applied || f=1
  exit $f
fi
if [ "$1" = quick ]; then
  mkdir -p build/results
  mkdir -p old; git show 2691cf9e210a15f369130e48df7efe8ff98f464b:tests/mcp.test.mjs | sed 's#assert.equal(b.seen.length, n + 2)#if (b.seen.length !== n + 2) console.log("SENT", version, b.seen.length - n, JSON.stringify(ends.slice(-2)));  assert.equal(b.seen.length, n + 2)#' >tests/old-mcp.test.mjs
  sudo prlimit --pid $$ --nofile=65536 || true
  turn() { r=0; for i in $(seq $2); do node --test --test-name-pattern "a cancelled request stops|cancelled first" tests/$1.test.mjs >out/$1-$i.txt 2>&1 || { r=$((r+1)); grep -hE "SENT|Expected|!==|never came" out/$1-$i.txt | sort -u | head -4 | cut -c1-200; }; done; echo "CANCEL $3 $1: $r of $2 red"; }
  turn old-mcp 20 quiet; turn mcp 20 quiet
  for i in $(seq $(( $(nproc) * 8 ))); do ( while :; do :; done ) & done
  turn old-mcp 80 busy; turn mcp 80 busy; turn cancel 40 busy
  kill $(jobs -p) 2>/dev/null
  exit 0
fi
if [ "$1" = broken ]; then
  for n in "nothing is done for a tab that is not drawn" "the empty tab is left" "the empty tab comes in front" "an empty tab for a minimized window" "a window that is not drawn gets no picture" "a secret left in a picture"; do node tests/browser/broken.mjs "$n" </dev/null 2>&1 | cut -c1-600; [ "${PIPESTATUS[0]}" = 0 ] || f=1; done
  exit $f
fi
turns=1 want=; [ "$1" = again ] && turns=6 want="many redraw stacks picture away knock"
for t in $(seq $turns); do
  tests/browser/run-all.sh $want </dev/null || f=1
  mkdir -p out/$t; cp build/results/* out/$t/
  for r in build/results/*-redraw.json; do echo "$(basename $r .json) $(jq -c . $r | cut -c1-1800)"; done
  for r in build/results/*-many.json; do echo "$(basename $r .json) $(jq -c "[.user.untouched,(.cases|map_values([.pass,.of,.slow,.slowest]))]" $r)"; done
  for r in build/results/*.json; do jq -c --arg n "$(basename $r .json)" '.cases//{}|to_entries[]|select(.value.pass==false)|[$n,.key,.value]' $r 2>/dev/null | cut -c1-1500; done
  for r in build/results/*.err; do [ -s $r ] && { echo "== $r"; tail -12 $r | cut -c1-400; }; done
done
[ "$1" = all ] && for k in chrome vivaldi; do jq -c '[.kind,.cases,.unexpected,.knownButDone]' build/results/$k-clicks-click.json; jq -c 'del(.sample)' build/results/$k-typing-page.json | cut -c1-600; done
exit $f
