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

echo "Checking which public packages are on npm..."
missing=()
while IFS= read -r name; do missing+=("$name"); done < <(
  jq -r 'select(.private != true) | .name' packages/*/package.json |
    xargs -P 16 -I{} sh -c 'npm view "{}" version >/dev/null 2>&1 || echo "{}"' |
    sort
)

if [ ${#missing[@]} -eq 0 ]; then
  echo "Every public package is on npm."
  exit 0
fi
echo "Not on npm: ${missing[*]}"
echo "Each is published at $version, the last release tag ($tag)."
[ "$DRY_RUN" = 1 ] && exit 0

[ -z "$(git status --porcelain)" ] || { echo "Working tree not clean." >&2; exit 1; }
echo "Checking npm login..."
npm whoami >/dev/null 2>&1 || npm login --auth-type=web

# An approval link npm prints expires; the command then fails with
# "E404 ... /-/v1/done". Run it once more, which prints a fresh link.
with_approval() {
  local log="$TMPDIR_PACK/approval.log"
  "$@" 2>&1 | tee "$log" && return 0
  grep -q 'E404.*/-/v1/done' "$log" || return 1
  echo "The approval expired; asking again with a fresh link."
  "$@"
}

dir_of() { dirname "$(grep -l "\"name\": \"$1\"" packages/*/package.json)"; }
TMPDIR_PACK=$(mktemp -d)
trap 'git checkout -- packages/*/package.json; rm -rf "$TMPDIR_PACK"' EXIT
for name in "${missing[@]}"; do
  (cd "$(dir_of "$name")" && npm pkg set version="$version")
done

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
    echo "Adding the Trusted Publisher for $name (npm asks for 2FA)."
    with_approval npm trust github "$name" --file release.yml --repo blazetrailsdev/trails --allow-publish --yes
    progressed=1
  done
  [ "$progressed" = 1 ] || { echo "Dependency cycle among: ${next[*]}" >&2; exit 1; }
  remaining=("${next[@]+"${next[@]}"}")
done

echo
echo "Turn on \"Allow npm dist-tag\" for each new package's Trusted Publisher; npm trust cannot:"
printf '  https://www.npmjs.com/package/%s/access\n' "${missing[@]}"
echo "Done. Push the next release tag within two days, or npm expires the Trusted Publishers."
