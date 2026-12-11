#!/usr/bin/env bash
# Fails when the built site is over budget. GitHub Pages refuses a site over
# 1 GB, and deploy-pages only reports that as a timeout in syncing_files.
# Usage: scripts/ci/site-size-budget.sh <dir> [budget-mb]
set -euo pipefail

dir=${1:?usage: site-size-budget.sh <dir> [budget-mb]}
budget=${2:-700}
size=$(du -sm "$dir" | cut -f1)
echo "site size: ${size} MB (budget ${budget} MB)"
if [ "$size" -gt "$budget" ]; then
  echo "::error::$dir is ${size} MB, over the ${budget} MB budget (GitHub Pages' limit is 1 GB). Largest directories:"
  du -sm "$dir"/* "$dir"/*/* 2>/dev/null | sort -rn | head -15
  exit 1
fi
