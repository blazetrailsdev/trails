#!/usr/bin/env bash

# The certificates the redis-client suites use (test/fixtures/generate-certs.sh
# of the gem), generated when the servers start and never committed: they last a
# year, so a committed copy would start failing the suite.
#
#   ca.{crt,key}      Self signed CA certificate.
#   redis.{crt,key}   A certificate with no key usage/policy restrictions.
#   client.{crt,key}  A certificate restricted for SSL client usage.

set -euo pipefail

certs="$(cd "$(dirname "$0")" && pwd)/certs"
mkdir -p "$certs"

if [ -f "$certs/client.crt" ] && openssl x509 -checkend 86400 -noout -in "$certs/client.crt" >/dev/null; then
  exit 0
fi

generate_cert() {
  local name=$1
  shift

  openssl genrsa -out "$certs/$name.key" 2048
  openssl req -new -sha256 -subj "/O=Redis Test/CN=127.0.0.1" -key "$certs/$name.key" |
    openssl x509 -req -sha256 -CA "$certs/ca.crt" -CAkey "$certs/ca.key" -CAcreateserial \
      -days 365 "$@" -out "$certs/$name.crt"
}

openssl genrsa -out "$certs/ca.key" 4096
openssl req -x509 -new -nodes -sha256 -key "$certs/ca.key" -days 3650 \
  -subj "/O=Redis Test/CN=Certificate Authority" -out "$certs/ca.crt"

printf '[ client_cert ]\nkeyUsage = digitalSignature, keyEncipherment\nnsCertType = client\n' \
  >"$certs/openssl.cnf"

generate_cert redis
generate_cert client -extfile "$certs/openssl.cnf" -extensions client_cert

# The Redis container reads the key as another user.
chmod 644 "$certs"/*.key
