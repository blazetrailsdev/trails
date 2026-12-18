#!/usr/bin/env bash
# Driver for `pnpm rails:find [--refresh] <query>`. Ensures the two manifests the
# lookup reads exist (building them once via the SAME extractors parity:test /
# parity:api use), then runs the pure lookup in bin.ts. Subsequent runs are
# fast — they hit the cached manifests and skip the build. `--refresh` deletes
# the cached manifests first, forcing a rebuild against the current vendor tree
# (bin.ts warns when a manifest predates the vendor lockfile).
set -euo pipefail
unset PARITY_OUTPUT_DIR

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
TEST_JSON="$ROOT/packages/parity/lib/test-compare/output/rails-tests.json"
API_JSON="$ROOT/packages/parity/lib/api-compare/output/rails-api.json"

for arg in "$@"; do
  if [[ "$arg" == "--refresh" ]]; then
    rm -f "$TEST_JSON" "$API_JSON"
  fi
done

if [[ ! -f "$TEST_JSON" ]]; then
  echo "==> rails:find: building test manifest (one-time)…" >&2
  TEST_PATHS_JSON="$(pnpm --silent vendor:fetch --print-test-paths)" \
    ruby "$ROOT/packages/parity/lib/test-compare/extract-ruby-tests.rb" >&2
fi

if [[ ! -f "$API_JSON" ]]; then
  echo "==> rails:find: building api manifest (one-time)…" >&2
  LIB_PATHS_JSON="$(pnpm --silent vendor:fetch --print-lib-paths)" \
  LIB_ENTRY_FILES_JSON="$(pnpm --silent vendor:fetch --print-lib-entry-files)" \
  LIB_EXTRA_PATHS_JSON="$(pnpm --silent vendor:fetch --print-lib-extra-paths)" \
    LOCKFILE_PATH="$ROOT/vendor/sources.lock.json" \
    PARITY_CONFIG_PATH="$ROOT/parity.config.ts" \
    ruby "$ROOT/packages/parity/lib/api-compare/extract-ruby-api.rb" >&2
fi

pnpm tsx "$DIR/bin.ts" "$@"
