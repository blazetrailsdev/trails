#!/usr/bin/env bash
# Packs @blazetrails/activerecord-cli and its workspace runtime closure, installs
# the tarballs into an empty directory, and proves the install type-checks a
# two-model app with no views stack present (RFC 0264). Run after `pnpm build`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PATH="$(dirname "$(cd "$ROOT" && node -p process.execPath)"):$PATH"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

declare -A DIRS
for pkg in "$ROOT"/packages/*/package.json; do
  DIRS["$(jq -r .name "$pkg")"]="$(dirname "$pkg")"
done

queue=("@blazetrails/activerecord-cli" "@blazetrails/activerecord")
declare -A SEEN
while ((${#queue[@]})); do
  name="${queue[0]}"
  queue=("${queue[@]:1}")
  [[ -n "${SEEN[$name]:-}" ]] && continue
  SEEN["$name"]=1
  while read -r dep; do
    [[ -n "$dep" && -n "${DIRS[$dep]:-}" ]] && queue+=("$dep")
  done < <(jq -r '.dependencies // {} | to_entries[] | select(.value | startswith("workspace:")) | .key' "${DIRS[$name]}/package.json")
done

mkdir -p "$WORK/tarballs"
for name in "${!SEEN[@]}"; do
  (cd "${DIRS[$name]}" && pnpm pack --pack-destination "$WORK/tarballs" >/dev/null)
done
echo "packed ${#SEEN[@]} packages: ${!SEEN[*]}"

APP="$WORK/app"
cp -R "$ROOT/scripts/standalone-ar-install-smoke/fixture" "$APP"
cd "$APP"
npm install --no-audit --no-fund --loglevel=error "$WORK"/tarballs/*.tgz

status=0
for forbidden in actionpack actionview zeitwerk trails-tsc; do
  if [[ -n "$(find node_modules -path "*/@blazetrails/$forbidden/package.json" -print -quit)" ]]; then
    echo "::error::@blazetrails/$forbidden resolved in a standalone activerecord install"
    status=1
  fi
done
((status == 0)) || exit "$status"

npx trails-tsc -p tsconfig.json --schema db/schema.ts

set +e
out="$(npx trails-tsc -p tsconfig.broken.json --schema db/schema.ts 2>&1)"
code=$?
set -e
echo "$out"
if ((code == 0)); then
  echo "::error::trails-tsc exited 0 on a planted type error"
  exit 1
fi
if ! grep -q "app/broken.ts(3,14): error TS2322" <<<"$out"; then
  echo "::error::trails-tsc did not report the planted error at app/broken.ts(3,14)"
  exit 1
fi
echo "standalone activerecord install type-checks without the views stack"
