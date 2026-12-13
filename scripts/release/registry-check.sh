#!/usr/bin/env bash
# Checks a version just published to npm from a clean directory: the README's
# `npm-new` block generates and installs an app, and a fresh project installing
# activerecord and actionpack holds one copy of each runtime-shared singleton.
# Then every public package is installed and run (registry-smoke.mjs), and every
# one's dist-tags must name this version.
# Usage: scripts/release/registry-check.sh <version>
set -euo pipefail

VERSION=${1:?usage: registry-check.sh <version>}
TRAILS=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

fail() {
  echo "registry-check $VERSION: $*" >&2
  exit 1
}

public_packages() {
  jq -r 'select(.private != true) | .name' "$TRAILS"/packages/*/package.json
}
unresolved() {
  public_packages |
    xargs -P 16 -I{} sh -c 'npm view "{}@$1" version >/dev/null 2>&1 || echo "{}"' _ "$VERSION"
}
for _ in $(seq 1 30); do
  missing=$(unresolved)
  [ -z "$missing" ] && break
  sleep 10
done
[ -z "$missing" ] || fail "not on the registry: $(echo $missing)"

block=$(awk '
  /<!-- #region npm-new -->/ { on = 1; next }
  /<!-- #endregion npm-new -->/ { exit }
  on && /^```sh$/ { inside = 1; next }
  on && inside && /^```$/ { inside = 0; next }
  on && inside { print }
' "$TRAILS/README.md")
[ -n "$block" ] || fail "README.md has no npm-new block"

block=${block//@alpha/@$VERSION}
[[ $block == *"@blazetrails/trailties@$VERSION"* ]] || fail "README.md's npm-new block no longer names @blazetrails/trailties@alpha"

echo "== README npm-new"
(cd "$WORK" && bash -euo pipefail -c "$block") || fail "trails new / pnpm install failed"

echo "== single copy of shared singletons"
mkdir "$WORK/singletons"
cd "$WORK/singletons"
echo '{ "name": "singletons", "private": true }' >package.json
pnpm add "@blazetrails/activerecord@$VERSION" "@blazetrails/actionpack@$VERSION"
for name in ruby-compat activesupport; do
  pnpm why "@blazetrails/$name"
  copies=$(find node_modules/.pnpm -maxdepth 1 -name "@blazetrails+$name@*" | wc -l)
  [ "$copies" -eq 1 ] || fail "@blazetrails/$name installed $copies times"
done

echo "== every package loads, and web-push sends"
mkdir "$WORK/smoke"
cd "$WORK/smoke"
echo '{ "name": "smoke", "private": true }' >package.json
public_packages | sed "s/$/@$VERSION/" | xargs pnpm add --config.strict-dep-builds=false
cp "$TRAILS/scripts/release/registry-smoke.mjs" .
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -addext subjectAltName=DNS:localhost -keyout key.pem -out cert.pem 2>/dev/null
NODE_EXTRA_CA_CERTS="$PWD/cert.pem" node registry-smoke.mjs || fail "a published package does not run"

echo "== dist-tags"
case "$VERSION" in *-alpha*) tags="alpha latest" ;; *) tags=latest ;; esac
astray() {
  public_packages |
    xargs -P 16 -I{} sh -c 'for tag in $2; do
      at=$(npm view "{}" "dist-tags.$tag" 2>/dev/null)
      [ "$at" = "$1" ] || echo "{} $tag is ${at:-unset}"
    done' _ "$VERSION" "$tags"
}
for _ in $(seq 1 30); do
  strays=$(astray)
  [ -z "$strays" ] && break
  sleep 10
done
[ -z "$strays" ] || fail "dist-tags that do not name this version (docs/releasing.md, \"Dist-tags\"):
$strays"
echo "registry-check $VERSION: ok"
