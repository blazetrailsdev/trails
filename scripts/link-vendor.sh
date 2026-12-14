#!/usr/bin/env bash
# link-vendor.sh — give a worktree each vendor/<name>/<version>/ clone its
# vendor/sources.ts names and it lacks.
#
# Usage: scripts/link-vendor.sh [<worktree>]   (default: this checkout)
#
# A missing clone is symlinked from the main worktree when the HEAD there is the
# sha the worktree's lockfile pins. Where the main worktree lacks it, or holds
# another sha, it is fetched into the worktree instead.
set -euo pipefail

# A git hook exports GIT_DIR, which would answer every `git -C` below.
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
    # Read through env vars: a worktree path can hold characters that would
    # break a quoted JS literal.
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
