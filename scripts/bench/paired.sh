#!/usr/bin/env bash
# Runs two builds at once, old and new, swapping their cores each round, then
# reports (new - old) / old per metric. BENCH is conduit or chat; OLD_APP and
# NEW_APP are trails or rails.
#
#   BENCH=chat OLD_DIR=~/trails-old NEW_DIR=~/trails-new ROUNDS=3 bash scripts/bench/paired.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BENCH="${BENCH:-conduit}"
OLD_DIR="${OLD_DIR:?set OLD_DIR to the old trails checkout}"
NEW_DIR="${NEW_DIR:?set NEW_DIR to the new trails checkout}"
OLD_APP="${OLD_APP:-trails}"
NEW_APP="${NEW_APP:-trails}"
OUT="${OUT:-$(mktemp -d -t "$BENCH-paired.XXXXXX")}"
ROUNDS="${ROUNDS:-3}"
case "$BENCH" in
  conduit) WEB_CORES=(${WEB_CORES:-0 1}) WORKER_CORES=() K6_CORES=("${K6_CORES_A:-2 3 4}" "${K6_CORES_B:-5 6 7}") ;;
  chat) WEB_CORES=(${WEB_CORES:-0 4}) WORKER_CORES=(${WORKER_CORES:-1 5}) K6_CORES=("${K6_CORES_A:-2 3}" "${K6_CORES_B:-6 7}") ;;
  *) echo "BENCH must be conduit or chat" >&2; exit 2 ;;
esac
mkdir -p "$OUT"

with_siblings() {
  local c out=()
  for c in $1; do out+=("$(cat "/sys/devices/system/cpu/cpu$c/topology/thread_siblings_list")"); done
  (IFS=,; echo "${out[*]}")
}

cpu_list() { tr ',' '\n' <<<"$1" | while IFS=- read -r a b; do seq "$a" "${b:-$a}"; done | sort -n; }

for i in 0 1; do
  mine="$(cpu_list "$(with_siblings "${K6_CORES[$i]} ${WORKER_CORES[$i]:-}")")"
  theirs="$(cpu_list "$(with_siblings "${WEB_CORES[$((1 - i))]}")")"
  if [ -n "$(comm -12 <(echo "$mine") <(echo "$theirs"))" ]; then
    echo "side $i's k6 or worker cores overlap the other side's web core" >&2
    exit 2
  fi
done

app_of() { [ -f "$1/examples/conduit/build.sh" ] && echo "$1/examples/conduit" || echo "$1/examples/twelve-dollar-server"; }

one() {
  local tree="$1" name="$2" i="$3" port="$4" side="${2##*-}" app
  app="$([ "$side" = new ] && echo "$NEW_APP" || echo "$OLD_APP")"
  local env=(BENCH_SIDE="$side" BENCH_RELEASE="$([ "$side" = new ] && echo "${BENCH_RELEASE:-}")"
    APP="$app" SERVER_CPU="${WEB_CORES[$i]}" K6_CPUS="$(with_siblings "${K6_CORES[$i]}")" PORT="$port"
    UNIT="sut-$name" OUT="$OUT/$name")
  case "$BENCH" in
    conduit) env APP_DIR="$(app_of "$tree")" "${env[@]}" bash "$HERE/conduit/run.sh" ;;
    chat) env WORKER_CPU="${WORKER_CORES[$i]}" "${env[@]}" bash "$tree/scripts/bench/chat/run.sh" ;;
  esac >"$OUT/$name.log" 2>&1
}

for r in $(seq 1 "$ROUNDS"); do
  if [ $((r % 2)) = 1 ]; then a=old b=new; else a=new b=old; fi
  dir_a="$([ $a = old ] && echo "$OLD_DIR" || echo "$NEW_DIR")"
  dir_b="$([ $b = old ] && echo "$OLD_DIR" || echo "$NEW_DIR")"
  status=0
  one "$dir_a" "r$r-$a" 0 3001 & pa=$!
  one "$dir_b" "r$r-$b" 1 3002 & pb=$!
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
