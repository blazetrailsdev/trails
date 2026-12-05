#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OLD_DIR="${OLD_DIR:?set OLD_DIR to the old trails checkout}"
NEW_DIR="${NEW_DIR:?set NEW_DIR to the new trails checkout}"
OUT="${OUT:-$(mktemp -d -t conduit-paired.XXXXXX)}"
ROUNDS="${ROUNDS:-3}"
SERVER_CORES=(${SERVER_CORES:-0 1})
K6_CORES_A="${K6_CORES_A:-2 3 4}"
K6_CORES_B="${K6_CORES_B:-5 6 7}"
mkdir -p "$OUT"

with_siblings() {
  local c out=()
  for c in $1; do out+=("$(cat "/sys/devices/system/cpu/cpu$c/topology/thread_siblings_list")"); done
  (IFS=,; echo "${out[*]}")
}

app_of() { [ -f "$1/examples/conduit/build.sh" ] && echo "$1/examples/conduit" || echo "$1/examples/twelve-dollar-server"; }

one() {
  local tree="$1" name="$2" cpu="$3" k6="$4" port="$5" side="${2##*-}"
  BENCH_SIDE="$side" BENCH_RELEASE="$([ "$side" = new ] && echo "${BENCH_RELEASE:-}")" APP_DIR="$(app_of "$tree")" SERVER_CPU="$cpu" K6_CPUS="$(with_siblings "$k6")" PORT="$port" \
    UNIT="sut-$name" OUT="$OUT/$name" bash "$HERE/run.sh" >"$OUT/$name.log" 2>&1
}

for r in $(seq 1 "$ROUNDS"); do
  if [ $((r % 2)) = 1 ]; then a=old b=new; else a=new b=old; fi
  dir_a="$([ $a = old ] && echo "$OLD_DIR" || echo "$NEW_DIR")"
  dir_b="$([ $b = old ] && echo "$OLD_DIR" || echo "$NEW_DIR")"
  status=0
  one "$dir_a" "r$r-$a" "${SERVER_CORES[0]}" "$K6_CORES_A" 3001 & pa=$!
  one "$dir_b" "r$r-$b" "${SERVER_CORES[1]}" "$K6_CORES_B" 3002 & pb=$!
  for p in "$pa" "$pb"; do
    s=0
    wait "$p" || s=$?
    if [ "$s" != 0 ] && [ "$s" != 99 ] && [ "$status" = 0 ]; then status=$s; fi
  done
  if [ "$status" != 0 ]; then
    echo "round $r failed; see $OUT/r$r-*.log" >&2
    exit "$status"
  fi
done

ROUNDS="$ROUNDS" node "$HERE/paired.mjs" "$OUT" | tee "$OUT/paired.json"
