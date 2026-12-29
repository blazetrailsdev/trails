#!/usr/bin/env bash
set -euo pipefail
NODE_VERSION=26.13.0
K6_VERSION=1.4.2
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y build-essential curl jq openssl python3 sqlite3 xz-utils
curl -fsSL "https://github.com/grafana/k6/releases/download/v${K6_VERSION}/k6-v${K6_VERSION}-linux-amd64.tar.gz" \
  | tar -xz -C /usr/local/bin --strip-components=1 "k6-v${K6_VERSION}-linux-amd64/k6"
bash "$(dirname "$0")/../../scripts/bench/chat/install-redis.sh"
mkdir -p /opt/node
curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
  | tar -xJ -C /opt/node --strip-components=1
export PATH="/opt/node/bin:$PATH"
npm install -g corepack >/dev/null
