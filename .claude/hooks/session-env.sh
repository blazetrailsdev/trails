#!/usr/bin/env bash
# SessionStart hook: pins every Bash call of the session to the repo's
# .tool-versions, whatever its cwd. asdf resolves a shim by walking up from
# the cwd, so a command run from the scratchpad or /tmp would otherwise get
# ~/.tool-versions. Claude Code sources $CLAUDE_ENV_FILE before each command.
set -euo pipefail
[[ -n "${CLAUDE_ENV_FILE:-}" ]] || exit 0
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
versions="$root/.tool-versions"
[[ -f "$versions" ]] || exit 0
shims="${ASDF_DATA_DIR:-$HOME/.asdf}/shims"
{
  printf 'export PATH=%q:"$PATH"\n' "$shims"
  while read -r tool version _; do
    [[ -n "$tool" && "$tool" != \#* ]] || continue
    var="ASDF_$(printf '%s' "$tool" | tr '[:lower:]-' '[:upper:]_')_VERSION"
    printf 'export %s=%q\n' "$var" "$version"
  done < "$versions"
} >> "$CLAUDE_ENV_FILE"
