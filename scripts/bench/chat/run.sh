#!/usr/bin/env bash
set -euo pipefail
export PATH="/opt/node/bin:$PATH"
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
[ -n "$K6_CPUS" ] || K6_CPUS="$(cpus_except "$(cpu_siblings "$SERVER_CPU")")"
case "$APP_NAME" in
  trails) START="$CHAT/start.sh" BASELINE="" QUEUE_DB="$CHAT/storage/db/performance_queue.sqlite3" ;;
  rails)
    START="$HERE/rails/start.sh"
    QUEUE_DB="${CAMPFIRE_DIR:-$TRAILS/tmp/campfire-solid}/storage/db/performance_queue.sqlite3"
    BASELINE="Campfire on the Solid stack (Ruby $(bash "$START" ruby-version), Rails 8.1.4.1)"
    ;;
  *) echo "APP must be trails or rails" >&2; exit 2 ;;
esac
if [ "$PASS" = cable ]; then NODE_HOOKS="$(node_hooks plain)"; else NODE_HOOKS="$(node_hooks "$PASS")" || exit 2; fi
if [ "$APP_NAME" = rails ] && [ "$PASS" != plain ] && [ "$PASS" != cable ]; then
  echo "the cpu and alloc passes profile Node; run APP=rails with PASS=plain" >&2
  exit 2
fi
export APP_DIR="$CHAT"
mkdir -p "$OUT/prof"
WEB="${UNIT:-chat-$$}-web"
JOBS="${UNIT:-chat-$$}-jobs"

APP_ENV=(PORT="$PORT")
[ -n "${RAILS_MAX_THREADS:-}" ] && APP_ENV+=(RAILS_MAX_THREADS="$RAILS_MAX_THREADS")
[ -n "${CAMPFIRE_DIR:-}" ] && APP_ENV+=(CAMPFIRE_DIR="$CAMPFIRE_DIR")
[ -n "${JEMALLOC:-}" ] && APP_ENV+=(JEMALLOC="$JEMALLOC")

start_server() {
  trap stop_server EXIT
  bash "$START" reset
  unit_start "$JOBS" "$WORKER_CPU" "$OUT/jobs.log" "$START jobs" "${APP_ENV[@]}"
  unit_start "$WEB" "$SERVER_CPU" "$OUT/server.log" "$START web" "${APP_ENV[@]}" HOST=127.0.0.1 \
    PROF_DIR="$OUT/prof" "NODE_OPTIONS=${1:-$NODE_HOOKS} ${NODE_EXTRA:-}"
  wait_for_url "$BASE_URL/up"
}

stop_server() {
  trap - EXIT
  local status=0
  unit_stop "$WEB" || status=$?
  unit_stop "$JOBS" || status=$?
  unset "UNIT_LOG[$WEB]" "UNIT_LOG[$JOBS]"
  return "$status"
}

drain_queue() {
  local depth finished last="" idle=0
  while [ "$idle" -lt 240 ]; do
    unit_alive "$JOBS" || { echo "the Solid Queue worker exited" >&2; return 1; }
    depth="$(sqlite3 "$QUEUE_DB" "SELECT (SELECT count(*) FROM solid_queue_ready_executions) + (SELECT count(*) FROM solid_queue_claimed_executions) + (SELECT count(*) FROM solid_queue_scheduled_executions WHERE scheduled_at <= datetime('now'))")"
    if [ "$depth" = 0 ]; then
      [ "$(sqlite3 "$QUEUE_DB" "SELECT count(*) FROM solid_queue_failed_executions")" = 0 ] && return 0
      echo "a job failed: see solid_queue_failed_executions in $QUEUE_DB" >&2
      return 1
    fi
    finished="$(sqlite3 "$QUEUE_DB" "SELECT count(*) FROM solid_queue_jobs WHERE finished_at IS NOT NULL")"
    if [ "$finished" = "$last" ]; then idle=$((idle + 1)); else idle=0 last="$finished"; fi
    sleep 0.5
  done
  echo "the job queue stalled: no job finished in 120 s" >&2
  return 1
}

cd "$CHAT/test/performance"

if [ "$PASS" = cable ]; then
  case "$APP_NAME" in
    trails) POLL="$(sed -n 's/.*pollingInterval: "\([0-9.]*\)\.seconds".*/\1/p' "$CHAT/config/cable.ts" | head -1)" ;;
    rails) POLL="$(sed -n 's/.*polling_interval: \([0-9.]*\)\.seconds.*/\1/p' "${CAMPFIRE_DIR:-$TRAILS/tmp/campfire-solid}/config/cable.yml" | head -1)" ;;
  esac
  case "$APP_NAME" in
    trails) bash "$START" reset; bash "$START" runner test/performance/create-signed-stream-names.ts >"$OUT/streams.json" ;;
    rails) bash "$START" reset; bash "$START" runner "$HERE/rails/create-signed-stream-names.rb" >"$OUT/streams.json" ;;
  esac
  rm -f "$OUT/record.json" "$OUT/report.md"
  start_server
  CGROUP_DIR=""
  [ "$USE_SYSTEMD" = 1 ] && CGROUP_DIR="/sys/fs/cgroup/system.slice/$WEB.service"
  cable_status=0
  CGROUP_DIR="$CGROUP_DIR" BASE_URL="$BASE_URL" POLL_INTERVAL_S="$POLL" BENCH_APP="$APP_NAME" \
    BENCH_BASELINE="$BASELINE" TRAILS_SHA="$(git -C "$TRAILS" rev-parse HEAD)" \
    taskset -c "$K6_CPUS" node "$HERE/cable.mjs" "$OUT" "$OUT/streams.json" cookies.txt || cable_status=$?
  drain_queue || cable_status=1
  stop_server
  cat "$OUT/report.md"
  exit "$cable_status"
fi

start_server "$(node_hooks plain)"
taskset -c "$K6_CPUS" k6 run -q -e BASE_URL="$BASE_URL" smoke.js 2>&1 | tee "$OUT/smoke.log"
drain_queue
stop_server
rm -f "$OUT"/prof/*

start_server
k6_run -q -e BASE_URL="$BASE_URL" -e VUS="$VUS" -e DURATION="$WARMUP" http.js >"$OUT/k6-warmup.log" 2>&1
drain_queue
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
wall_ms="$(($(date +%s%N) / 1000000 - start_ms))"
peak="$(cgroup_stat "$WEB" memory.peak)"
[ "$PASS" = alloc ] && finish_alloc_pass "$WEB"
drained=true
drain_queue || drained=false
worker_after=""
[ "$drained" = true ] && worker_after="$(cpu_usec "$JOBS")"
stop_server

BENCH_NAME=chat BENCH_BASELINE="$BASELINE" BENCH_APP="$APP_NAME" BENCH_PASS="$PASS" \
  BENCH_WORKER_BEFORE="${worker_before:-}" BENCH_WORKER_AFTER="${worker_after:-}" \
  BENCH_THRESHOLDS_OK="$([ "$k6_status" = 0 ] && echo true || echo false)" \
  node "$HERE/../summarize.mjs" "$OUT" "${before:-}" "${after:-}" "${peak:-}" "$wall_ms" "$VUS" \
  "$(git -C "$TRAILS" rev-parse HEAD)" "" >"$OUT/record.json"
node "$HERE/../report.mjs" "$OUT" >"$OUT/report.md"
cat "$OUT/record.json"
if [ "$drained" != true ]; then
  echo "the record has no worker CPU: the queue did not drain" >&2
  exit 1
fi
if [ "$k6_status" != 0 ]; then
  echo "the measured run crossed the mix's k6 thresholds" >&2
  exit "$k6_status"
fi
