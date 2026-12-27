#!/bin/bash
# whole: outline, cookies and steps in both browsers. b0 to b3: a part of the broken versions each.
set -uo pipefail
export CI=true DEBIAN_FRONTEND=noninteractive; mkdir -p out; f=0
sudo apt-get update -qq >/dev/null; sudo apt-get install -y -qq --no-install-recommends clang-19 lld-19 libc6-dev jq unzip curl xvfb fluxbox xdotool ffmpeg procps dbus dbus-x11 fonts-dejavu-core fonts-noto-color-emoji >/dev/null
curl -fsSL https://downloads.vivaldi.com/stable/vivaldi-stable_8.3.4191.64-1_amd64.deb -o ~/vivaldi.deb && sudo apt-get install -y -qq ~/vivaldi.deb >/dev/null 2>&1
curl -fsSL https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.112/linux64/chrome-linux64.zip -o ~/chrome.zip && unzip -q ~/chrome.zip -d ~
export VIVALDI=/opt/vivaldi/vivaldi CHROME_FOR_TESTING=$HOME/chrome-linux64/chrome; $CHROME_FOR_TESTING --version; $VIVALDI --version
( source scripts/env.sh && scripts/build.sh ) >out/build.txt 2>&1 || { tail -40 out/build.txt; exit 1; }
source scripts/env.sh 2>/dev/null; set +e
(cd tests && npm ci --ignore-scripts --no-audit --no-fund --silent)
if [ "$1" = whole ] || [ "$1" = all ]; then
  want=; [ "$1" = whole ] && want="outline cookies steps"; tests/browser/run-all.sh $want </dev/null || f=1
  cp build/results/* out/
  for r in build/results/*.json; do echo "$(basename $r .json) $(jq -c '[.load,.failed,.of,.user.untouched,.cost]' $r 2>&1 | cut -c1-1200)"; jq -c '.cases|to_entries[]|select(.value.pass==false)' $r 2>/dev/null | cut -c1-1500; done
  for r in build/results/*.err; do [ -s $r ] && { echo "== $r"; tail -8 $r | cut -c1-400; }; done
  exit $f
fi
names=("what fades in is left out" "a fade that nobody waits for is told" "a fade judged by the wrong end" "a fade that ends halfway is told" "the first of two fades wins" "a fade out that comes later hides what is there now" "the name of a dialog that is not seen is told" "the name of a closed dialog is told" "what is around a slot does not count" "a box in what is not seen is answered" "a box about cookies that fades in is not seen" "rows kept while something fades in" "unseen text shown" "every element is asked for its animations" "reading has no end" "a page that was not read to its end looks as if it was" "a page hides what moves on it" "a text that nobody could look for is said to be missing")
for i in "${!names[@]}"; do
  [ "b$((i % 4))" = "$1" ] || continue
  node tests/browser/broken.mjs "${names[$i]}" </dev/null 2>&1 | tee -a out/broken.txt | cut -c1-500
  [ "${PIPESTATUS[0]}" = 0 ] || f=1
done
exit $f
