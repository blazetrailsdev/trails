#!/usr/bin/env bash
set -euo pipefail
THOR_ONLY_RE='^(packages/thor/|vendor/thor/)'
ACTIONCABLE_ONLY_RE='^packages/actioncable/'
WEBSITE_ONLY_RE='^packages/website/'
files="${1:-}"
if [ "$files" = - ]; then files=$(cat); fi
scoped_only() {
  if [ -n "$files" ] && ! grep -qvE "$2" <<<"$files"; then
    echo "$1=true"
  else
    echo "$1=false"
  fi
}
scoped_only thor_only "$THOR_ONLY_RE"
scoped_only actioncable_only "$ACTIONCABLE_ONLY_RE"
scoped_only website_only "$WEBSITE_ONLY_RE"
infra="${2:-}"
UNIT_RE='^packages/(arel|activejob|activemodel|activesupport|bcrypt|builder|chronic|date|did-you-mean|et-orbi|fugit|globalid|html-sanitizer|i18n|listen|mail|marcel|image-processing|mini-magick|mini-mime|msgpack|net-smtp|nokogiri|raabro|connection-pool|rake|ruby-compat|tzinfo|vitest-matchers|zeitwerk|addressable|jwt|web-push|rqrcode-core|rqrcode|chunky-png)$'
lanes="activerecord_affected=true
ar_scope=
sqlite_only=false"
unit_packages=""
if [ -z "$infra" ]; then
  lanes=$(node "$(dirname "${BASH_SOURCE[0]}")/sql-lanes.mjs" - <<<"$files")
  if grep -qE '^(scripts/ci/(scoped-only\.sh|unit-packages\.mjs|sql-lanes\.mjs)$|(packages/parity/)?eslint/|eslint\.config\.mjs$|vendor/)' <<<"$files"; then
    lanes=$(sed -E 's/^ar_scope=.*/ar_scope=/; s/^sqlite_only=.*/sqlite_only=false/' <<<"$lanes")
  else
    unit_packages=$(node "$(dirname "${BASH_SOURCE[0]}")/unit-packages.mjs" - <<<"$files" | { grep -E "$UNIT_RE" || true; } | tr '\n' ' ' | sed 's/ $//')
    [ -n "$unit_packages" ] || unit_packages=none
  fi
fi
echo "$lanes"
echo "unit_packages=$unit_packages"
