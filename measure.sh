#!/bin/bash
# node: tests without a browser. again: the tests that failed once, many times. all: every browser test.
set -uo pipefail
export CI=true DEBIAN_FRONTEND=noninteractive; mkdir -p out; f=0
sudo apt-get update -qq >/dev/null; sudo apt-get install -y -qq --no-install-recommends clang-19 lld-19 libc6-dev jq unzip curl xvfb fluxbox xdotool ffmpeg procps dbus dbus-x11 fonts-dejavu-core fonts-noto-color-emoji >/dev/null
curl -fsSL https://downloads.vivaldi.com/stable/vivaldi-stable_8.3.4191.64-1_amd64.deb -o ~/vivaldi.deb && sudo apt-get install -y -qq ~/vivaldi.deb >/dev/null 2>&1
curl -fsSL https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.112/linux64/chrome-linux64.zip -o ~/chrome.zip && unzip -q ~/chrome.zip -d ~
export VIVALDI=/opt/vivaldi/vivaldi CHROME_FOR_TESTING=$HOME/chrome-linux64/chrome; $CHROME_FOR_TESTING --version; $VIVALDI --version
( source scripts/env.sh && scripts/build.sh ) >out/build.txt 2>&1 || { tail -40 out/build.txt; exit 1; }
source scripts/env.sh 2>/dev/null; set +e
(cd tests && npm ci --ignore-scripts --no-audit --no-fund --silent)
export DEBIAN_FRONTEND=noninteractive
if [ "$1" = harm ] || [ "$1" = ways ]; then
  # Both on the program as it is in 0.0.5.
  git fetch -q --depth 1 origin eb2fa973b72d6b54cbe798c27f4abe7295a1a562 && git checkout -q FETCH_HEAD -- extension/src && (cd extension && npm run --silent build)
  for t in 1 2; do for b in vivaldi chrome; do timeout 240 node tests/browser/presses.mjs $b $1 </dev/null 2>&1 | cut -c1-900; done; done
  exit 0
fi
if [ "$1" = clicks ] || [ "$1" = clickguards ]; then
  if [ "$1" = clickguards ]; then
    node --test tests/approved.test.mjs tests/drawn.test.mjs tests/redraw.test.mjs >out/node.txt 2>&1; rc=$?; grep -E '^ℹ (pass|fail)|✖' out/node.txt; [ $rc = 0 ] || f=1
    for n in "a real click is made twice" "a real click that was not made is said to be" "the pointer is not said to have come" "not looked at again after a yes" "an empty tab for a minimized window" "nothing is done for a tab that is not drawn" "a window that is not drawn gets no picture"; do node tests/browser/broken.mjs "$n" </dev/null 2>&1 | cut -c1-600; [ "${PIPESTATUS[0]}" = 0 ] || f=1; done
    exit $f
  fi
  for t in $(seq 10); do
    tests/browser/run-all.sh away many </dev/null || f=1
    mkdir -p out/$t; cp build/results/* out/$t/
    for r in build/results/*-many.json; do echo "$(basename $r .json) $(jq -c "[.user.untouched,(.cases|map_values([.pass,.of,.slow,.slowest]))]" $r)"; done
    for r in build/results/*.json; do jq -c --arg n "$(basename $r .json)" '.cases//{}|to_entries[]|select(.value.pass==false)|[$n,.key,.value]' $r 2>/dev/null | cut -c1-1500; done
    [ $t = 1 ] && for r in build/results/*-away.json; do echo "$(basename $r .json) $(jq -c .cases $r | cut -c1-3000)"; done
  done
  exit $f
fi
# end of clicks
if [ "$1" = node ]; then
  sudo apt-get install -y -qq --no-install-recommends openssh-server openssh-client >/dev/null; sudo install -d -m 755 /run/sshd
  node --test tests/*.test.mjs >out/node.txt 2>&1; rc=$?; echo "node tests exit $rc"; [ $rc = 0 ] || f=1
  grep -E '^# (tests|pass|fail|skipped)|^not ok|^✖|^ℹ (tests|pass|fail|skipped)' out/node.txt | sort -u | head -40; [ $rc = 0 ] || grep -A25 -E '^✖|^not ok' out/node.txt | cut -c1-400 | head -120
  for i in $(seq 20); do node --test tests/cancel.test.mjs >out/cancel-$i.txt 2>&1 && echo "cancel $i green" || { echo "cancel $i RED"; tail -30 out/cancel-$i.txt | cut -c1-300; f=1; }; done
  for m in "cancel" "goes on"; do node tests/mutants-mcp.mjs "$m" >out/mutant.txt 2>&1; rc=$?; tail -5 out/mutant.txt | cut -c1-400; echo "broken server exit $rc"; [ $rc = 0 ] || f=1; done
  node tests/browser/broken.mjs applied || f=1
  exit $f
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
