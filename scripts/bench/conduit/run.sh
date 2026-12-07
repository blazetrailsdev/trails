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
SIBLINGS="$(cat "/sys/devices/system/cpu/cpu$SERVER_CPU/topology/thread_siblings_list" 2>/dev/null || echo "$SERVER_CPU")"
K6_CPUS="${K6_CPUS:-$(node -e '
  const [all, sib] = process.argv.slice(1).map((l) => l.split(",").flatMap((r) => { const [a, b = a] = r.split("-").map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); }));
  console.log(all.filter((c) => !sib.includes(c)).join(","));' "$(cat /sys/devices/system/cpu/online)" "$SIBLINGS")}"
case "$APP_NAME" in
  trails) START="$APP/start.sh" ;;
  rails) START="$CHALLENGE_DIR/submissions/ruby-rails-gambitboy/start.sh" ;;
  *) echo "APP must be trails or rails" >&2; exit 2 ;;
esac
case "$PASS" in
  plain) NODE_HOOKS="--import $HERE/prof-hooks.mjs" ;;
  cpu) NODE_HOOKS="--import $HERE/prof-hooks.mjs --cpu-prof --cpu-prof-dir=$OUT/prof --cpu-prof-interval=250" ;;
  alloc) NODE_HOOKS="--import $HERE/alloc-hook.mjs" ;;
  *) echo "PASS must be plain, cpu or alloc" >&2; exit 2 ;;
esac
if [ "$APP_NAME" = rails ] && [ "$PASS" != plain ]; then
  echo "the cpu and alloc passes profile Node; run APP=rails with PASS=plain" >&2
  exit 2
fi
mkdir -p "$OUT/run" "$OUT/prof"
UNIT="${UNIT:-sut-$$}"
USE_SYSTEMD=0
if command -v systemd-run >/dev/null && sudo -n true 2>/dev/null; then USE_SYSTEMD=1; fi

start_server() {
  trap stop_server EXIT
  rm -f "$OUT/run/feed.db"*
  cp "$CHALLENGE_DIR/seed/feed.db" "$OUT/run/feed.db"
  local no="${1:-$NODE_HOOKS} ${NODE_EXTRA:-}"
  if [ "$USE_SYSTEMD" = 1 ]; then
    sudo systemd-run --unit "$UNIT" --uid "$(id -u)" -p AllowedCPUs="$SERVER_CPU" -p MemoryMax=2G \
      -p LimitNOFILE=65536 -E HOME="$HOME" \
      -E JWT_SECRET=twelve-dollar-challenge -E HOST=127.0.0.1 -E PORT="$PORT" \
      -E SQLITE_PATH="$OUT/run/feed.db" -E PROF_DIR="$OUT/prof" -E "NODE_OPTIONS=$no" -E "NODE_ARGS=${NODE_ARGS:-}" \
      -E PATH="$PATH" ${MALLOC_ARENA_MAX:+-E MALLOC_ARENA_MAX="$MALLOC_ARENA_MAX"} bash -c "$START"
  else
    (ulimit -n 65536 2>/dev/null || true
      JWT_SECRET=twelve-dollar-challenge HOST=127.0.0.1 PORT="$PORT" \
        SQLITE_PATH="$OUT/run/feed.db" PROF_DIR="$OUT/prof" NODE_OPTIONS="$no" NODE_ARGS="${NODE_ARGS:-}" \
        exec taskset -c "$SERVER_CPU" bash "$START") >"$OUT/server.log" 2>&1 &
    SERVER_PID=$!
  fi
  for _ in $(seq 1 120); do
    curl -fs -o /dev/null "$BASE_URL/posts/1" && return 0
    sleep 0.5
  done
  echo "server did not come up" >&2
  return 1
}

stop_server() {
  trap - EXIT
  if [ "$USE_SYSTEMD" = 1 ]; then
    sudo systemctl kill -s SIGINT "$UNIT" || true
    local i
    for i in $(seq 1 600); do systemctl is-active --quiet "$UNIT" || break; sleep 0.5; done
    if systemctl is-active --quiet "$UNIT"; then
      echo "server did not exit within 300 s of SIGINT" >&2
      return 1
    fi
    sudo journalctl -u "$UNIT" --no-pager >"$OUT/server.log" 2>&1 || true
    sudo systemctl reset-failed "$UNIT" 2>/dev/null || true
  else
    local pids i
    pids="$SERVER_PID $( (pgrep -P "$SERVER_PID" || true) | tr '\n' ' ')"
    signal_server SIGINT
    for i in $(seq 1 600); do
      any_alive $pids || break
      sleep 0.5
    done
    if any_alive $pids; then
      echo "server did not exit within 300 s of SIGINT" >&2
      return 1
    fi
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}

k6_run() {
  local status=0
  taskset -c "$K6_CPUS" k6 run "$@" || status=$?
  [ "$status" = 0 ] || [ "$status" = 99 ] || return "$status"
}

any_alive() {
  local p
  for p in "$@"; do kill -0 "$p" 2>/dev/null && return 0; done
  return 1
}

signal_server() {
  if [ "$USE_SYSTEMD" = 1 ]; then
    sudo systemctl kill -s "$1" "$UNIT"
  else
    pkill "-${1#SIG}" -P "$SERVER_PID" 2>/dev/null || true
    kill -s "${1#SIG}" "$SERVER_PID" 2>/dev/null || true
  fi
}

cgroup_stat() {
  local dir="/sys/fs/cgroup/system.slice/$UNIT.service"
  [ "$USE_SYSTEMD" = 1 ] && [ -r "$dir/$1" ] && cat "$dir/$1" || echo ""
}

sample_rollup() {
  local secs
  secs="$(node -e 'const d = process.argv[1], u = { h: 3600, m: 60, s: 1 }; const t = /^\d+$/.test(d) ? +d : [...d.matchAll(/(\d+)([hms])/g)].reduce((a, [, n, k]) => a + n * u[k], 0); console.log(t / 2)' "$DURATION")"
  sleep "$secs"
  [ "$USE_SYSTEMD" = 1 ] || return 0
  local p
  for p in $(cgroup_stat cgroup.procs); do echo "$(awk '/^VmRSS/{print $2}' "/proc/$p/status" 2>/dev/null || echo 0) $p"; done |
    sort -n | tail -1 | awk '{print $2}' | xargs -I{} cat /proc/{}/smaps_rollup >"$OUT/smaps_rollup" 2>/dev/null || true
}

# The challenge's checks first, on a fresh seed copy: a failure ends the run.
start_server "--import $HERE/prof-hooks.mjs"
bash "$CHALLENGE_DIR/test/test.sh" "$BASE_URL" | tee "$OUT/test.log"
stop_server
rm -f "$OUT"/prof/*

start_server
cd "$CHALLENGE_DIR/bench"
k6_run -q -e BASE_URL="$BASE_URL" -e VUS="$VUS" \
  -e DURATION="$WARMUP" -e RAMP_UP="$RAMP_UP" load.js >"$OUT/k6-warmup.log" 2>&1
before="$(cgroup_stat cpu.stat | awk '$1=="usage_usec"{print $2}')"
start_ms="$(($(date +%s%N) / 1000000))"
[ "$PASS" = alloc ] && signal_server SIGUSR2
sample_rollup &
sampler=$!
k6_status=0
taskset -c "$K6_CPUS" k6 run -q -e BASE_URL="$BASE_URL" -e VUS="$VUS" \
  -e DURATION="$DURATION" -e RAMP_UP="$RAMP_UP" \
  --summary-export "$OUT/k6-summary.json" load.js >"$OUT/k6.log" 2>&1 || k6_status=$?
[ "$k6_status" = 0 ] || [ "$k6_status" = 99 ] || exit "$k6_status"
wait "$sampler" || true
after="$(cgroup_stat cpu.stat | awk '$1=="usage_usec"{print $2}')"
wall_ms="$(($(date +%s%N) / 1000000 - start_ms))"
peak="$(cgroup_stat memory.peak)"
if [ "$PASS" = alloc ]; then
  if ! ls "$OUT"/prof/*.sampling >/dev/null 2>&1; then
    echo "no process started allocation sampling" >&2
    exit 1
  fi
  signal_server SIGWINCH
  for _ in $(seq 1 240); do
    ls "$OUT"/prof/*.sampling >/dev/null 2>&1 || break
    sleep 0.5
  done
  if ls "$OUT"/prof/*.sampling >/dev/null 2>&1; then
    echo "allocation profiles not written within 120 s" >&2
    exit 1
  fi
fi
stop_server
trap - EXIT

BENCH_APP="$APP_NAME" BENCH_PASS="$PASS" BENCH_THRESHOLDS_OK="$([ "$k6_status" = 0 ] && echo true || echo false)" node "$HERE/summarize.mjs" "$OUT" \
  "${before:-}" "${after:-}" "${peak:-}" "$wall_ms" "$VUS" \
  "$(git -C "$APP" rev-parse HEAD)" "$(git -C "$CHALLENGE_DIR" rev-parse HEAD)" \
  >"$OUT/record.json"
node "$HERE/report.mjs" "$OUT" >"$OUT/report.md"
cat "$OUT/record.json"
if [ "$k6_status" != 0 ]; then
  echo "the measured run crossed the challenge's k6 thresholds" >&2
  exit "$k6_status"
fi
