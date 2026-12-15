#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
NPM_DIR=$(dirname "$(dirname "$(readlink -f "$(command -v npm)")")")
[ -f "$NPM_DIR/lib/npm.js" ] || NPM_DIR="$(npm root -g)/npm"
for f in lib/npm.js lib/utils/auth.js lib/commands/trust/index.js node_modules/npm-registry-fetch/lib/index.js; do
  [ -f "$NPM_DIR/$f" ] || { echo "$NPM_DIR/$f not found: release:trust needs npm 12's own install (npm $(npm -v) found)." >&2; exit 1; }
done
NPM_DIR=$NPM_DIR exec node scripts/release/trust-dist-tags.mjs "$@"
