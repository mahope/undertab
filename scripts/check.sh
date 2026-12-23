#!/bin/bash
# Everything that needs no browser: Blood check, lint and tests, then the host and policy tests.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$root"
blood check
blood lint
blood test
scripts/build.sh
node --test tests/*.test.mjs
