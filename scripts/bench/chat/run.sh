#!/usr/bin/env bash
# The chat request-path benchmark (RFC 0381): the smoke check, a k6 warm-up,
# then the measured examples/chat/test/performance/http.js run. Writes
# $OUT/record.json and $OUT/report.md.
#
#   OUT=/tmp/chat bash scripts/bench/chat/run.sh
#
# Needs: examples/chat/build.sh run (or rails/build.sh for APP=rails), k6, jq,
# curl, and sudo + systemd-run (falls back to taskset).
set -euo pipefail
APP_NAME="${APP:-trails}"
HERE="$(cd "$(dirname "$0")" && pwd)"
TRAILS="$(cd "$HERE/../../.." && pwd)"
CHAT="$TRAILS/examples/chat"
OUT="${OUT:-$(mktemp -d -t chat-bench.XXXXXX)}"
VUS="${VUS:-200}"
WARMUP="${WARMUP:-30s}"
DURATION="${DURATION:-2m}"
PORT="${PORT:-3000}"
PASS="${PASS:-plain}"
BASE_URL="http://127.0.0.1:$PORT"
SERVER_CPU="${SERVER_CPU:-0}"
source "$HERE/../harness.sh"
WORKER_CPU="${WORKER_CPU:-$(cpus_except "$(cpu_siblings "$SERVER_CPU")" | cut -d, -f1)}"
K6_CPUS="${K6_CPUS:-$(cpus_except "$(cpu_siblings "$SERVER_CPU")" "$(cpu_siblings "$WORKER_CPU")")}"
case "$APP_NAME" in
  trails) START="$CHAT/start.sh" BASELINE="" ;;
  rails)
    START="$HERE/rails/start.sh"
    BASELINE="Campfire on the Solid stack (Ruby $(bash "$START" ruby-version), Rails 8.1.4.1)"
    ;;
  *) echo "APP must be trails or rails" >&2; exit 2 ;;
esac
NODE_HOOKS="$(node_hooks "$PASS")" || exit 2
if [ "$APP_NAME" = rails ] && [ "$PASS" != plain ]; then
  echo "the cpu and alloc passes profile Node; run APP=rails with PASS=plain" >&2
  exit 2
fi
export APP_DIR="$CHAT"
mkdir -p "$OUT/prof"
WEB="${UNIT:-chat-$$}-web"
JOBS="${UNIT:-chat-$$}-jobs"

start_server() {
  trap stop_server EXIT
  bash "$START" reset
  unit_start "$JOBS" "$WORKER_CPU" "$OUT/jobs.log" "$START jobs" PORT="$PORT"
  unit_start "$WEB" "$SERVER_CPU" "$OUT/server.log" "$START web" HOST=127.0.0.1 PORT="$PORT" \
    PROF_DIR="$OUT/prof" "NODE_OPTIONS=${1:-$NODE_HOOKS} ${NODE_EXTRA:-}"
  wait_for_url "$BASE_URL/up"
}

stop_server() {
  trap - EXIT
  unit_stop "$WEB"
  unit_stop "$JOBS"
}

cd "$CHAT/test/performance"
start_server "$(node_hooks plain)"
k6_run -q -e BASE_URL="$BASE_URL" smoke.js 2>&1 | tee "$OUT/smoke.log"
stop_server
rm -f "$OUT"/prof/*

start_server
k6_run -q -e BASE_URL="$BASE_URL" -e VUS="$VUS" -e DURATION="$WARMUP" http.js >"$OUT/k6-warmup.log" 2>&1
before="$(cpu_usec "$WEB")"
worker_before="$(cpu_usec "$JOBS")"
start_ms="$(($(date +%s%N) / 1000000))"
[ "$APP_NAME" = trails ] && unit_signal "$WEB" SIGUSR2
sample_rollup "$WEB" &
sampler=$!
k6_status=0
taskset -c "$K6_CPUS" k6 run -q -e BASE_URL="$BASE_URL" -e VUS="$VUS" -e DURATION="$DURATION" \
  --summary-export "$OUT/k6-summary.json" http.js >"$OUT/k6.log" 2>&1 || k6_status=$?
[ "$k6_status" = 0 ] || [ "$k6_status" = 99 ] || exit "$k6_status"
wait "$sampler" || true
after="$(cpu_usec "$WEB")"
worker_after="$(cpu_usec "$JOBS")"
wall_ms="$(($(date +%s%N) / 1000000 - start_ms))"
peak="$(cgroup_stat "$WEB" memory.peak)"
[ "$PASS" = alloc ] && finish_alloc_pass "$WEB"
stop_server

BENCH_NAME=chat BENCH_BASELINE="$BASELINE" BENCH_APP="$APP_NAME" BENCH_PASS="$PASS" \
  BENCH_WORKER_BEFORE="${worker_before:-}" BENCH_WORKER_AFTER="${worker_after:-}" \
  BENCH_THRESHOLDS_OK="$([ "$k6_status" = 0 ] && echo true || echo false)" \
  node "$HERE/../summarize.mjs" "$OUT" "${before:-}" "${after:-}" "${peak:-}" "$wall_ms" "$VUS" \
  "$(git -C "$TRAILS" rev-parse HEAD)" "" >"$OUT/record.json"
node "$HERE/../report.mjs" "$OUT" >"$OUT/report.md"
cat "$OUT/record.json"
if [ "$k6_status" != 0 ]; then
  echo "the measured run crossed the mix's k6 thresholds" >&2
  exit "$k6_status"
fi
