#!/bin/bash
# Prepares a disposable sandbox: virtual display, Vivaldi, browse 0.1.5 and 0.5.1 and their extensions.
set -uo pipefail
mkdir -p ~/p && cd ~/p
export DEBIAN_FRONTEND=noninteractive
sudo apt-get update -qq >/dev/null 2>&1
sudo apt-get install -y -qq --no-install-recommends xvfb fluxbox xdotool imagemagick unzip jq curl procps python3 >/dev/null 2>&1; echo "apt $?"
url=$(curl -sL https://vivaldi.com/download/ | grep -oE 'https://downloads.vivaldi.com/stable/vivaldi-stable_8[^"]+amd64.deb' | sort -u | head -1)
echo "vivaldi: $url"
curl -fsSL "$url" -o vivaldi.deb && sudo apt-get install -y -qq ./vivaldi.deb >/dev/null 2>&1; echo "vivaldi $?"
vivaldi --version
node --version
for v in 0.1.5 0.5.1; do
  mkdir -p "b$v" "e$v"
  npm install --silent --no-fund --no-audit --prefix "b$v" "@opencode/browse@$v" 2>&1 | tail -2
  curl -fsSL "https://github.com/anomalyco/browse/releases/download/v$v/browse-extension-$v.zip" -o "e$v.zip"
  curl -fsSL "https://github.com/anomalyco/browse/releases/download/v$v/SHA256SUMS" | grep "browse-extension-$v.zip" | sed "s/browse-extension-$v.zip/e$v.zip/" | sha256sum -c -
  unzip -qo "e$v.zip" -d "e$v"; find "e$v" -maxdepth 2 -name manifest.json
  find "b$v" -path '*linux-x64*' -name browse -type f | head -2
done
uname -r; nproc; free -g | head -2
