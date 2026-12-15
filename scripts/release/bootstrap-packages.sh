#!/usr/bin/env bash
# Creates on npm every public package that is not there yet, and adds its
# Trusted Publisher, so the next release tag can publish it through OIDC.
# Run by an owner of the blazetrails npm org (docs/releasing.md, "Adding a package").
# Usage: pnpm release:bootstrap [--dry-run]
set -euo pipefail

DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1
TRAILS=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$TRAILS"

tag=$(git describe --tags --abbrev=0 --match 'v[0-9]*' origin/main)
version=${tag#v}

# A package is on npm when its release version is. The packument answers 404
# for minutes after a first publish, and a staged publish's 0.0.0-stage
# placeholder answers `npm view` before the real version lands.
echo "Checking which public packages have $version on npm..."
missing=()
while IFS= read -r name; do missing+=("$name"); done < <(
  jq -r 'select(.private != true) | .name' packages/*/package.json |
    xargs -P 16 -I{} sh -c 'curl -fsS -o /dev/null -H "Cache-Control: no-cache" \
      "https://registry.npmjs.org/$(echo "{}" | sed "s|/|%2f|")/'"$version"'?t=$(date +%s%N)" 2>/dev/null || echo "{}"' |
    sort
)

if [ ${#missing[@]} -eq 0 ]; then
  echo "Every public package has $version on npm."
else
  echo "Not on npm: ${missing[*]}"
  echo "Each is published at $version, the last release tag ($tag)."
fi
if [ "$DRY_RUN" = 1 ]; then
  if npm whoami >/dev/null 2>&1; then
    echo "Checking Trusted Publishers (npm asks for 2FA)..."
    scripts/release/trust-dist-tags.sh --check || true
  else
    echo "Not logged in to npm, so Trusted Publishers were not checked."
  fi
  exit 0
fi

[ -z "$(git status --porcelain)" ] || { echo "Working tree not clean." >&2; exit 1; }
echo "Checking npm login..."
npm whoami >/dev/null 2>&1 || npm login --auth-type=web

with_approval() {
  local log="$TMPDIR_PACK/approval.log"
  { "$@" 2>&1 1>&3 | tee "$log" >&2; } 3>&1 && return 0
  grep -q '404 Not Found - GET .*/-/v1/done' "$log" || return 1
  echo "The approval expired; asking again with a fresh link."
  "$@"
}

dir_of() { dirname "$(grep -l "\"name\": \"$1\"" packages/*/package.json)"; }
TMPDIR_PACK=$(mktemp -d)
trap 'git checkout -- packages/*/package.json; rm -rf "$TMPDIR_PACK"' EXIT
for name in "${missing[@]+"${missing[@]}"}"; do
  (cd "$(dir_of "$name")" && npm pkg set version="$version")
done

if [ ${#missing[@]} -gt 0 ]; then
echo "Installing and building the workspace (several minutes)..."
pnpm install --frozen-lockfile
pnpm build

remaining=("${missing[@]}")
while [ ${#remaining[@]} -gt 0 ]; do
  next=()
  progressed=0
  for name in "${remaining[@]}"; do
    deps=$(jq -r '(.dependencies // {}) + (.peerDependencies // {}) | keys[]' "$(dir_of "$name")/package.json")
    blocked=0
    for other in "${remaining[@]}"; do
      [ "$other" != "$name" ] && grep -qx "$other" <<<"$deps" && blocked=1
    done
    if [ "$blocked" = 1 ]; then next+=("$name"); continue; fi
    tarball=$(cd "$(dir_of "$name")" && pnpm pack --pack-destination "$TMPDIR_PACK" | tail -1)
    echo "Publishing $name@$version (npm asks for 2FA: a code, or a browser link for a passkey)."
    with_approval npm publish "$tarball" --access public --tag alpha
    progressed=1
  done
  [ "$progressed" = 1 ] || { echo "Dependency cycle among: ${next[*]}" >&2; exit 1; }
  remaining=("${next[@]+"${next[@]}"}")
done
fi

# Adds a Trusted Publisher, with the dist-tag permission, to every package
# without one, so a re-run repairs a package whose earlier trust step failed.
echo "Checking Trusted Publishers (npm asks for 2FA)..."
scripts/release/trust-dist-tags.sh
