# Sourced by scripts/bench/{conduit,chat}/run.sh: pins processes to CPUs in
# systemd units (or with taskset when sudo is missing), signals and stops them,
# reads their cgroup counters, and runs k6 on the CPUs left over.
#
# The caller sets OUT and DURATION. Each unit is started with
# `unit_start NAME CPUS LOG COMMAND [VAR=value ...]`.
BENCH_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
USE_SYSTEMD=0
if command -v systemd-run >/dev/null && sudo -n true 2>/dev/null; then USE_SYSTEMD=1; fi
declare -A UNIT_PID=()
declare -A UNIT_LOG=()

cpu_siblings() {
  cat "/sys/devices/system/cpu/cpu$1/topology/thread_siblings_list" 2>/dev/null || echo "$1"
}

cpus_except() {
  node -e '
    const ranges = (l) => l.split(",").flatMap((r) => { const [a, b = a] = r.split("-").map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
    const [all, ...taken] = process.argv.slice(1).map(ranges);
    console.log(all.filter((c) => !taken.flat().includes(c)).join(","));' \
    "$(cat /sys/devices/system/cpu/online)" "$@"
}

unit_start() {
  local unit="$1" cpus="$2" log="$3" cmd="$4"
  shift 4
  UNIT_LOG[$unit]="$log"
  if [ "$USE_SYSTEMD" = 1 ]; then
    local env=() e
    for e in "$@"; do env+=(-E "$e"); done
    sudo systemd-run --unit "$unit" --uid "$(id -u)" -p AllowedCPUs="$cpus" -p MemoryMax="${MEMORY_MAX:-2G}" \
      -p LimitNOFILE=65536 -E HOME="$HOME" -E PATH="$PATH" \
      ${MALLOC_ARENA_MAX:+-E MALLOC_ARENA_MAX="$MALLOC_ARENA_MAX"} "${env[@]}" bash -c "$cmd"
  else
    (ulimit -n 65536 2>/dev/null || true
      exec env "$@" taskset -c "$cpus" bash -c "$cmd") >"$log" 2>&1 &
    UNIT_PID[$unit]=$!
  fi
}

wait_for_url() {
  for _ in $(seq 1 "${2:-120}"); do
    curl -fs -o /dev/null ${3:+-b "$3"} "$1" && return 0
    sleep 0.5
  done
  echo "server did not come up at $1" >&2
  return 1
}

any_alive() {
  local p
  for p in "$@"; do kill -0 "$p" 2>/dev/null && return 0; done
  return 1
}

unit_signal() {
  if [ "$USE_SYSTEMD" = 1 ]; then
    sudo systemctl kill -s "$2" "$1"
  else
    pkill "-${2#SIG}" -P "${UNIT_PID[$1]}" 2>/dev/null || true
    kill -s "${2#SIG}" "${UNIT_PID[$1]}" 2>/dev/null || true
  fi
}

unit_stop() {
  local unit="$1" i
  if [ "$USE_SYSTEMD" = 1 ]; then
    sudo systemctl kill -s SIGINT "$unit" || true
    for i in $(seq 1 600); do systemctl is-active --quiet "$unit" || break; sleep 0.5; done
    if systemctl is-active --quiet "$unit"; then
      echo "$unit did not exit within 300 s of SIGINT" >&2
      return 1
    fi
    sudo journalctl -u "$unit" --no-pager >"${UNIT_LOG[$unit]}" 2>&1 || true
    sudo systemctl reset-failed "$unit" 2>/dev/null || true
  else
    local pid="${UNIT_PID[$unit]}" pids
    pids="$pid $( (pgrep -P "$pid" || true) | tr '\n' ' ')"
    unit_signal "$unit" SIGINT
    for i in $(seq 1 600); do
      any_alive $pids || break
      sleep 0.5
    done
    if any_alive $pids; then
      echo "$unit did not exit within 300 s of SIGINT" >&2
      return 1
    fi
    wait "$pid" 2>/dev/null || true
  fi
}

cgroup_stat() {
  local dir="/sys/fs/cgroup/system.slice/$1.service"
  [ "$USE_SYSTEMD" = 1 ] && [ -r "$dir/$2" ] && cat "$dir/$2" || echo ""
}

cpu_usec() {
  cgroup_stat "$1" cpu.stat | awk '$1=="usage_usec"{print $2}'
}

k6_run() {
  local status=0
  taskset -c "$K6_CPUS" k6 run "$@" || status=$?
  [ "$status" = 0 ] || [ "$status" = 99 ] || return "$status"
}

sample_rollup() {
  local secs
  secs="$(node -e 'const d = process.argv[1], u = { h: 3600, m: 60, s: 1 }; const t = /^\d+$/.test(d) ? +d : [...d.matchAll(/(\d+)([hms])/g)].reduce((a, [, n, k]) => a + n * u[k], 0); console.log(t / 2)' "$DURATION")"
  sleep "$secs"
  [ "$USE_SYSTEMD" = 1 ] || return 0
  local p
  for p in $(cgroup_stat "$1" cgroup.procs); do echo "$(awk '/^VmRSS/{print $2}' "/proc/$p/status" 2>/dev/null || echo 0) $p"; done |
    sort -n | tail -1 | awk '{print $2}' | xargs -I{} cat /proc/{}/smaps_rollup >"$OUT/smaps_rollup" 2>/dev/null || true
}

finish_alloc_pass() {
  if ! ls "$OUT"/prof/*.sampling >/dev/null 2>&1; then
    echo "no process started allocation sampling" >&2
    return 1
  fi
  unit_signal "$1" SIGWINCH
  for _ in $(seq 1 240); do
    ls "$OUT"/prof/*.sampling >/dev/null 2>&1 || break
    sleep 0.5
  done
  if ls "$OUT"/prof/*.sampling >/dev/null 2>&1; then
    echo "allocation profiles not written within 120 s" >&2
    return 1
  fi
}

node_hooks() {
  case "$1" in
    plain) echo "--import $BENCH_DIR/prof-hooks.mjs" ;;
    cpu) echo "--import $BENCH_DIR/prof-hooks.mjs --cpu-prof --cpu-prof-dir=$OUT/prof --cpu-prof-interval=250" ;;
    alloc) echo "--import $BENCH_DIR/alloc-hook.mjs" ;;
    *) echo "PASS must be plain, cpu or alloc" >&2; return 2 ;;
  esac
}
