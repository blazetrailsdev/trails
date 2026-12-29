#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TRAILS="$(cd "$HERE/../../../.." && pwd)"
DIR="${CAMPFIRE_DIR:-$TRAILS/tmp/campfire}"
git -C "$DIR" apply --reverse --check "$HERE/campfire-rails-8.1-solid-queue.patch"
cd "$DIR"
export PATH="/opt/ruby/bin:$PATH"
export RAILS_ENV=performance
export SECRET_KEY_BASE=dummy
export RUBY_YJIT_ENABLE=1
JEMALLOC="${JEMALLOC:-/usr/lib/x86_64-linux-gnu/libjemalloc.so.2}"
[ -r "$JEMALLOC" ] || { echo "jemalloc not found at $JEMALLOC: install libjemalloc2 or set JEMALLOC" >&2; exit 1; }
export LD_PRELOAD="$JEMALLOC"
export WEB_CONCURRENCY=0
export RAILS_MAX_THREADS="${RAILS_MAX_THREADS:-5}"
case "${1:-web}" in
  reset)
    rm -f storage/db/performance*.sqlite3*
    cp storage/bench-seed/performance*.sqlite3 storage/db/
    ;;
  web) exec bundle exec puma -C config/puma.rb -b "tcp://${HOST:-127.0.0.1}:${PORT:-3000}" ;;
  jobs) exec bundle exec rake solid_queue:start ;;
  runner) shift; exec bundle exec rails runner "$@" ;;
  ruby-version) ruby -e 'print RUBY_VERSION' ;;
  *) echo "usage: $0 web|jobs|reset|runner|ruby-version" >&2; exit 64 ;;
esac
