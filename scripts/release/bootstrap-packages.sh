#!/usr/bin/env bash
# Creates on npm every public package that is not there yet, and adds its
# Trusted Publisher, so the next release tag can publish it through OIDC.
# Run by an owner of the blazetrails npm org (docs/releasing.md, "Adding a package").
# Usage: pnpm release:bootstrap [--dry-run]
set -euo pipefail

DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1
export TRUSTED_STATE=${TRUSTED_STATE:-${XDG_STATE_HOME:-$HOME/.local/state}/blazetrails/trusted-publishers}
TRAILS=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$TRAILS"

status_of() {
  curl -sS -o /dev/null -w "%{http_code}" -H "Cache-Control: no-cache" \
    "https://registry.npmjs.org/${1/\//%2f}/$2?t=$(date +%s%N)" 2>/dev/null
}
export -f status_of
last_tag() { git describe --tags --abbrev=0 --match 'v[0-9]*' "$1"; }

tag=$(last_tag origin/main)
while true; do
  version=${tag#v}
  status=$(status_of @blazetrails/trails "$version") || true
  [ "$status" = 200 ] && break
  [ "$status" = 404 ] || { echo "The registry answered ${status:-nothing} for @blazetrails/trails@$version." >&2; exit 1; }
  echo "$tag is tagged but not published; looking at the release before it."
  tag=$(last_tag "$tag^")
done

echo "Checking which public packages have $version on npm..."
probe=$(jq -r 'select(.private != true) | .name' packages/*/package.json |
  xargs -P 16 -I{} bash -c 'echo "$(status_of "$1" "$2") $1"' _ {} "$version" | sort -k2)
if grep -qvE '^(200|404) ' <<<"$probe"; then
  echo "The registry did not answer 200 or 404 for:" >&2
  grep -vE '^(200|404) ' <<<"$probe" >&2
  exit 1
fi
missing=()
while IFS= read -r name; do missing+=("$name"); done < <(sed -n 's/^404 //p' <<<"$probe")
if [ ${#missing[@]} -eq 0 ]; then
  echo "Every public package has $version on npm."
else
  echo "Not on npm: ${missing[*]}"
  echo "Each is published at $version, the last published release ($tag)."
fi
unknown=()
while IFS= read -r name; do
  grep -qxF "$name" "$TRUSTED_STATE" 2>/dev/null || unknown+=("$name")
done < <(sed -n 's/^[0-9]* //p' <<<"$probe")
if [ ${#unknown[@]} -gt 0 ]; then
  echo "Trusted Publisher not yet confirmed for: ${unknown[*]}"
fi
if [ "$DRY_RUN" = 1 ]; then
  [ ${#unknown[@]} -eq 0 ] || echo "A real run checks those (npm asks for 2FA)."
  exit 0
fi
if [ ${#missing[@]} -eq 0 ] && [ ${#unknown[@]} -eq 0 ]; then
  echo "Nothing is new and every Trusted Publisher is confirmed; npm is not asked anything."
  exit 0
fi

[ -z "$(git status --porcelain)" ] || { echo "Working tree not clean." >&2; exit 1; }

with_approval() {
  local what=$1
  shift
  local log="$TMPDIR_PACK/approval.log" attempt issued status
  local expired='404 Not Found - GET .*/-/v1/done'
  [ "$what" = login ] && expired+='|Exit handler never called'
  for attempt in 1 2; do
    issued=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    echo "::release-time $issued"
    status=0
    { "$@" 2>&1 1>&3 | tee "$log" >&2; } 3>&1 || status=$?
    [ "$status" = 0 ] && return 0
    grep -qE "$expired" "$log" || return 1
    [ "$attempt" = 2 ] && { echo "::release-error npm $what expired unapproved (link issued ${issued:11:5} UTC, ~5 min lifetime)" >&2; return 1; }
    echo "$what $attempt expired; asking again"
  done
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
fi

echo "Checking npm login..."
npm whoami >/dev/null 2>&1 || with_approval login npm login --auth-type=web

if [ ${#missing[@]} -gt 0 ]; then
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
    with_approval approval npm publish "$tarball" --access public --tag alpha
    progressed=1
  done
  [ "$progressed" = 1 ] || { echo "Dependency cycle among: ${next[*]}" >&2; exit 1; }
  remaining=("${next[@]+"${next[@]}"}")
done
fi

echo "Checking Trusted Publishers (npm asks for 2FA)..."
scripts/release/trust-dist-tags.sh "${unknown[@]}"
