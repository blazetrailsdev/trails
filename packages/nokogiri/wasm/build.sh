#!/usr/bin/env bash
set -euo pipefail

LIBXML2_WASM_VERSION=0.7.2
LIBXML2_WASM_REPO=https://github.com/jameslan/libxml2-wasm.git
LIBXML2_COMMIT=f52e859efe97cf3f0b78d731976402748878529a
EM_VERSION=5.0.2

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

git clone --quiet --branch "v$LIBXML2_WASM_VERSION" --depth 1 -c advice.detachedHead=false "$LIBXML2_WASM_REPO" "$work/src"
git -C "$work/src" submodule update --quiet --init --depth 1 libxml2
test "$(git -C "$work/src/libxml2" rev-parse HEAD)" = "$LIBXML2_COMMIT"
cp "$here/emcc.txt" "$here/exported-functions.txt" "$here/exported-runtime-functions.txt" "$work/src/binding/"

docker run --rm -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" -v "$work/src:/src" -w /src "emscripten/emsdk:$EM_VERSION" bash -euc '
  apt-get update -qq && apt-get install -qq -y autoconf automake libtool pkg-config >/dev/null
  trap "chown -R \$HOST_UID:\$HOST_GID /src" EXIT
  mkdir -p out && cd out
  emconfigure ../libxml2/autogen.sh --with-winpath --without-sax1 --without-modules --without-threads --without-catalog --without-debug --disable-shared --enable-static CFLAGS="-O2"
  emmake make -j"$(nproc)"
  emcc @../binding/emcc.txt
'

pkg="$work/pkg"
mkdir -p "$pkg/a/lib" "$pkg/b/lib"
npm pack --silent --pack-destination "$work" "libxml2-wasm@$LIBXML2_WASM_VERSION"
tar -xzf "$work/libxml2-wasm-$LIBXML2_WASM_VERSION.tgz" -C "$work"
cp "$work/package/lib/libxml2raw.mjs" "$work/package/lib/libxml2.mjs" "$pkg/a/lib/"
cp "$work/package/lib/libxml2.mjs" "$pkg/b/lib/"
added="$(git -C "$work/src" show "v$LIBXML2_WASM_VERSION:binding/exported-functions.txt" | comm -13 - "$here/exported-functions.txt" | sed 's/^_\(.*\)/_\1: \1/' | paste -sd, - | sed 's/,/, /g')"
printf "\n" >> "$pkg/b/lib/libxml2.mjs"
echo "export const { getValue, setValue, $added } = libxml2;" >> "$pkg/b/lib/libxml2.mjs"
sed 's/import\(("\(node:\)\{0,1\}module")\)/((m)=>import(m))\1/' "$work/src/out/libxml2raw.mjs" > "$pkg/b/lib/libxml2raw.mjs"
(cd "$pkg" && git diff --no-index --src-prefix= --dst-prefix= a b || true) > "$root/patches/libxml2-wasm@$LIBXML2_WASM_VERSION.patch"
