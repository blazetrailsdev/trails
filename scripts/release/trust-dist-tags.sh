#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
NPM_VERSION=12.2.3
CACHE=node_modules/.cache/release-trust-npm-$NPM_VERSION
FILES="lib/npm.js lib/utils/auth.js lib/commands/trust/index.js node_modules/npm-registry-fetch/lib/index.js"
has_files() { for f in $FILES; do [ -f "$1/$f" ] || return 1; done; }
NPM_DIR=$(dirname "$(dirname "$(readlink -f "$(command -v npm)")")")
has_files "$NPM_DIR" || NPM_DIR="$(npm root -g)/npm"
if ! has_files "$NPM_DIR"; then
  NPM_DIR=$CACHE/package
  if ! has_files "$NPM_DIR"; then
    echo "npm $(npm -v) has no 'npm trust'; fetching npm $NPM_VERSION for this script."
    rm -rf "$CACHE"
    mkdir -p "$CACHE"
    curl -fsSL "https://registry.npmjs.org/npm/-/npm-$NPM_VERSION.tgz" | tar xz -C "$CACHE"
    has_files "$NPM_DIR" || { echo "The npm $NPM_VERSION tarball lacks $FILES." >&2; exit 1; }
  fi
  NPM_DIR=$(cd "$NPM_DIR" && pwd)
fi
NPM_DIR=$NPM_DIR exec node scripts/release/trust-dist-tags.mjs "$@"
