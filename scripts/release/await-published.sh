#!/usr/bin/env bash
set -euo pipefail

VERSION=${1:?usage: await-published.sh <version>}
TRAILS=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
WAIT=${WAIT:-600}

unserved() {
  jq -r 'select(.private != true) | .name' "$TRAILS"/packages/*/package.json |
    xargs -P 16 -I{} sh -c '
      url=$(npm view "{}@$1" dist.tarball 2>/dev/null)
      if [ -z "$url" ]; then
        echo "{} (metadata)"
      elif ! curl -fsSIL --max-time 30 -o /dev/null "$url" 2>/dev/null; then
        echo "{} (tarball)"
      fi' _ "$VERSION"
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
