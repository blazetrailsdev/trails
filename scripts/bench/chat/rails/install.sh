#!/usr/bin/env bash
# A clean checkout of upstream Campfire v1.5.13 with campfire-solid.patch
# applied: the Rails baseline of the chat bench. Fails if the patch does not
# apply. Ruby comes from the checkout's .ruby-version (3.4.13).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TRAILS="$(cd "$HERE/../../../.." && pwd)"
DIR="${CAMPFIRE_DIR:-$TRAILS/tmp/campfire-solid}"
rm -rf "$DIR"
git clone --quiet --no-checkout "$TRAILS/vendor/campfire/v1.5.13" "$DIR"
git -C "$DIR" checkout --quiet --detach v1.5.13
git -C "$DIR" apply --check "$HERE/campfire-solid.patch"
git -C "$DIR" apply "$HERE/campfire-solid.patch"
cd "$DIR"
bundle config set --local path vendor/bundle
bundle config set --local without "development test"
bundle install
