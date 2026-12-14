#!/usr/bin/env bash
# `pnpm examples:typecheck`: type checks every example app with a `typecheck`
# script, the guides' snippets and the website playground, against the built
# packages. CI's "Examples type check" step runs this. CI_BG_JOBS (default 4) caps
# how many run at once.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
CI_BG_DIR=$(mktemp -d)
export CI_BG_DIR CI_BG_JOBS="${CI_BG_JOBS:-4}"
trap 'rm -rf "$CI_BG_DIR"' EXIT

# chat and electron-writebook build their views first and take the longest, so
# they start first.
apps="chat electron-writebook"
for dir in examples/*/; do
  app=$(basename "$dir")
  case " $apps " in *" $app "*) continue ;; esac
  if node -e "process.exit(require('./${dir}package.json').scripts?.typecheck ? 0 : 1)"; then
    apps="$apps $app"
  fi
done

ids="$apps guides playground"
{
  for app in $apps; do echo "$app: cd examples/$app && pnpm typecheck"; done
  echo "guides: pnpm guides:typecheck"
  echo "playground: pnpm --filter @blazetrails/website run playground:typecheck"
} | node scripts/ci/bg-gates.mjs start >/dev/null

failed=""
for id in $ids; do
  echo "::group::$id"
  node scripts/ci/bg-gates.mjs wait "$id" || failed="$failed $id"
  echo "::endgroup::"
done
node scripts/ci/bg-gates.mjs summary
[ -z "$failed" ] || { echo "::error::examples typecheck failed:$failed"; exit 1; }
