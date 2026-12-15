#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
FILES="lib/npm.js lib/utils/auth.js lib/commands/trust/index.js node_modules/npm-registry-fetch/lib/index.js"
has_files() { for f in $FILES; do [ -f "$1/$f" ] || return 1; done; }
NPM_DIR=$(dirname "$(dirname "$(readlink -f "$(command -v npm)")")")
has_files "$NPM_DIR" || NPM_DIR="$(npm root -g)/npm"
if ! has_files "$NPM_DIR"; then
  NPM_DIR=node_modules/.cache/release-trust-npm/package
  if ! has_files "$NPM_DIR"; then
    echo "npm $(npm -v) has no 'npm trust'; fetching npm 12 for this script."
    rm -rf node_modules/.cache/release-trust-npm
    mkdir -p node_modules/.cache/release-trust-npm
    tarball=$(cd node_modules/.cache/release-trust-npm && npm pack npm@12 --silent | tail -1)
    tar xzf "node_modules/.cache/release-trust-npm/$tarball" -C node_modules/.cache/release-trust-npm
    has_files "$NPM_DIR" || { echo "The npm 12 tarball lacks $FILES." >&2; exit 1; }
  fi
  NPM_DIR=$(cd "$NPM_DIR" && pwd)
fi
NPM_DIR=$NPM_DIR exec node scripts/release/trust-dist-tags.mjs "$@"
