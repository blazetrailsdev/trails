#!/usr/bin/env bash
set -euo pipefail
REDIS_VERSION=8.12.2
REDIS_SHA256=4e8d8d5d9922eff2357a1c091bf1dc88438c3cded5dd1a826b38d0a8dd667c00
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
curl -fsSL "https://download.redis.io/releases/redis-${REDIS_VERSION}.tar.gz" -o "$work/redis.tar.gz"
echo "$REDIS_SHA256  $work/redis.tar.gz" | sha256sum -c -
tar -xzf "$work/redis.tar.gz" -C "$work" --strip-components=1
make -C "$work/src" -j"$(nproc)" redis-server redis-cli >"$work/make.log" 2>&1 || { tail -50 "$work/make.log" >&2; exit 1; }
install -m 755 "$work/src/redis-server" "$work/src/redis-cli" /usr/local/bin/
redis-server --version
