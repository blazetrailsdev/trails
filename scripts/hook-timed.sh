#!/bin/sh
[ -n "$HOOK_TIMING" ] || exec "$@"
start=$(date +%s%N)
"$@"
status=$?
echo "hook-timing: $1 $2 $(( ($(date +%s%N) - start) / 1000000 ))ms" >&2
exit $status
