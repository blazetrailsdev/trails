#!/usr/bin/env bash
set -euo pipefail

VERSION=${1:?usage: await-published.sh <version>}
TRAILS=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
WAIT=${WAIT:-900}
PNPM_ACCEPT="application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8, */*"

unserved() {
  jq -r 'select(.private != true) | .name' "$TRAILS"/packages/*/package.json |
    xargs -P 16 -I{} sh -c '
      url=$(curl -fsSL --max-time 10 -H "Accept: $2" "https://registry.npmjs.org/$(echo "{}" | sed "s|/|%2F|")" 2>/dev/null |
        jq -r --arg v "$1" ".versions[\$v].dist.tarball // empty" 2>/dev/null)
      if [ -z "$url" ]; then
        echo "{} (metadata)"
      elif ! curl -fsSIL --max-time 10 -o /dev/null "$url" 2>/dev/null; then
        echo "{} (tarball)"
      fi' _ "$VERSION" "$PNPM_ACCEPT"
}
while true; do
  missing=$(unserved)
  [ -n "$missing" ] || break
  if [ "$SECONDS" -ge "$WAIT" ]; then
    echo "npm does not serve $VERSION of:" >&2
    echo "$missing" >&2
    exit 1
  fi
  sleep 10
done
