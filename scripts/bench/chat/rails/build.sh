#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TRAILS="$(cd "$HERE/../../../.." && pwd)"
DIR="${CAMPFIRE_DIR:-$TRAILS/tmp/campfire}"
UPSTREAM=https://github.com/basecamp/once-campfire.git
UPSTREAM_SHA=32d5256ffd555cdeb5d29f3b56d8c7eefa7176d7
export PATH="/opt/ruby/bin:$PATH"
rm -rf "$DIR"
git clone --quiet --no-checkout "$([ -d "$TRAILS/vendor/campfire/v1.5.13/.git" ] && echo "$TRAILS/vendor/campfire/v1.5.13" || echo "$UPSTREAM")" "$DIR"
git -C "$DIR" checkout --quiet --detach "$UPSTREAM_SHA"
git -C "$DIR" apply --check "$HERE/campfire-rails-8.1-solid-queue.patch"
git -C "$DIR" apply "$HERE/campfire-rails-8.1-solid-queue.patch"
cd "$DIR"
[ "$(RUBY_YJIT_ENABLE=1 ruby -e 'print RubyVM::YJIT.enabled?')" = true ] || { echo "this Ruby has no YJIT" >&2; exit 1; }
bundle config set --local path vendor/bundle
bundle config set --local without "development test"
bundle install
[ "$(bundle exec rails --version)" = "Rails 8.1.4.1" ] || { echo "the baseline must run Rails 8.1.4.1" >&2; exit 1; }
RAILS_ENV=performance SECRET_KEY_BASE=dummy bundle exec rails assets:precompile
mkdir -p storage/bench-seed storage/db tmp/pids
cp "$TRAILS"/examples/chat/storage/bench-seed/performance*.sqlite3 storage/bench-seed/
