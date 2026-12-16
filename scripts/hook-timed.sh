#!/bin/sh
[ -n "$HOOK_TIMING" ] || exec "$@"
label=""
for arg in "$@"; do
  case $arg in /*) break ;; esac
  label="$label $arg"
done
start=$(date +%s%N)
"$@"
status=$?
echo "hook-timing:$label $(( ($(date +%s%N) - start) / 1000000 ))ms" >&2
exit $status
