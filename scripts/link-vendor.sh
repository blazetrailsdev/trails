#!/usr/bin/env bash
set -euo pipefail

unset $(git rev-parse --local-env-vars)

TARGET="$(cd "${1:-$(dirname "${BASH_SOURCE[0]}")/..}" && pwd)"
MAIN_REPO="$(dirname "$(git -C "$TARGET" rev-parse --path-format=absolute --git-common-dir)")"

VENDOR_PATHS="$(cd "$TARGET" && pnpm --silent tsx vendor/fetch.ts --print-paths)"
while IFS= read -r src; do
  if [[ -z "$src" ]]; then continue; fi
  name="$(basename "$(dirname "$src")")"
  rel="vendor/$name/$(basename "$src")"
  dst="$TARGET/$rel"
  if [[ -e "$dst/.git" ]]; then continue; fi
  if [[ -e "$dst" ]]; then
    echo "    ERROR: $dst is not a clone. Remove it and run \`pnpm vendor:link\` again." >&2
    exit 1
  fi
  if [[ -L "$dst" ]]; then unlink "$dst"; fi
  main_clone="$MAIN_REPO/$rel"
  if [[ -e "$main_clone/.git" ]]; then
    main_sha="$(git -C "$main_clone" rev-parse HEAD)"
    want_sha="$(LOCKFILE="$TARGET/vendor/sources.lock.json" SOURCE_NAME="$name" node -e 'const fs=require("fs"); const lock=JSON.parse(fs.readFileSync(process.env.LOCKFILE,"utf8")); process.stdout.write(lock.sources[process.env.SOURCE_NAME]?.sha ?? "")')"
    if [[ -z "$want_sha" || "$main_sha" == "$want_sha" ]]; then
      mkdir -p "$TARGET/vendor/$name"
      ln -s "$main_clone" "$dst"
      echo "    linked $rel -> $main_clone"
      continue
    fi
    echo "    $rel: main's clone HEAD ($main_sha) differs from the lockfile ($want_sha) — fetching into $TARGET"
  else
    echo "    $rel missing from main worktree — fetching into $TARGET (local main is behind)"
  fi
  ( cd "$TARGET" && pnpm --silent vendor:fetch --source "$name" )
done <<< "$VENDOR_PATHS"
