#!/usr/bin/env bash
# Checks an app `trails new` generated: every @blazetrails package it installed
# is at <version>, and no install step in <log> aborted. As in Rails, a step's
# failure does not change the exit status of `trails new`.
# Usage: scripts/release/generated-app-check.sh <version> <app> <log>
set -euo pipefail

version=${1:?usage: generated-app-check.sh <version> <app> <log>}
app=${2:?usage: generated-app-check.sh <version> <app> <log>}
log=${3:?usage: generated-app-check.sh <version> <app> <log>}

manifests=$(find "$app/node_modules/.pnpm" -mindepth 5 -maxdepth 5 -path '*/node_modules/@blazetrails/*/package.json')
[ -n "$manifests" ] || { echo "$app has no @blazetrails package" >&2; exit 1; }
others=$(xargs -d '\n' jq -r --arg v "$version" 'select(.version != $v) | "\(.name)@\(.version)"' <<<"$manifests" | sort -u)
aborted=$(grep -E 'aborted!|Unrecognized command' "$log" || true)
[ -z "$others" ] || echo "the generated app does not hold these at $version: $(echo $others)" >&2
[ -z "$aborted" ] || printf 'an install step aborted:\n%s\n' "$aborted" >&2
[ -z "$others$aborted" ]
