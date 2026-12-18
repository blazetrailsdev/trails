#!/usr/bin/env bash
# Builds the app and the benchmark seed once. The seed lands in storage/bench-seed/
# and cookies.txt in test/performance/; start.sh copies the seed fresh on every run.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="/opt/node/bin:$PATH"
corepack enable --install-directory "$HOME/.local/bin" >/dev/null 2>&1 || true
export PATH="$HOME/.local/bin:$PATH"
pnpm install --frozen-lockfile
pnpm build
cd examples/chat
pnpm build

export TRAILS_ENV=performance SECRET_KEY_BASE=dummy
rm -rf storage/db/performance*.sqlite3* storage/bench-seed
bin/trails db:prepare
bin/trails runner test/performance/seed.ts
bin/trails runner test/performance/create-dummy-cookies.ts > test/performance/cookies.txt
mkdir -p storage/bench-seed
for db in storage/db/performance*.sqlite3; do
  sqlite3 "$db" "PRAGMA wal_checkpoint(TRUNCATE); VACUUM;"
  cp "$db" storage/bench-seed/
done
