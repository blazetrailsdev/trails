#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

LIBXML2_WASM_VERSION=0.7.2
LIBXML2_WASM_REPO=https://github.com/jameslan/libxml2-wasm.git
LIBXML2_COMMIT=f52e859efe97cf3f0b78d731976402748878529a
LIBXML2_WASM_COMMIT=6e4dc82a323b6d27f2b3aca6dbec868949be83b7
EMSDK_IMAGE=emscripten/emsdk:5.0.2@sha256:5c44c83e0c8851219f2aee6336fc341202405413cff7deab2dccae645c417481

here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

git clone --quiet --branch "v$LIBXML2_WASM_VERSION" --depth 1 -c advice.detachedHead=false "$LIBXML2_WASM_REPO" "$work/src"
git -C "$work/src" submodule update --quiet --init --depth 1 libxml2
test "$(git -C "$work/src" rev-parse HEAD)" = "$LIBXML2_WASM_COMMIT"
test "$(git -C "$work/src/libxml2" rev-parse HEAD)" = "$LIBXML2_COMMIT"
for patch in "$here"/patches/*.patch; do git -C "$work/src/libxml2" apply "$patch"; done
cp "$here/emcc.txt" "$here/exported-functions.txt" "$here/exported-runtime-functions.txt" "$work/src/binding/"

docker run --rm -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" -v "$work/src:/src" -w /src "$EMSDK_IMAGE" bash -euc '
  apt-get update -qq && apt-get install -qq -y autoconf=2.71-3 automake=1:1.16.5-1.3ubuntu1 libtool=2.4.7-7build1 pkg-config=1.8.1-2build1 >/dev/null
  trap "chown -R \$HOST_UID:\$HOST_GID /src" EXIT
  mkdir -p out && cd out
  emconfigure ../libxml2/autogen.sh --with-winpath --without-sax1 --without-modules --without-threads --without-catalog --without-debug --disable-shared --enable-static CFLAGS="-O2"
  emmake make -j"$(nproc)"
  emcc @../binding/emcc.txt
'

added="$(git -C "$work/src" show "v$LIBXML2_WASM_VERSION:binding/exported-functions.txt" | comm -13 - "$here/exported-functions.txt" | sed 's/^_\(.*\)/_\1: \1/' | paste -sd, - | sed 's/,/, /g')"
printf "\nexport const { getValue, setValue, UTF8ToString, lengthBytesUTF8, stringToUTF8, _malloc: malloc, %s } = libxml2;\nexport const heapU8 = () => libxml2.HEAPU8;\n" "$added" > "$here/libxml2.mjs.append"
sed 's/import\(("\(node:\)\{0,1\}module")\)/((m)=>import(m))\1/' "$work/src/out/libxml2raw.mjs" > "$here/libxml2raw.mjs"
