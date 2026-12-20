#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/node/bin:$PATH"
export TRAILS_ENV=performance
export SECRET_KEY_BASE=dummy
export MALLOC_ARENA_MAX="${MALLOC_ARENA_MAX:-2}"
export NODE_OPTIONS="${NODE_OPTIONS:-} --max-semi-space-size=32"
case "${1:-web}" in
  reset)
    rm -f storage/db/performance*.sqlite3*
    cp storage/bench-seed/performance*.sqlite3 storage/db/
    ;;
  web) exec bin/trails server -p "${PORT:-3000}" -b "${HOST:-127.0.0.1}" ;;
  jobs) exec bin/jobs ;;
  runner) shift; exec bin/trails runner "$@" ;;
  *) echo "usage: $0 web|jobs|reset|runner" >&2; exit 64 ;;
esac
