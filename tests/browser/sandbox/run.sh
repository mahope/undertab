#!/bin/bash
# Runs a command in the disposable machine. It sees this folder and nothing else of yours.
#   tests/browser/sandbox/run.sh tests/browser/run-all.sh
# The browsers keep their own sandbox. It needs user namespaces, which Docker's system call
# filter refuses, so that filter is off here. Open only the test pages in it.
set -euo pipefail
root=$(cd "$(dirname "$0")/../../.." && pwd)
docker build -q -t undertab-browsers "$root/tests/browser/sandbox" > /dev/null
tty=(); [ -t 0 ] && tty=(-it)
# The label tells the backup check on our servers that nothing in here has to be kept.
exec docker run --rm --init --label dk.mahope.engangs=true "${tty[@]}" --name "undertab-$$" --shm-size 2g --memory 6g --cpus 4 \
  --cap-drop ALL --security-opt seccomp=unconfined \
  --user "$(id -u):$(id -g)" -e HOME=/tmp/home -v "$root:/work" undertab-browsers \
  bash -c 'mkdir -p "$HOME" && exec "$@"' run "$@"
