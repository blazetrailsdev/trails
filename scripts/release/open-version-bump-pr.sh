#!/usr/bin/env bash
set -euo pipefail

version=${1:?usage: open-version-bump-pr.sh <version>}
branch="ci/release-version-$version"

released=$(jq -r .version packages/trails/package.json)
if [ "$released" != "$version" ]; then
  echo "main is at $released, not $version; nothing to bump"
  exit 0
fi

behind=()
for manifest in packages/*/package.json; do
  if jq -e --arg v "$version" '.private != true and .version != $v' "$manifest" >/dev/null; then
    behind+=("$(dirname "$manifest")")
  fi
done
if [ ${#behind[@]} -eq 0 ]; then
  echo "Every public package on main is at $version."
  exit 0
fi
echo "not at $version: ${behind[*]}"

existing=$(gh pr list --head "$branch" --state all --json number,isCrossRepository \
  --jq '[.[] | select(.isCrossRepository | not) | .number][0] // empty')
if [ -n "$existing" ]; then
  echo "#$existing already bumps to $version"
  exit 0
fi

node scripts/release/version.mts "$version"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git switch -C "$branch"
git commit -qm "chore(release): set packages merged during the v$version release to $version" -- packages
git push --force origin "$branch"
gh pr create --base main --head "$branch" \
  --title "chore(release): set late packages to $version" \
  --body "v$version was tagged while these packages were at an older version on \`main\`, so \`scripts/package-publish-shape.test.ts\` fails until this merges: ${behind[*]}.

The diff is \`pnpm release:version $version\`. The release itself needs nothing more (docs/releasing.md, \"Cutting a release\", step 2)."
