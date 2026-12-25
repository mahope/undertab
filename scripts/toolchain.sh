#!/bin/bash
# Downloads the pinned Blood compiler into .tools/ and prints its folder. Checks SHA-256 first.
set -euo pipefail
version=0.0.23
sha256=22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a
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
