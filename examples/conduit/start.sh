#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/node/bin:$PATH"
export TRAILS_ENV=production
export MALLOC_ARENA_MAX="${MALLOC_ARENA_MAX:-2}"
export NODE_OPTIONS="${NODE_OPTIONS:-} --max-semi-space-size=32"
export SECRET_KEY_BASE="${SECRET_KEY_BASE:-$(openssl rand -hex 64)}"
exec node ${NODE_ARGS:-} node_modules/@blazetrails/trailties/bin/trails.js server -p "${PORT:-3000}" -b "${HOST:-127.0.0.1}"
