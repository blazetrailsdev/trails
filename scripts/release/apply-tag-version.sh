#!/usr/bin/env bash
# A package merged while the release PR was open can still be at the previous
# version in the tagged commit. packages/trails carries the released version, so
# a tag that does not match it is a mistake and is refused.
set -euo pipefail

version=${1:?usage: apply-tag-version.sh <version>}
released=$(jq -r .version packages/trails/package.json)
if [ "$released" != "$version" ]; then
  echo "::error::the tag is v$version, but packages/trails is at $released"
  exit 1
fi
pnpm release:version "$version"
