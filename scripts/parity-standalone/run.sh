#!/usr/bin/env bash
# Packs @blazetrails/parity and its workspace runtime closure, copies the
# connection-pool port and its vendored gem into a repository of its own with
# `lib/` at the root, installs the tarballs there, and holds every parity number
# to the ones trails reports for the same port in the same run (RFC 0408).
# Run after `pnpm build`. KEEP=<dir> works in <dir> and leaves it.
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
if grep -E '^package/(test/|dist/|lib/pipeline/fixtures/|eslint/[^/]*(-fixture/|\.test\.mjs$))' <<<"$parity_files"; then
  echo "::error::@blazetrails/parity ships the test files above"
  exit 1
fi
diff <(cd "$ROOT/packages/parity" && git ls-files 'lib/**/*.rb' 'lib/*.rb' | grep -v '^lib/pipeline/fixtures/' | sort -u) \
  <(sed -n 's#^package/\(lib/.*\.rb\)$#\1#p' <<<"$parity_files" | sort)

section "copy the port"
mkdir -p "$APP/vendor/connection_pool"
cp "$HERE"/fixture/{package.json,parity.config.ts} "$APP"
cp "$HERE/fixture/standalone.tsconfig.json" "$APP/tsconfig.json"
cp "$HERE/fixture/standalone.eslint.mjs" "$APP/eslint.config.mjs"
cp -R "$PORT"/{lib,test,parity} "$APP"
cp "$ROOT"/{.prettierrc.json,.pnpmfile.cjs} "$APP"
sed -i 's#"\(\.\./\)*parity/lib/#"@blazetrails/parity/lib/#' "$APP/parity/assertion-receipts.ts"
cp -RL "$ROOT"/vendor/connection_pool/v* "$APP/vendor/connection_pool/"
jq '.sources |= with_entries(select(.key == "connection_pool"))' "$ROOT/vendor/sources.lock.json" >"$APP/vendor/sources.lock.json"
for register in extra-surface-mark import-cycles-mark; do cp "$HERE/fixture/$register.json" "$APP/parity"; done
jq '{"connection-pool"}' "$ROOT/packages/parity/lib/api-compare/constant-residue.json" >"$APP/parity/constant-residue.json"
mkdir -p "$APP/docs"
cp -R "$ROOT/docs/porting" "$APP/docs"
printf '%s\n' node_modules vendor dist parity/output parity/eslint '*.tsbuildinfo' >"$APP/.gitignore"

section "install"
node "$HERE/dependencies.mjs" "$APP" "$WORK/tarballs" "$ROOT"
(cd "$APP" && pnpm install --prefer-offline --no-frozen-lockfile)
(cd "$APP" && pnpm exec prettier --log-level warn --write parity/constant-residue.json)

section "commit"
cd "$APP"
git init --quiet --initial-branch=main
git config user.name parity
git config user.email parity@example.invalid
git add --all
git commit --quiet --message "connection_pool"
git tag base
git update-ref refs/remotes/origin/main HEAD
parity() { node_modules/.bin/parity "$@"; }
quiet() {
  local log
  log="$("$@" 2>&1)" || { echo "$log"; echo "::error::failed: $*"; return 1; }
}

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
quiet parity promises --all
wait "$eslint"
for gate in lint:counts import-cycles api:sends control-bytes; do quiet parity "$gate"; done
test -z "$(git status --porcelain)" || { git status --short; echo "::error::a gate left the tree dirty"; exit 1; }

section "hooks"
node "$HERE/hooks.mjs" "$ROOT/packages/parity/README.md" "$APP/.git/hooks"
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
