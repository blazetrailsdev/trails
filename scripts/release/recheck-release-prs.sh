#!/usr/bin/env bash
set -euo pipefail

since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
version_at() {
  gh api "repos/$REPO/contents/packages/trails/package.json?ref=$1" \
    -H "Accept: application/vnd.github.raw+json" | jq -r .version
}
main=$(version_at main)
prs=$(gh api --paginate "repos/$REPO/pulls?state=open&base=main&per_page=100" \
  --jq '.[] | select(.head.repo.full_name == .base.repo.full_name) | "\(.number) \(.head.sha)"')
[ -n "$prs" ] || exit 0
failed=0
while read -r number sha; do
  version=$(version_at "$sha")
  base=$(gh api "repos/$REPO/compare/main...$sha" --jq .merge_base_commit.sha)
  if [ "$version" = "$main" ] || [ "$version" = "$(version_at "$base")" ]; then continue; fi
  echo "#$number releases $version"
  PR_NUMBER=$number HEAD_SHA=$sha LABELED_AT=$since node scripts/ci/rerun-for-label.mjs || failed=1
done <<<"$prs"
exit "$failed"
