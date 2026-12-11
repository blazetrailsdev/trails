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
EVENT_NAME=pull_request exec node "$root/scripts/ci/plan.mjs" gates "${files[@]}"
