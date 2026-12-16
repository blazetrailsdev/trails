#!/usr/bin/env bash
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
