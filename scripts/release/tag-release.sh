#!/usr/bin/env bash
set -euo pipefail

version=$(jq -r .version packages/trails/package.json)
tag="v$version"
tagged=$(git ls-remote --tags origin "refs/tags/$tag")
if [ -n "$tagged" ]; then
  echo "version=$version" >>"$GITHUB_OUTPUT"
  echo "$tag already exists; nothing to tag"
  exit 0
fi
git tag "$tag" "$GITHUB_SHA"
git push origin "refs/tags/$tag"
echo "version=$version" >>"$GITHUB_OUTPUT"
gh workflow run release.yml --ref "$tag"
gh workflow run release-perf.yml --ref "$tag" -f new_ref="$tag"
gh workflow run docs-archive.yml --ref "$tag"
