#!/bin/bash
# Everything that needs no browser: Blood check, lint and tests with the model check, the host, command
# line, policy and key tests, and last the rules and the checks of a call with one removed at a time.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$root"
blood check
blood lint
blood test
scripts/build.sh
node --test tests/*.test.mjs
node tests/mutants-calls.mjs
node tests/mutants.mjs
