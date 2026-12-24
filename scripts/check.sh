#!/bin/bash
# Everything that needs no browser: Blood check, lint and tests with the model check, the host, command
# line, MCP, policy and key tests, and last the rules, the checks of a call and those of the MCP server
# with one removed at a time. Those for the browser tests are only checked to fit the code.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$root"
blood check
blood lint
blood test
scripts/build.sh
(cd tests && npm ci --ignore-scripts --no-audit --no-fund --silent)
node --test tests/*.test.mjs
node tests/mutants-calls.mjs
node tests/mutants-mcp.mjs
node tests/mutants.mjs
node tests/browser/broken.mjs applied
