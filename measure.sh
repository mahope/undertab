#!/bin/bash
# Which pages are not drawn?
set -uo pipefail
export CI=true DEBIAN_FRONTEND=noninteractive; mkdir -p out; f=0
sudo apt-get update -qq >/dev/null; sudo apt-get install -y -qq --no-install-recommends clang-19 lld-19 libc6-dev jq unzip curl xvfb fluxbox xdotool ffmpeg procps dbus dbus-x11 fonts-dejavu-core fonts-noto-color-emoji >/dev/null
curl -fsSL https://downloads.vivaldi.com/stable/vivaldi-stable_8.3.4191.64-1_amd64.deb -o ~/vivaldi.deb && sudo apt-get install -y -qq ~/vivaldi.deb >/dev/null 2>&1
curl -fsSL https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.112/linux64/chrome-linux64.zip -o ~/chrome.zip && unzip -q ~/chrome.zip -d ~
export VIVALDI=/opt/vivaldi/vivaldi CHROME_FOR_TESTING=$HOME/chrome-linux64/chrome; $CHROME_FOR_TESTING --version; $VIVALDI --version
( source scripts/env.sh && scripts/build.sh ) >out/build.txt 2>&1 || { tail -40 out/build.txt; exit 1; }
source scripts/env.sh 2>/dev/null; set +e
(cd tests && npm ci --ignore-scripts --no-audit --no-fund --silent)
[ "${3:-}" = nosleep ] && export NO_SLEEP=1; timeout 900 node tests/browser/helper.mjs vivaldi "$1" here 8 </dev/null || f=1
exit $f
