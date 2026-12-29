#!/usr/bin/env bash
# Runs one function of the worker (`run_or_stop.sh selftest`) and shows its log.
# Modal restarts a container that crashes at its start for ever, and the run
# then hangs: it is stopped, with the reason in the log, as soon as Modal says so.
set -uo pipefail
log=$(mktemp)
modal run "modal/voice_cover.py::$1" > >(tee "$log") 2>&1 &
run=$!
while kill -0 "$run" 2>/dev/null; do
  if grep -q "crash-looping" "$log"; then
    echo "::error::The worker's containers can't start; the reason is above."
    kill "$run"
    exit 1
  fi
  sleep 3
done
wait "$run"
