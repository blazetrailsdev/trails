#!/usr/bin/env bash
set -euo pipefail
export PATH="/opt/node/bin:$PATH"
APP_NAME="${APP:-trails}"
HERE="$(cd "$(dirname "$0")" && pwd)"
TRAILS="$(cd "${TRAILS_DIR:-$HERE/../../..}" && pwd)"
CHAT="$TRAILS/examples/chat"
K6_SCRIPTS="$(cd "$HERE/../../../examples/chat/test/performance" && pwd)"
OUT="${OUT:-$(mktemp -d -t chat-bench.XXXXXX)}"
PASS="${PASS:-plain}"
VUS="${VUS:-2}" DURATION="${DURATION:-1m}"
K6_WORK=(-e ITERATIONS="${ITERATIONS:-480}" -e SEED=1)
K6_WARMUP=(-e ITERATIONS="${WARMUP_ITERATIONS:-160}" -e SEED=2)
PORT="${PORT:-3000}"
BASE_URL="http://127.0.0.1:$PORT"
SERVER_CPU="${SERVER_CPU:-0}"
source "$HERE/../harness.sh"
WORKER_CPU="${WORKER_CPU:-$(cpus_except "$(cpu_siblings "$SERVER_CPU")" | cut -d, -f1)}"
K6_CPUS="${K6_CPUS:-$(cpus_except "$(cpu_siblings "$SERVER_CPU")" "$(cpu_siblings "$WORKER_CPU")")}"
REDIS_CPU="${REDIS_CPU:-$(cpus_except "$(cpus_except "$(cpu_siblings "$WORKER_CPU")")" "$WORKER_CPU" | cut -d, -f1)}"
REDIS_CPU="${REDIS_CPU:-$WORKER_CPU}"
[ -n "$K6_CPUS" ] || K6_CPUS="$(cpus_except "$(cpu_siblings "$SERVER_CPU")")"
case "$APP_NAME" in
  trails) START="$CHAT/start.sh" BASELINE="" QUEUE_DB="$CHAT/storage/db/performance_queue.sqlite3" ;;
  rails)
    START="$HERE/rails/start.sh"
    QUEUE_DB="${CAMPFIRE_DIR:-$TRAILS/tmp/campfire}/storage/db/performance_queue.sqlite3"
    BASELINE="Campfire on Redis and Solid Queue (Ruby $(bash "$START" ruby-version), Rails 8.1.4.1)"
    ;;
  *) echo "APP must be trails or rails" >&2; exit 2 ;;
esac
case "$APP_NAME" in
  trails)
    CONFIG="$CHAT/config" EXT=ts
    CABLE_CONFIG="$(node -e 'import(process.argv[1]).then((m) => console.log(JSON.stringify(m.default.performance)))' "$CONFIG/cable.ts")"
    ;;
  rails)
    CONFIG="${CAMPFIRE_DIR:-$TRAILS/tmp/campfire}/config" EXT=rb
    CABLE_CONFIG="$(PATH="/opt/ruby/bin:$PATH" ruby -ryaml -rerb -rjson -e 'puts YAML.load(ERB.new(File.read(ARGV[0])).result, aliases: true)["performance"].to_json' "$CONFIG/cable.yml")"
    ;;
esac
cable_config() { node -p 'const c = JSON.parse(process.argv[1]); process.argv.slice(2).map((k) => c[k]).find((v) => v != null) ?? ""' "$CABLE_CONFIG" "$@"; }
CABLE_BACKEND="$(cable_config adapter)"
CACHE_BACKEND="$(sed -nE 's/.*(cacheStore|cache_store) = \[?"?:([a-z_]+).*/\2/p' "$CONFIG/environments/performance.$EXT" "$CONFIG/environments/production.$EXT" | head -1)"
if [ -z "$CABLE_BACKEND" ] || [ -z "$CACHE_BACKEND" ]; then
  echo "no cable adapter or cache store found in $CONFIG" >&2
  exit 2
fi
export BENCH_CABLE_BACKEND="$CABLE_BACKEND" BENCH_CACHE_BACKEND="$CACHE_BACKEND"
if [ "$PASS" = cable ]; then
  NODE_HOOKS="--import $HERE/cable-hook.mjs"
  [ -z "${CPU_PROF:-}" ] || NODE_HOOKS+=" --cpu-prof --cpu-prof-dir=$OUT/prof --cpu-prof-interval=250"
else
  NODE_HOOKS="$(node_hooks "$PASS")" || exit 2
fi
if [ "$APP_NAME" = rails ] && [ "$PASS" != plain ] && [ "$PASS" != cable ]; then
  echo "the cpu and alloc passes profile Node; run APP=rails with PASS=plain" >&2
  exit 2
fi
export APP_DIR="$CHAT"
mkdir -p "$OUT/prof"
K6_ENV=(-e BASE_URL="$BASE_URL" -e COOKIES="$CHAT/test/performance/cookies.txt")
WEB="${UNIT:-chat-$$}-web"
JOBS="${UNIT:-chat-$$}-jobs"
REDIS="${UNIT:-chat-$$}-redis"
REDIS_PORT="${REDIS_PORT:-$((PORT + 10000))}"
export REDIS_URL="redis://127.0.0.1:$REDIS_PORT"

APP_ENV=(PORT="$PORT" REDIS_URL="$REDIS_URL")
[ -n "${RAILS_MAX_THREADS:-}" ] && APP_ENV+=(RAILS_MAX_THREADS="$RAILS_MAX_THREADS")
[ -n "${CAMPFIRE_DIR:-}" ] && APP_ENV+=(CAMPFIRE_DIR="$CAMPFIRE_DIR")
[ -n "${JEMALLOC:-}" ] && APP_ENV+=(JEMALLOC="$JEMALLOC")

start_redis() {
  local dir conf=""
  rm -rf "$OUT/redis"
  mkdir -p "$OUT/redis"
  dir="$(realpath "$OUT/redis")"
  [ -f "$CONFIG/redis.conf" ] && conf="$(realpath "$CONFIG/redis.conf")"
  unit_start "$REDIS" "$REDIS_CPU" "$OUT/redis.log" \
    'exec redis-server $REDIS_CONF --port "$REDIS_PORT" --bind 127.0.0.1 --daemonize no --appendonly no --save "" --dir "$REDIS_DIR"' \
    REDIS_CONF="$conf" REDIS_PORT="$REDIS_PORT" REDIS_DIR="$dir"
  for _ in $(seq 1 60); do
    [ "$(redis-cli -p "$REDIS_PORT" config get dir 2>/dev/null | tail -1)" = "$dir" ] && return 0
    unit_alive "$REDIS" || break
    sleep 0.5
  done
  echo "Redis did not start on port $REDIS_PORT: see $OUT/redis.log" >&2
  return 1
}

start_server() {
  trap 'trap "" INT TERM HUP; stop_server' EXIT
  start_redis
  bash "$START" reset
  unit_start "$JOBS" "$WORKER_CPU" "$OUT/jobs.log" "$START jobs" "${APP_ENV[@]}"
  unit_start "$WEB" "$SERVER_CPU" "$OUT/server.log" "$START web" "${APP_ENV[@]}" HOST=127.0.0.1 \
    PROF_DIR="$OUT/prof" "NODE_OPTIONS=${1:-$NODE_HOOKS} ${NODE_EXTRA:-}"
  wait_for_url "$BASE_URL/up"
}

stop_server() {
  local status=0
  unit_stop "$WEB" || status=$?
  unit_stop "$JOBS" || status=$?
  unit_stop "$REDIS" || status=$?
  unset "UNIT_LOG[$WEB]" "UNIT_LOG[$JOBS]" "UNIT_LOG[$REDIS]"
  trap - EXIT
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
  POLL="$(cable_config pollingInterval polling_interval | sed -n 's/^\([0-9.]*\)\.seconds$/\1/p')"
  case "$APP_NAME" in
    trails) bash "$START" reset; bash "$START" runner test/performance/create-signed-stream-names.ts >"$OUT/streams.json" ;;
    rails) bash "$START" reset; bash "$START" runner "$HERE/rails/create-signed-stream-names.rb" >"$OUT/streams.json" ;;
  esac
  rm -f "$OUT/record.json" "$OUT/report.md" "$OUT"/prof/*
  start_server
  CGROUP_DIR="" REDIS_CGROUP_DIR=""
  if [ "$USE_SYSTEMD" = 1 ]; then
    CGROUP_DIR="/sys/fs/cgroup/system.slice/$WEB.service"
    REDIS_CGROUP_DIR="/sys/fs/cgroup/system.slice/$REDIS.service"
  fi
  cable_status=0
  CGROUP_DIR="$CGROUP_DIR" REDIS_CGROUP_DIR="$REDIS_CGROUP_DIR" BASE_URL="$BASE_URL" POLL_INTERVAL_S="$POLL" \
    REDIS_PORT="$REDIS_PORT" CHANNEL_PREFIX="$(cable_config channelPrefix channel_prefix)" BENCH_APP="$APP_NAME" \
    BENCH_BASELINE="$BASELINE" TRAILS_SHA="$(git -C "$TRAILS" rev-parse HEAD)" \
    taskset -c "$K6_CPUS" node "$HERE/cable.mjs" "$OUT" "$OUT/streams.json" cookies.txt || cable_status=$?
  drain_queue || cable_status=1
  stop_server
  cat "$OUT/report.md"
  exit "$cable_status"
fi

start_server "$(node_hooks plain)"
taskset -c "$K6_CPUS" k6 run -q "${K6_ENV[@]}" "$K6_SCRIPTS/smoke.js" 2>&1 | tee "$OUT/smoke.log"
drain_queue
stop_server
rm -f "$OUT"/prof/*

start_server
k6_run -q "${K6_ENV[@]}" -e VUS="$VUS" "${K6_WARMUP[@]}" "$K6_SCRIPTS/http.js" >"$OUT/k6-warmup.log" 2>&1
drain_queue
before="$(cpu_usec "$WEB")"
worker_before="$(cpu_usec "$JOBS")"
redis_before="$(cpu_usec "$REDIS")"
start_ms="$(($(date +%s%N) / 1000000))"
[ "$APP_NAME" = trails ] && unit_signal "$WEB" SIGUSR2
sample_rollup "$WEB" &
sampler=$!
k6_status=0
taskset -c "$K6_CPUS" k6 run -q "${K6_ENV[@]}" -e VUS="$VUS" "${K6_WORK[@]}" \
  --summary-export "$OUT/k6-summary.json" "$K6_SCRIPTS/http.js" >"$OUT/k6.log" 2>&1 || k6_status=$?
[ "$k6_status" = 0 ] || [ "$k6_status" = 99 ] || exit "$k6_status"
wait "$sampler" || true
after="$(cpu_usec "$WEB")"
wall_ms="$(($(date +%s%N) / 1000000 - start_ms))"
peak="$(cgroup_stat "$WEB" memory.peak)"
[ "$PASS" = alloc ] && finish_alloc_pass "$WEB"
drained=true
drain_queue || drained=false
worker_after="" redis_after=""
[ "$drained" = true ] && worker_after="$(cpu_usec "$JOBS")" redis_after="$(cpu_usec "$REDIS")"
redis_peak="$(cgroup_stat "$REDIS" memory.peak)"
stop_server

BENCH_NAME=chat BENCH_BASELINE="$BASELINE" BENCH_APP="$APP_NAME" BENCH_PASS="$PASS" \
  BENCH_WORKER_BEFORE="${worker_before:-}" BENCH_WORKER_AFTER="${worker_after:-}" \
  BENCH_REDIS_BEFORE="${redis_before:-}" BENCH_REDIS_AFTER="${redis_after:-}" BENCH_REDIS_PEAK="${redis_peak:-}" \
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
