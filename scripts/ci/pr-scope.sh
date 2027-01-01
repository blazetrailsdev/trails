#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

ALL_PROMISE_SHARDS=$(jq -c . "$root/scripts/ci/promise-shards.json")
PROMISE_ALL_RE='^(eslint/|packages/parity/eslint/|eslint\.config\.mjs$|package\.json$|pnpm-lock\.yaml$|packages/parity/lib/promise-count|tsconfig[^/]*\.json$|parity/promise-count-mark\.json$)'

SATELLITES='activestorage:activestorage:dependencies,peerDependencies,devDependencies
actioncable:actioncable:dependencies,peerDependencies,devDependencies
actioncable:flipper:dependencies
actioncable:devise-webauthn:dependencies
actioncable:rack-attack:dependencies,peerDependencies,devDependencies
actioncable:redis:dependencies,peerDependencies,devDependencies
actioncable:redis-client:dependencies,peerDependencies,devDependencies
compat:website:dependencies,peerDependencies,devDependencies'
ALL_SAT_LANES=$(cut -d: -f1 <<<"$SATELLITES" | awk '!seen[$0]++' | tr '\n' ' ' | sed 's/ $//')
SAT_ALL_RE='^(pnpm-lock\.yaml$|pnpm-workspace\.yaml$|package\.json$|\.github/|scripts/ci/pr-scope\.sh$)'

COMPARISON_FULL_PKGS='ruby-compat aasm activesupport parity actionpack activerecord activemodel arel actionview android-key-attestation cbor date devise-webauthn did-you-mean discard ember-cli-trails globalid i18n inertia kaminari omniauth-auth0 omniauth-entra-id omniauth-facebook omniauth-github omniauth-gitlab omniauth-google-oauth2 omniauth-openid-connect omniauth-saml mail redis-client state-machines state-machines-activemodel state-machines-activerecord state-machines-audit-trail state-machines-diagram state-machines-graphviz tpm-key-attestation tzinfo webauthn examples/chat/packages/kredis'
COMPARISON_FULL_RE='^(vendor/|parity/|eslint|docs/ruby-ts-conventions\.md$|(packages/[^/]+/|examples/chat/(packages/[^/]+/)?)?parity\.config\.ts$|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|package\.json$|tsconfig[^/]*\.json$|vitest[^/]*\.config\.ts$|\.github/|scripts/)'
COMPARISON_FREE_RE='^scripts/(bench|boot-graph|package-size|papers|tasks|guides-typecheck)/'
COMPARISON_MAX_PKGS=6
COMPARISON_EXAMPLES_RE='examples/chat(/packages/[a-z0-9-]+)?'

changed_packages() {
  sed -nE 's#^packages/([^/]+)/.*#\1#p' <<<"$1" | sort -u
}

direct_deps() {
  local pkg="$1" fields="$2"
  jq -r --arg fields "$fields" \
    '. as $p | $fields | split(",")[] | ($p[.] // {}) | keys[] | select(startswith("@blazetrails/")) | sub("@blazetrails/"; "")' \
    "$root/packages/$pkg/package.json"
}

promise_packages() {
  local files="$1" pkgs retyped
  pkgs=$(changed_packages "$files")
  retyped=$(grep -E '^packages/[^/]+/tsconfig[^/]*\.json$' <<<"$files" | grep -vE '/tsconfig\.test[^/]*$' || true)
  if [ -n "$retyped" ]; then
    pkgs=$(printf '%s\n%s\nscripts\n' "$pkgs" "$(dependents "$(changed_packages "$retyped")" devDependencies | grep -v /)")
  fi
  if grep -q '^scripts/' <<<"$files"; then pkgs=$(printf '%s\nscripts\n' "$pkgs"); fi
  sort -u <<<"$pkgs" | grep . || true
}

promise_shards() {
  local files="$1"
  if grep -qE "$PROMISE_ALL_RE" <<<"$files"; then
    echo "$ALL_PROMISE_SHARDS"
    return
  fi
  promise_packages "$files" | jq -cRn --argjson shards "$ALL_PROMISE_SHARDS" '[inputs] as $pkgs
    | $shards | map(select((.filter | split(" ")) as [$flag, $list] | ($list | split(",")) as $named
      | $pkgs | any(. as $pkg | ($named | index([$pkg]) != null) == ($flag == "--only"))))'
}

sat_lanes() {
  local files="$1" pkgs out="" name pkg fields
  if grep -qE "$SAT_ALL_RE" <<<"$files"; then
    echo "$ALL_SAT_LANES"
    return
  fi
  pkgs=$(changed_packages "$files")
  while IFS=: read -r name pkg fields; do
    if grep -qxFf <({ echo "$pkg"; direct_deps "$pkg" "$fields"; }) <<<"$pkgs"; then
      out="$out $name"
    fi
  done <<<"$SATELLITES"
  out=$(tr ' ' '\n' <<<"${out# }" | awk '!seen[$0]++' | tr '\n' ' ')
  echo "${out% }"
}

dependents() {
  local pkgs="$1" more="${2:-}" edges next
  edges=$(jq -rn --arg root "$root/" --arg more "$more" '[inputs | {
      name: (.name // "" | sub("@blazetrails/"; "")),
      token: (input_filename | ltrimstr($root) | sub("/package.json$"; "") | sub("^packages/"; "")),
      deps: ((.dependencies // {}) + (.peerDependencies // {}) + (.[$more] // {}) | keys | map(select(startswith("@blazetrails/")) | sub("@blazetrails/"; "")))
    }] | (map({key: .name, value: .token}) | from_entries) as $tokens
    | .[] | .token as $t | .deps[] | "\($tokens[.] // .) \($t)"' \
    "$root"/packages/*/package.json "$root"/examples/chat/package.json "$root"/examples/chat/packages/*/package.json)
  while :; do
    next=$(awk 'NR == FNR { seen[$0] = 1; print; next } ($1 in seen) { print $2 }' <(echo "$pkgs") - <<<"$edges" | sort -u)
    if [ "$next" = "$pkgs" ]; then break; fi
    pkgs="$next"
  done
  echo "$pkgs"
}

comparison_scope() {
  local files="$1" pkgs examples
  if grep -vE "$COMPARISON_FREE_RE" <<<"$files" | grep -qE "$COMPARISON_FULL_RE"; then return; fi
  pkgs=$(changed_packages "$files")
  examples=$(grep -oE "^$COMPARISON_EXAMPLES_RE/" <<<"$files" | sed 's#/$##' | sort -u || true)
  if [ -z "$pkgs$examples" ]; then return; fi
  if [ -n "$pkgs" ] && grep -qvE '^[a-z0-9-]+$' <<<"$pkgs"; then return; fi
  pkgs=$(dependents "$(printf '%s\n%s\n' "$pkgs" "$examples" | grep . | sort -u)")
  if grep -qxFf <(tr ' ' '\n' <<<"$COMPARISON_FULL_PKGS") <<<"$pkgs"; then return; fi
  if [ "$(wc -l <<<"$pkgs")" -gt "$COMPARISON_MAX_PKGS" ]; then return; fi
  tr '\n' ' ' <<<"$pkgs" | sed 's/ $//'
}

scope() {
  local files="$1"
  echo "promise_shards=$(promise_shards "$files")"
  echo "sat_lanes=$(sat_lanes "$files")"
  echo "comparison_scope=$(comparison_scope "$files")"
}

if [ "${1:-}" = --print-comparison-full-packages ]; then
  echo "$COMPARISON_FULL_PKGS"
  exit 0
fi

if [ "${1:-}" = --files ]; then
  scope "$2"
  exit 0
fi

if [ "${1:-}" = --print-promise-packages ]; then
  promise_packages "$2"
  exit 0
fi

if [ "${1:-}" = --self-test ]; then
  expect() {
    local got
    got=$(scope "$1" | grep "^$2=" | cut -d= -f2-)
    if [ "$got" != "$3" ]; then
      echo "pr-scope self-test: files=[$1] $2 got [$got] want [$3]" >&2
      exit 1
    fi
  }
  expect_promises() {
    local got
    got=$(promise_packages "$1" | tr '\n' ' ' | sed 's/ $//')
    if [ "$got" != "$2" ]; then
      echo "pr-scope self-test: files=[$1] promise_packages got [$got] want [$2]" >&2
      exit 1
    fi
  }
  expect_promises "packages/jwt/lib/jwt.ts" "jwt"
  expect_promises $'packages/actionview/lib/a.ts\nscripts/papers/cli.ts' "actionview scripts"
  expect_promises "docs/x.md" ""
  expect_promises "packages/jwt/parity/promise-count-mark.json" "jwt"
  expect_promises "packages/jwt/tsconfig.test.json" "jwt"
  expect_promises "packages/jwt/test/fixtures/tsconfig.json" "jwt"
  expect_promises "packages/jwt/tsconfig.json" "devise devise-i18n devise-invitable devise-passwordless devise-security devise-two-factor devise-webauthn jwt oauth2 omniauth-auth0 omniauth-entra-id omniauth-facebook omniauth-github omniauth-gitlab omniauth-google-oauth2 omniauth-oauth2 omniauth-openid-connect scripts vite-plugin-trails web-push"
  expect "docs/x.md" promise_shards "[]"
  expect $'packages/activerecord/lib/base.ts\npackages/activerecord/tsconfig.test.json' promise_shards \
    '[{"shard":"activerecord","filter":"--only activerecord"}]'
  expect "packages/brand-new/lib/a.ts" promise_shards "$(jq -c '[.[-1]]' <<<"$ALL_PROMISE_SHARDS")"
  for file in tsconfig.json pnpm-lock.yaml package.json eslint.config.mjs eslint/no-raw-sql.mjs \
    packages/parity/eslint/no-swallowed-rejection.mjs parity/promise-count-mark.json; do
    expect "$file" promise_shards "$ALL_PROMISE_SHARDS"
  done

  expect "packages/jwt/lib/jwt.ts" sat_lanes ""
  expect "packages/activestorage/lib/service.ts" sat_lanes "activestorage"
  expect "packages/actioncable/lib/server.ts" sat_lanes "actioncable compat"
  expect "packages/tsc-core/lib/a.ts" sat_lanes ""
  expect "packages/pg/lib/a.ts" sat_lanes "actioncable"
  expect "packages/rack-attack/lib/a.ts" sat_lanes "actioncable"
  expect "packages/flipper/lib/a.ts" sat_lanes "actioncable"
  expect $'packages/actioncable/lib/a.ts\npackages/rack-attack/lib/a.ts' sat_lanes "actioncable compat"
  expect "packages/image-processing/lib/a.ts" sat_lanes "activestorage"
  expect "packages/browser-runtime/lib/a.ts" sat_lanes "compat"
  expect "packages/ruby-compat/lib/object.ts" sat_lanes "$ALL_SAT_LANES"
  expect "pnpm-lock.yaml" sat_lanes "$ALL_SAT_LANES"
  expect ".github/workflows/ci.yml" sat_lanes "$ALL_SAT_LANES"
  expect "scripts/bench/conduit/run.sh" sat_lanes ""

  expect "packages/raabro/lib/a.ts" comparison_scope "examples/chat fugit raabro solid-queue"
  expect $'packages/web-push/lib/a.ts\npackages/raabro/test/a.test.ts' comparison_scope "examples/chat fugit raabro solid-queue web-push"
  expect $'packages/raabro/lib/a.ts\nscripts/bench/conduit/run.sh\nexamples/conduit/README.md' comparison_scope "examples/chat fugit raabro solid-queue"
  expect "packages/thor/lib/thor.ts" comparison_scope ""
  expect "packages/trailties/lib/engine.ts" comparison_scope ""
  expect $'packages/raabro/lib/a.ts\npackages/ruby-compat/lib/object.ts' comparison_scope ""
  expect "packages/activerecord/lib/base.ts" comparison_scope ""
  expect "packages/actionpack/lib/a.ts" comparison_scope ""
  expect "packages/tse-compiler/lib/a.ts" comparison_scope ""
  expect "packages/stimulus/lib/a.ts" comparison_scope "examples/chat stimulus"
  expect $'packages/raabro/lib/a.ts\nvendor/sources.ts' comparison_scope ""
  expect $'packages/raabro/lib/a.ts\nparity/conventions.ts' comparison_scope ""
  expect $'packages/raabro/lib/a.ts\npackages/raabro/parity.config.ts' comparison_scope ""
  expect $'packages/raabro/lib/a.ts\npnpm-lock.yaml' comparison_scope ""
  expect $'packages/raabro/lib/a.ts\nscripts/ci/pr-scope.sh' comparison_scope ""
  expect $'packages/a/x\npackages/b/x\npackages/c/x\npackages/d/x\npackages/e/x\npackages/f/x\npackages/g/x' comparison_scope ""
  expect "examples/chat/app/models/room.ts" comparison_scope "examples/chat"
  expect $'packages/raabro/lib/a.ts\nexamples/chat/app/a.ts\nexamples/chat/packages/surfguard/lib/a.ts' comparison_scope "examples/chat examples/chat/packages/surfguard fugit raabro solid-queue"
  expect "examples/chat/parity.config.ts" comparison_scope ""
  expect $'packages/raabro/lib/a.ts\nexamples/chat/packages/surfguard/parity.config.ts' comparison_scope ""
  expect "examples/chat/packages/surfguard/lib/a.ts" comparison_scope "examples/chat examples/chat/packages/surfguard"
  expect "examples/chat/packages/kredis/lib/a.ts" comparison_scope ""
  expect "docs/x.md" comparison_scope ""
  expect 'packages/$(id)/x' comparison_scope ""
  script=$(realpath "$0")
  repo=$(mktemp -d)
  trap 'rm -rf "$repo"' EXIT
  unset $(git rev-parse --local-env-vars)
  git -C "$repo" init -q
  mkdir -p "$repo/packages/raabro/lib"
  echo x >"$repo/packages/raabro/lib/a.ts"
  git -C "$repo" add -A
  git -C "$repo" -c user.name=t -c user.email=t@t commit -qm a
  git -C "$repo" mv packages/raabro/lib/a.ts moved.ts
  git -C "$repo" -c user.name=t -c user.email=t@t commit -qm b
  got=$(cd "$repo" && bash "$script" HEAD~1 HEAD | grep '^comparison_scope=' | cut -d= -f2-)
  if [ "$got" != "examples/chat fugit raabro solid-queue" ]; then
    echo "pr-scope self-test: rename out of packages/raabro got [$got]" >&2
    exit 1
  fi
  echo "pr-scope self-test: ok"
  exit 0
fi

base="$1" head="$2"
if ! files=$(git diff --name-only --no-renames "$base"..."$head" 2>/dev/null); then
  echo "promise_shards=$ALL_PROMISE_SHARDS"
  echo "sat_lanes=$ALL_SAT_LANES"
  echo "comparison_scope="
  exit 0
fi
scope "$files"
