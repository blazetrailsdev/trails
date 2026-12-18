#!/usr/bin/env bash
# Checks the baseline install and copies the trails seed into it. Run
# examples/chat/build.sh first: the baseline starts from the same seed.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TRAILS="$(cd "$HERE/../../../.." && pwd)"
DIR="${CAMPFIRE_DIR:-$TRAILS/tmp/campfire-solid}"
git -C "$DIR" apply --reverse --check "$HERE/campfire-solid.patch"
cd "$DIR"
[ "$(bundle exec rails --version)" = "Rails 8.1.4.1" ] || { echo "the baseline must run Rails 8.1.4.1" >&2; exit 1; }
rm -rf storage/bench-seed
mkdir -p storage/bench-seed storage/db tmp/pids
cp "$TRAILS"/examples/chat/storage/bench-seed/performance*.sqlite3 storage/bench-seed/
