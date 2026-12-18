#!/usr/bin/env bash
# The baseline's counterpart of examples/chat/start.sh: Puma in one process
# (WEB_CONCURRENCY=0) with RAILS_MAX_THREADS threads, and the Solid Queue
# worker as its own process, both on YJIT.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TRAILS="$(cd "$HERE/../../../.." && pwd)"
DIR="${CAMPFIRE_DIR:-$TRAILS/tmp/campfire-solid}"
git -C "$DIR" apply --reverse --check "$HERE/campfire-solid.patch"
cd "$DIR"
export RAILS_ENV=performance
export SECRET_KEY_BASE=dummy
export RUBY_YJIT_ENABLE=1
export WEB_CONCURRENCY=0
export RAILS_MAX_THREADS="${RAILS_MAX_THREADS:-5}"
case "${1:-web}" in
  reset)
    rm -f storage/db/performance*.sqlite3*
    cp storage/bench-seed/performance*.sqlite3 storage/db/
    ;;
  web) exec bundle exec puma -C config/puma.rb ;;
  jobs) exec bundle exec rake solid_queue:start ;;
  ruby-version) ruby -e 'print RUBY_VERSION' ;;
  *) echo "usage: $0 web|jobs|reset|ruby-version" >&2; exit 64 ;;
esac
