#!/usr/bin/env bash
set -euo pipefail
cmd="$(jq -r '.tool_input.command // ""')"
if printf '%s\n' "$cmd" | grep -qE '(^|[;&|(])[[:space:]]*(sudo[[:space:]]+)?npx([[:space:]]|$)'; then
  echo "Do not use npx: run a workspace tool with \`pnpm exec <tool>\` (or its \`pnpm <script>\`). See CLAUDE.md, \"Working in this repo\"." >&2
  exit 2
fi
