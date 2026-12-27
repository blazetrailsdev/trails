#!/usr/bin/env bash
# Waits until npm has a first real version of every package in <tarballs>, and
# fails naming the ones it does not, before anything is published.
# It asks for one version at a time: after a first publish the packument, and
# so `npm view`, answers 404 for minutes, and a staged publish awaiting
# approval answers `latest` with the placeholder 0.0.0-stage.
# Usage: scripts/release/bootstrapped-check.sh <tarballs>
set -euo pipefail

cd "${1:?usage: bootstrapped-check.sh <tarballs>}"
ATTEMPTS=${ATTEMPTS:-21}

ask() {
  local answer status
  answer=$(curl -sS -w '\n%{http_code}' -H "Cache-Control: no-cache" \
    "https://registry.npmjs.org/${1/\//%2f}/$2?t=$(date +%s%N)") || true
  status=${answer##*$'\n'}
  case "$status" in
    200) jq -r .version <<<"${answer%$'\n'*}" ;;
    404) ;;
    *)
      echo "::error::the registry answered ${status:-nothing} for $1@$2: ${answer%$'\n'*}" >&2
      return 1
      ;;
  esac
}

released=$(ask @blazetrails/trails alpha)
missing=()
for f in *.tgz; do
  missing+=("$(tar -xzOf "$f" package/package.json | jq -r .name)")
done
staged=" "
for attempt in $(seq 1 "$ATTEMPTS"); do
  unlisted=()
  staged=" "
  for name in "${missing[@]}"; do
    version=$(ask "$name" latest)
    if [ -z "$version" ] || [ "$version" = 0.0.0-stage ]; then
      [ -z "$version" ] || staged+="$name "
      version=${released:+$(ask "$name" "$released")}
      [ -n "$version" ] || unlisted+=("$name")
    fi
  done
  [ ${#unlisted[@]} -gt 0 ] || exit 0
  missing=("${unlisted[@]}")
  [ "$attempt" = "$ATTEMPTS" ] && break
  echo "npm does not have ${missing[*]} yet; asking again in 30s"
  sleep 30
done
for name in "${missing[@]}"; do
  if [[ $staged == *" $name "* ]]; then
    echo "::error::$name has only a staged publish that awaits approval on npm, so nothing was published; approve it, then re-run this job"
  else
    echo "::error::$name is not on npm, so nothing was published; run pnpm release:bootstrap (docs/releasing.md, Adding a package), then re-run this job"
  fi
done
exit 1
