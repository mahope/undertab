#!/bin/bash
# Downloads the pinned Blood compiler into .tools/ and prints its folder. Checks SHA-256 first.
set -euo pipefail
version=0.0.19
sha256=1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8
root=$(cd "$(dirname "$0")/.." && pwd)
dir=$root/.tools/blood-$version
if [ ! -x "$dir/blood" ]; then
  mkdir -p "$root/.tools"
  tmp=$(mktemp -d "$root/.tools/tmp.XXXXXX")
  trap 'chmod -R u+w "$tmp"; rm -rf "$tmp"' EXIT
  curl -fsSL "https://github.com/anomalyco/blood/releases/download/v$version/blood-$version-linux-x86_64.tar.gz" -o "$tmp/blood.tar.gz"
  echo "$sha256  $tmp/blood.tar.gz" | sha256sum -c - >&2
  mkdir "$tmp/blood"
  tar -xzf "$tmp/blood.tar.gz" -C "$tmp/blood"
  mv "$tmp/blood" "$dir"
fi
echo "$dir"
