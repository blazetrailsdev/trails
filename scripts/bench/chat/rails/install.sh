#!/usr/bin/env bash
set -euo pipefail
RUBY_VERSION=3.4.13
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y build-essential git curl libffi-dev libjemalloc2 libsqlite3-dev libssl-dev \
  libvips libyaml-dev rustc sqlite3 zlib1g-dev
if [ "$(/opt/ruby/bin/ruby -e 'print RUBY_VERSION' 2>/dev/null)" != "$RUBY_VERSION" ]; then
  work="$(mktemp -d)"
  git clone -q --depth 1 https://github.com/rbenv/ruby-build.git "$work/ruby-build"
  RUBY_CONFIGURE_OPTS=--enable-yjit "$work/ruby-build/bin/ruby-build" "$RUBY_VERSION" /opt/ruby
  rm -rf "$work"
fi
/opt/ruby/bin/gem install --no-document bundler -v 4.0.13
