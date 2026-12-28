#!/bin/bash
# Tries the pause of three seconds: every test without a browser, every browser test, and the broken versions of it.
set -uo pipefail
export CI=true DEBIAN_FRONTEND=noninteractive; mkdir -p out; f=0
sudo apt-get update -qq >/dev/null; sudo apt-get install -y -qq --no-install-recommends clang-19 lld-19 libc6-dev jq unzip curl xvfb fluxbox xdotool ffmpeg procps dbus dbus-x11 fonts-dejavu-core fonts-noto-color-emoji >/dev/null
curl -fsSL https://downloads.vivaldi.com/stable/vivaldi-stable_8.3.4191.64-1_amd64.deb -o ~/vivaldi.deb && sudo apt-get install -y -qq ~/vivaldi.deb >/dev/null 2>&1
curl -fsSL https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.112/linux64/chrome-linux64.zip -o ~/chrome.zip && unzip -q ~/chrome.zip -d ~
export VIVALDI=/opt/vivaldi/vivaldi CHROME_FOR_TESTING=$HOME/chrome-linux64/chrome; $CHROME_FOR_TESTING --version; $VIVALDI --version
( source scripts/env.sh && scripts/build.sh ) >out/build.txt 2>&1 || { tail -40 out/build.txt; exit 1; }
source scripts/env.sh 2>/dev/null; set +e
(cd tests && npm ci --ignore-scripts --no-audit --no-fund --silent)
show() { for r in build/results/*.json; do jq -c --arg n "$(basename $r .json)" '.cases//{}|to_entries[]|select(.value.pass==false)|[$n,.key,.value]' $r 2>/dev/null | cut -c1-900; jq -c --arg n "$(basename $r .json)" 'select(.user.untouched==false)|[$n,"USER",.user]' $r 2>/dev/null | cut -c1-600; done; for r in build/results/*.err; do [ -s $r ] && { echo "== $r"; tail -5 $r | cut -c1-2500; }; done; }
case "$1" in
  m*) for i in 1 2 3 4; do (while :; do :; done) & done; node tests/mcp-start.mjs "$PWD/build/undertab" 480; exit 0;;
  f*) export ARM=untouched; [ $((${1#f} % 4)) = 0 ] && ARM=early; p=; for k in chrome vivaldi; do ( s=$(date +%s); timeout 175 node tests/browser/knock.mjs $k first >out/$k.json 2>out/$k.err; c=$?; echo "RUN 1 $k-first exit=$c $(( $(date +%s) - s ))s"; grep -a "^DIAG" out/$k.err | cut -c1-2500; grep -aE "presses lost|did not answer|opened again|first page|never asked for" out/$k.err | cut -c1-300; [ $c = 0 ] || { grep -vE "^ +at |^$" out/$k.err | cut -c1-900; jq -c '.cases//{}|to_entries[]|select(.value.pass==false)' out/$k.json 2>/dev/null | cut -c1-900; } ) & p="$p $!"; done; wait $p; exit 0;;
  h*)
    n=${1#h}; [ $((n % 2)) = 0 ] && { echo LOADED; for i in 1 2 3; do (while :; do :; done) & done; }; mkdir -p build/results
    for i in $(seq 9); do rm -rf ~/.cache/vivaldi ~/.cache/google-chrome* ~/.cache/fontconfig ~/.cache/mesa*; sync; echo 3 | sudo tee /proc/sys/vm/drop_caches >/dev/null
      p=; for k in chrome vivaldi; do ( for part in first user host; do s=$(date +%s); timeout 175 node tests/browser/knock.mjs $k $part >out/$i-$k-$part.json 2>out/$i-$k-$part.err; c=$?; echo "RUN $i $k-$part exit=$c $(( $(date +%s) - s ))s"; grep -aE "presses lost|notifications at once" out/$i-$k-$part.err | cut -c1-300; [ $c = 0 ] || { grep -vE "^ +at |^$" out/$i-$k-$part.err | cut -c1-900; jq -c '.cases//{}|to_entries[]|select(.value.pass==false)' out/$i-$k-$part.json 2>/dev/null | cut -c1-900; }; done ) & p="$p $!"; done; wait $p; done; exit 0;;
  node) sudo apt-get install -y -qq --no-install-recommends openssh-server openssh-client >/dev/null; sudo install -d -m 755 /run/sshd; node --test tests/*.test.mjs >out/node.txt 2>&1 || f=1; grep -E "^ℹ (tests|pass|fail|skipped)|^✖" out/node.txt | sort -u; [ $f = 0 ] || grep -A25 -E "^✖" out/node.txt | cut -c1-400 | head -120; exit $f;;
  broken) for n in "does not come by itself" "its step comes up" "hidden with the other steps" "while the question is there does not count" "any number of questions about who" "as the window comes to the front"; do node tests/browser/broken.mjs "$n" </dev/null 2>&1 | cut -c1-600; [ "${PIPESTATUS[0]}" = 0 ] || f=1; done; exit $f;;
  g1) n="soon alone ask handoff message moments steps";;
  g2) n="messaging typing keys frames clicks outline fill press cookies recover";;
  g3) n="hostile newtabs popups hangs away open calls price screens";;
  g4) n="stop chain windows speed picture many redraw stacks upload download";;
  g5) n="nested script through attack";;
  g6|c*) n="soon secrets paused guess late dialogs knock";;
esac
time tests/browser/run-all.sh $n </dev/null || f=1; show
[ "$1" = g1 ] && { jq -c ".cases" build/results/*-soon.json | cut -c1-3500; for k in chrome vivaldi; do node tests/browser/soon.mjs $k out/pics >/dev/null 2>&1; done; }
exit $f
