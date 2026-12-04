#!/usr/bin/env bash
# Paired old-vs-new bench (RFC 0271): both builds run at the same time on one host, each server on
# its own physical core and each k6 on its own cores, hyperthread siblings included, so a boot's
# speed cancels out of the difference. The server cores swap every round.
#
#   OLD_DIR=~/trails-old NEW_DIR=~/trails-new CHALLENGE_DIR=~/tdsc OUT=/tmp/paired \
#     ROUNDS=3 VUS=4000 DURATION=3m bash scripts/bench/conduit/paired.sh
#
# OLD_DIR and NEW_DIR are trails checkouts with examples/conduit built. NEW_DIR's harness runs both.
# Writes $OUT/r<n>-{old,new}/record.json and $OUT/paired.json; exits 1 when a threshold is crossed.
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

# Releases before the rename hold the app at examples/twelve-dollar-server.
app_of() { [ -d "$1/examples/conduit" ] && echo "$1/examples/conduit" || echo "$1/examples/twelve-dollar-server"; }

one() {
  local tree="$1" name="$2" cpu="$3" k6="$4" port="$5"
  APP_DIR="$(app_of "$tree")" SERVER_CPU="$cpu" K6_CPUS="$(with_siblings "$k6")" PORT="$port" \
    UNIT="sut-$name" OUT="$OUT/$name" bash "$HERE/run.sh" >"$OUT/$name.log" 2>&1
}

for r in $(seq 1 "$ROUNDS"); do
  if [ $((r % 2)) = 1 ]; then a=old b=new; else a=new b=old; fi
  dir_a="$([ $a = old ] && echo "$OLD_DIR" || echo "$NEW_DIR")"
  dir_b="$([ $b = old ] && echo "$OLD_DIR" || echo "$NEW_DIR")"
  status=0
  one "$dir_a" "r$r-$a" "${SERVER_CORES[0]}" "$K6_CORES_A" 3001 & pa=$!
  one "$dir_b" "r$r-$b" "${SERVER_CORES[1]}" "$K6_CORES_B" 3002 & pb=$!
  wait "$pa" || status=$?
  wait "$pb" || status=$?
  # 99: the run crossed the challenge's k6 thresholds; the record is still written.
  if [ "$status" != 0 ] && [ "$status" != 99 ]; then
    echo "round $r failed; see $OUT/r$r-*.log" >&2
    exit "$status"
  fi
done

node "$HERE/paired.mjs" "$OUT" | tee "$OUT/paired.json"
