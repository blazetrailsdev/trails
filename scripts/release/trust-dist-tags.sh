#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
NPM_DIR=$(dirname "$(dirname "$(readlink -f "$(command -v npm)")")")
[ -f "$NPM_DIR/lib/npm.js" ] || NPM_DIR="$(npm root -g)/npm"
[ -f "$NPM_DIR/lib/commands/trust/index.js" ] || { echo "npm $(npm -v) has no 'npm trust'; install npm 12." >&2; exit 1; }
NPM_DIR=$NPM_DIR exec node scripts/release/trust-dist-tags.mjs "$@"
