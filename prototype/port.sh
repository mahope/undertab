#!/bin/bash
# Does a debugging port open on the DEFAULT profile? Compare with a custom profile folder.
P=$HOME/p; cd $P
t() { # name, display, port, command...
  local n=$1 d=$2 port=$3; shift 3
  rm -rf "$P/dh$port"; mkdir -p "$P/dh$port"
  Xvfb :$d -screen 0 1200x800x24 >/dev/null 2>&1 & local x=$!
  sleep 0.5
  HOME="$P/dh$port" DISPLAY=:$d setsid "$@" --remote-debugging-port=$port --no-first-run --no-default-browser-check --password-store=basic about:blank > "$P/dh$port.log" 2>&1 & local b=$!
  sleep 9
  echo "$n: $(curl -s -m 2 http://127.0.0.1:$port/json/version | jq -r '.Browser' 2>/dev/null || true) | $(grep -i 'devtools' "$P/dh$port.log" | head -2 | tr '\n' ' ')"
  kill -9 -- -$b 2>/dev/null; kill -9 $b $x 2>/dev/null
}
t "vivaldi default profile" 81 9601 vivaldi > o1 & t "vivaldi own folder" 82 9602 vivaldi --user-data-dir=$P/dcustom1 > o2 &
t "chrome default profile" 83 9603 $P/chrome-linux64/chrome --no-sandbox > o3 & t "chrome own folder" 84 9604 $P/chrome-linux64/chrome --no-sandbox --user-data-dir=$P/dcustom2 > o4 &
wait %1 %2 %3 %4 2>/dev/null; sleep 11; cat o1 o2 o3 o4
