#!/usr/bin/env bash
# The slim harness's plain pass (RFC 0241, "Slim profile harness"), scaled to
# a CI runner. Writes $OUT/record.json plus the raw k6 summary and GC logs.
#
#   CHALLENGE_DIR=~/tdsc OUT=/tmp/perf bash scripts/bench/conduit/run.sh
#
# Needs: a built trails checkout, the challenge repo with seed/make-seed.sh
# run, k6, jq, curl, and sudo + systemd-run (falls back to taskset).
set -euo pipefail
APP_NAME="${APP:-trails}"
HERE="$(cd "$(dirname "$0")" && pwd)"
TRAILS="$(cd "$HERE/../../.." && pwd)"
APP="$(cd "${APP_DIR:-$TRAILS/examples/conduit}" && pwd)"
export APP_DIR="$APP"
CHALLENGE_DIR="${CHALLENGE_DIR:?set CHALLENGE_DIR to the challenge checkout}"
OUT="${OUT:-$(mktemp -d -t conduit-bench.XXXXXX)}"
VUS="${VUS:-200}"
WARMUP="${WARMUP:-30s}"
DURATION="${DURATION:-2m}"
RAMP_UP="${RAMP_UP:-10s}"
PORT="${PORT:-3000}"
PASS="${PASS:-plain}"
BASE_URL="http://127.0.0.1:$PORT"
SERVER_CPU="${SERVER_CPU:-0}"
source "$HERE/../harness.sh"
K6_CPUS="${K6_CPUS:-$(cpus_except "$(cpu_siblings "$SERVER_CPU")")}"
case "$APP_NAME" in
  trails) START="$APP/start.sh" ;;
  rails) START="$CHALLENGE_DIR/submissions/ruby-rails-gambitboy/start.sh" ;;
  *) echo "APP must be trails or rails" >&2; exit 2 ;;
esac
NODE_HOOKS="$(node_hooks "$PASS")" || exit 2
if [ "$APP_NAME" = rails ] && [ "$PASS" != plain ]; then
  echo "the cpu and alloc passes profile Node; run APP=rails with PASS=plain" >&2
  exit 2
fi
mkdir -p "$OUT/run" "$OUT/prof"
UNIT="${UNIT:-sut-$$}"

start_server() {
  trap stop_server EXIT
  rm -f "$OUT/run/feed.db"*
  cp "$CHALLENGE_DIR/seed/feed.db" "$OUT/run/feed.db"
  unit_start "$UNIT" "$SERVER_CPU" "$OUT/server.log" "$START" \
    JWT_SECRET=twelve-dollar-challenge HOST=127.0.0.1 PORT="$PORT" SQLITE_PATH="$OUT/run/feed.db" \
    PROF_DIR="$OUT/prof" "NODE_OPTIONS=${1:-$NODE_HOOKS} ${NODE_EXTRA:-}"
  wait_for_url "$BASE_URL/posts/1"
}

stop_server() {
  trap - EXIT
  unit_stop "$UNIT"
}

# The challenge's checks first, on a fresh seed copy: a failure ends the run.
start_server "$(node_hooks plain)"
bash "$CHALLENGE_DIR/test/test.sh" "$BASE_URL" | tee "$OUT/test.log"
stop_server
rm -f "$OUT"/prof/*

start_server
cd "$CHALLENGE_DIR/bench"
k6_run -q -e BASE_URL="$BASE_URL" -e VUS="$VUS" \
  -e DURATION="$WARMUP" -e RAMP_UP="$RAMP_UP" load.js >"$OUT/k6-warmup.log" 2>&1
before="$(cpu_usec "$UNIT")"
start_ms="$(($(date +%s%N) / 1000000))"
[ "$APP_NAME" = trails ] && unit_signal "$UNIT" SIGUSR2
sample_rollup "$UNIT" &
sampler=$!
k6_status=0
taskset -c "$K6_CPUS" k6 run -q -e BASE_URL="$BASE_URL" -e VUS="$VUS" \
  -e DURATION="$DURATION" -e RAMP_UP="$RAMP_UP" \
  --summary-export "$OUT/k6-summary.json" load.js >"$OUT/k6.log" 2>&1 || k6_status=$?
[ "$k6_status" = 0 ] || [ "$k6_status" = 99 ] || exit "$k6_status"
wait "$sampler" || true
after="$(cpu_usec "$UNIT")"
wall_ms="$(($(date +%s%N) / 1000000 - start_ms))"
peak="$(cgroup_stat "$UNIT" memory.peak)"
[ "$PASS" = alloc ] && finish_alloc_pass "$UNIT"
stop_server
trap - EXIT

BENCH_APP="$APP_NAME" BENCH_PASS="$PASS" BENCH_THRESHOLDS_OK="$([ "$k6_status" = 0 ] && echo true || echo false)" node "$HERE/../summarize.mjs" "$OUT" \
  "${before:-}" "${after:-}" "${peak:-}" "$wall_ms" "$VUS" \
  "$(git -C "$APP" rev-parse HEAD)" "$(git -C "$CHALLENGE_DIR" rev-parse HEAD)" \
  >"$OUT/record.json"
node "$HERE/../report.mjs" "$OUT" >"$OUT/report.md"
cat "$OUT/record.json"
if [ "$k6_status" != 0 ]; then
  echo "the measured run crossed the challenge's k6 thresholds" >&2
  exit "$k6_status"
fi
