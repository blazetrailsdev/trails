#!/usr/bin/env bash
set -euo pipefail

head=$1
main=$2
manifest() { git show "$1:packages/$2/package.json" 2>/dev/null; }
version=$(manifest "$head" trails | jq -r .version)

stray=()
for name in $(git ls-tree --name-only "$main" packages/ | sed 's|^packages/||'); do
  json=$(manifest "$head" "$name" || manifest "$main" "$name") || continue
  if jq -e --arg v "$version" '.private != true and .version != $v' <<<"$json" >/dev/null; then
    stray+=("packages/$name")
  fi
done
if [ ${#stray[@]} -gt 0 ]; then
  echo "::error::on main but not at $version: ${stray[*]}. Merge main into this branch and run pnpm release:version $version (docs/releasing.md, Cutting a release)"
  exit 1
fi
echo "Every public package on main is at $version."
