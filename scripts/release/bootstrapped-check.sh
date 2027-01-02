#!/usr/bin/env bash
set -euo pipefail

cd "${1:?usage: bootstrapped-check.sh <tarballs>}"
ATTEMPTS=${ATTEMPTS:-21}

ask() {
  local answer status
  for _ in 1 2 3; do
    answer=$(curl -sS --max-time 10 -w '\n%{http_code}' -H "Cache-Control: no-cache" \
      "https://registry.npmjs.org/${1/\//%2f}/$2?t=$(date +%s%N)") && break || answer=
  done
  status=${answer##*$'\n'}
  status=${status#000}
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
