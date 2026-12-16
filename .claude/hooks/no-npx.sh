#!/usr/bin/env bash
# PreToolUse hook on Bash: refuses `npx`. Outside the workspace npx silently
# installs the registry's latest version of a tool, and inside it is slower
# than `pnpm exec`. Only a command-position npx is refused (line start, or
# after `;`, `&`, `|`, `(` or `$(`), so prose mentioning it in a heredoc or a
# quoted argument passes. Exit 2 hands stderr back to the agent.
set -euo pipefail
cmd="$(jq -r '.tool_input.command // ""')"
if printf '%s\n' "$cmd" | grep -qE '(^|[;&|(])[[:space:]]*(sudo[[:space:]]+)?npx([[:space:]]|$)'; then
  echo "Do not use npx: run a workspace tool with \`pnpm exec <tool>\` (or its \`pnpm <script>\`). See CLAUDE.md, \"Working in this repo\"." >&2
  exit 2
fi
