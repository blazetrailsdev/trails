#!/usr/bin/env bash
# Trace which `changes`-job gates a given set of changed paths would flip.
#
# Usage:
#   scripts/ci/gate-trace.sh path [path...]
#   printf '%s\n' path1 path2 | scripts/ci/gate-trace.sh
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
if [ "$#" -gt 0 ]; then
  files=("$@")
else
  mapfile -t files
fi
if [ "${#files[@]}" -eq 0 ]; then
  echo "gate-trace: no paths given" >&2
  exit 2
fi
cd "$root"
BASE="${GATE_TRACE_BASE:-origin/main}" HEAD="${GATE_TRACE_HEAD:-HEAD}" EVENT_NAME=pull_request \
  exec node scripts/ci/plan.mjs gates "${files[@]}"
