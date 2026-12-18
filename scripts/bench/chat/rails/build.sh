#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TRAILS="$(cd "$HERE/../../../.." && pwd)"
DIR="${CAMPFIRE_DIR:-$TRAILS/tmp/campfire-solid}"
git -C "$DIR" apply --reverse --check "$HERE/campfire-solid.patch"
cd "$DIR"
[ "$(bundle exec rails --version)" = "Rails 8.1.4.1" ] || { echo "the baseline must run Rails 8.1.4.1" >&2; exit 1; }
[ "$(RUBY_YJIT_ENABLE=1 ruby -e 'print RubyVM::YJIT.enabled?')" = true ] || { echo "this Ruby has no YJIT" >&2; exit 1; }
RAILS_ENV=performance SECRET_KEY_BASE=dummy bundle exec rails assets:precompile
rm -rf storage/bench-seed
mkdir -p storage/bench-seed storage/db tmp/pids
cp "$TRAILS"/examples/chat/storage/bench-seed/performance*.sqlite3 storage/bench-seed/
