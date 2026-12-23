#!/bin/bash
# Builds the host, the policy module and the extension into build/ and extension/dist/.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$root"
mkdir -p build
# Separate stores, so the two builds can run side by side.
blood --db .blood/store-main build host.main -o build/blood-browser & host=$!
blood --db .blood/store-wasm build policy_wasm --target wasm32-unknown-unknown --emit cdylib -o build/policy.wasm & wasm=$!
wait $host; wait $wasm
if [ -f extension/package.json ]; then
  (cd extension && npm ci --ignore-scripts --no-audit --no-fund --silent && npm run --silent build)
fi
