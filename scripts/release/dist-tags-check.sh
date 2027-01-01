#!/usr/bin/env bash
set -euo pipefail

VERSION=${1:?usage: dist-tags-check.sh <version>}
TRAILS=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
WAIT=${WAIT:-600}

case "$VERSION" in
  0.1.0-alpha0.* | 0.1.0-alpha1) tags="alpha latest" ;;
  *-alpha*) tags=alpha ;;
  *) tags=latest ;;
esac

astray() {
  jq -r 'select(.private != true) | .name' "$TRAILS"/packages/*/package.json |
    xargs -P 16 -I{} sh -c 'for tag in $2; do
      at=$(npm view "{}" "dist-tags.$tag" --fetch-timeout=10000 --fetch-retries=0 2>/dev/null)
      [ "$at" = "$1" ] || echo "{} $tag is ${at:-unset}"
    done' _ "$VERSION" "$tags"
}
while true; do
  strays=$(astray)
  [ -n "$strays" ] || break
  if [ "$SECONDS" -ge "$WAIT" ]; then
    echo "dist-tags that are not $VERSION (docs/releasing.md, \"Dist-tags\"):" >&2
    echo "$strays" >&2
    exit 1
  fi
  sleep 10
done
echo "dist-tags-check $VERSION: $tags ok"
