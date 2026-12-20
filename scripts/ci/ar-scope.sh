#!/usr/bin/env bash
set -uo pipefail

report="${RUNNER_TEMP:-$(mktemp -d)}/ar-scope.json"
rm -f "$report"

pnpm vitest run "$@" --project '!system' ${AR_SHARD:+--shard="$AR_SHARD" --passWithNoTests} \
  --reporter=default --reporter=json --outputFile.json="$report"
status=$?
if [ "$status" -ne 0 ]; then
  exit "$status"
fi
if [ "${AR_SHARD:-1/1}" != 1/1 ]; then
  exit 0
fi
if [ -s "$report" ] && node -e '
  const report = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
  process.exit(report.numTotalTestSuites > 0 ? 0 : 1);
' "$report"; then
  exit 0
fi
echo "::error title=AR scope ran no files::vitest exited 0 with no Test Files summary" >&2
exit 1
