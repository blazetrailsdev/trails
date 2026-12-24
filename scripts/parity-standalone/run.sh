#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HERE="$ROOT/scripts/parity-standalone"
WORK="$(realpath "${KEEP:-$(mktemp -d)}")"
[ -n "${KEEP:-}" ] || trap 'rm -rf "$WORK"' EXIT
APP="$WORK/connection-pool"
PORT="$ROOT/packages/connection-pool"
unset PARITY_OUTPUT_DIR
unset $(git rev-parse --local-env-vars)

section() { echo "== $1 (${SECONDS}s)"; }

section "pack"
mkdir -p "$WORK/tarballs"
node "$HERE/closure.mjs" "$ROOT" @blazetrails/parity @blazetrails/connection-pool @blazetrails/vitest-matchers >"$WORK/closure"
xargs -P 4 -d '\n' -I{} pnpm --dir {} pack --pack-destination "$WORK/tarballs" <"$WORK/closure" >/dev/null
parity_files="$(tar -tzf "$WORK"/tarballs/blazetrails-parity-*.tgz)"
if grep -E '^package/(test/|dist/|lib/pipeline/fixtures/|eslint/[^/]*(-fixture/|\.test\.mjs$)|.*_test\.rb$)' <<<"$parity_files"; then
  echo "::error::@blazetrails/parity ships the test files above"
  exit 1
fi
diff <(cd "$ROOT/packages/parity" && git ls-files 'lib/**/*.rb' 'lib/*.rb' | grep -vE '^lib/pipeline/fixtures/|_test\.rb$' | sort -u) \
  <(sed -n 's#^package/\(lib/.*\.rb\)$#\1#p' <<<"$parity_files" | sort)

section "copy the port"
GEM=connection_pool
mkdir -p "$APP/vendor"
cp "$HERE"/fixture/{package.json,parity.config.ts} "$APP"
cp "$HERE/fixture/standalone.tsconfig.json" "$APP/tsconfig.json"
cp "$HERE/fixture/standalone.tsconfig.test.json" "$APP/tsconfig.test.json"
cp "$HERE/fixture/standalone.eslint.mjs" "$APP/eslint.config.mjs"
cp "$HERE/fixture/standalone.pnpmfile.cjs" "$APP/.pnpmfile.cjs"
cp "$HERE/fixture/standalone.gitignore" "$APP/.gitignore"
ref="$(jq -er --arg gem "$GEM" '.sources[$gem].ref' "$ROOT/vendor/sources.lock.json")"
sed -i "s/ref: \"[^\"]*\"/ref: \"$ref\"/" "$APP/parity.config.ts"
cp -R "$PORT"/{lib,test,parity} "$APP"
sed -i 's#// eslint-disable-next-line vitest/.*##' "$APP"/test/*.ts
cp "$ROOT/.prettierrc.json" "$APP"
sed -i 's#"\(\.\./\)*parity/lib/#"@blazetrails/parity/lib/#' "$APP/parity/assertion-receipts.ts"
mkdir -p "$APP/parity/eslint"
cp "$HERE/fixture/no-bare-ruby-compat-import.json" "$APP/parity/eslint"
cp -RL "$ROOT/vendor/$GEM" "$APP/vendor/$GEM"
jq --arg gem "$GEM" '.sources |= with_entries(select(.key == $gem))' "$ROOT/vendor/sources.lock.json" >"$APP/vendor/sources.lock.json"
for register in extra-surface-mark import-cycles-mark; do cp "$HERE/fixture/$register.json" "$APP/parity"; done
mkdir -p "$APP/docs"
cp -R "$ROOT/docs/porting" "$APP/docs"

section "install"
node "$HERE/dependencies.mjs" "$APP" "$WORK/tarballs" "$ROOT" "$PORT"
(cd "$APP" && pnpm install --prefer-offline --no-frozen-lockfile)

parity() { node_modules/.bin/parity "$@"; }
quiet() {
  local log
  log="$("$@" 2>&1)" || { echo "$log"; echo "::error::failed: $*"; return 1; }
}

section "commit"
cd "$APP"
git init --quiet --initial-branch=main
git config user.name parity
git config user.email parity@example.invalid
git add --all
git commit --quiet --message "connection_pool"
git update-ref refs/remotes/origin/main HEAD

section "seed the constant record"
quiet node_modules/.bin/tsc --build
quiet parity api
quiet parity class-paths --record
diff <(jq -S '{"connection-pool"}' "$ROOT/packages/parity/lib/api-compare/constant-residue.json") \
  <(jq -S . parity/constant-residue.json)
git add parity/constant-residue.json
git commit --quiet --message "constant record"
git tag base
git update-ref refs/remotes/origin/main HEAD

section "the whole stack, in trails and outside it"
mkdir -p "$WORK/trails"
(
  cd "$ROOT"
  export PARITY_OUTPUT_DIR="$WORK/trails"
  quiet pnpm exec parity comparison --package connection-pool
  pnpm exec parity api:privates --package connection-pool >"$WORK/trails/privates.txt"
) &
trails=$!
quiet parity comparison
output="$APP/parity/output"
parity api:privates --package connection-pool >"$output/privates.txt"
wait "$trails"
for dir in "$WORK/trails" "$output"; do cp "$dir/comparison/gates/arms-report.log" "$dir/arms-report.txt"; done
node "$HERE/numbers.mjs" connection-pool "$WORK/trails" "$output"

section "lint and the gates outside the stack"
quiet node_modules/.bin/eslint --max-warnings 0 . &
eslint=$!
gates="$(node "$HERE/readme.mjs" gates)"
while read -ra gate; do quiet parity "${gate[@]}" </dev/null; done <<<"$gates"
wait "$eslint"
test -z "$(git status --porcelain)" || { git status --short; echo "::error::a gate left the tree dirty"; exit 1; }

section "every lint rule reports"
idle_rules() {
  cat "$HERE/fixture/probe.txt" >>"$1"
  printf 'export const control = "\x01";\n' >>"$1"
  comm -23 \
    <(node_modules/.bin/eslint --print-config "$1" | jq -r '.rules | keys[]' | sort) \
    <(node_modules/.bin/eslint --format json "$1" | jq -r '.[].messages[].ruleId // "a parse error"' | sort -u) |
    sed "s#^#$1: #"
}
idle="$(for file in lib/timed-stack.ts test/connection-pool.test.ts; do idle_rules "$file" & done; wait)"
test -z "$idle" || { echo "$idle"; echo "::error::the rules above reported nothing on fixture/probe.txt"; exit 1; }
git checkout --quiet lib test

section "hooks"
node "$HERE/readme.mjs" hooks "$APP/.git/hooks"
printf '/** @noRailsEquivalent PERMANENT */\nexport class Lease {}\n' >lib/lease.ts
printf 'export { Lease } from "./lease.js";\n' >>lib/index.ts
git add --all
quiet git commit --message "a class"
git show --name-only --format= HEAD | grep -qx parity/constant-residue.json ||
  { echo "::error::pre-commit staged no constant record"; exit 1; }
git reset --quiet --hard base
printf '\n/** @internal */\nexport type Lease = ConnectionPool;\n' >>lib/fork.ts
quiet git commit --all --message "a type"
git init --quiet --bare "$WORK/remote.git"
if git push --quiet "$WORK/remote.git" HEAD:refs/heads/x 2>/dev/null; then
  echo "::error::pre-push let an uncompared change through"
  exit 1
fi
quiet parity changed
quiet git push "$WORK/remote.git" HEAD:refs/heads/x
git switch --quiet --create other base
sed -i '1i /** @internal */\nexport type Pool = ConnectionPool;\n' lib/fork.ts
quiet git commit --all --message "another type"
git switch --quiet main
for rewrite in "merge --no-edit other" "rebase --force-rebase base"; do
  log="$(git $rewrite 2>&1)" || { echo "$log"; exit 1; }
  grep -q "lint clean" <<<"$log" || { echo "$log"; echo "::error::no hook linted after git $rewrite"; exit 1; }
done

section "passed"
