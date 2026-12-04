#!/usr/bin/env bash
# The release check's CPU and latency half (RFC 0271): starts the stopped bench instance, runs
# paired.sh there for OLD_REF against NEW_REF, copies the results back, and stops the instance on
# every exit path, failure included.
#
#   RIG_NAME=<instance Name tag> RIG_KEY=~/.ssh/<key> OLD_REF=v0.1.0-alpha0.7 NEW_REF=main \
#     OUT=/tmp/rig bash scripts/bench/conduit/rig.sh
#
# The instance is found by its Name tag at run time; no account, instance or address is kept here.
# It must already hold the challenge checkout (with seed/make-seed.sh run), k6, node and two trails
# clones, ~/trails-old and ~/trails-new.
set -euo pipefail
RIG_NAME="${RIG_NAME:?set RIG_NAME to the bench instance Name tag}"
RIG_KEY="${RIG_KEY:?set RIG_KEY to the ssh key for the bench instance}"
OLD_REF="${OLD_REF:?set OLD_REF}"
NEW_REF="${NEW_REF:?set NEW_REF}"
OUT="${OUT:-$(mktemp -d -t conduit-rig.XXXXXX)}"
REPO="${REPO:-https://github.com/blazetrailsdev/trails}"
mkdir -p "$OUT"

id="$(aws ec2 describe-instances --filters "Name=tag:Name,Values=$RIG_NAME" \
  "Name=instance-state-name,Values=stopped,running" \
  --query 'Reservations[0].Instances[0].InstanceId' --output text)"
[ "$id" != None ] || { echo "no instance tagged $RIG_NAME" >&2; exit 1; }
started="$(date +%s)"
stop() {
  aws ec2 stop-instances --instance-ids "$id" >/dev/null
  echo "rig ran $(( ($(date +%s) - started) / 60 )) min" >&2
}
trap stop EXIT
aws ec2 start-instances --instance-ids "$id" >/dev/null
aws ec2 wait instance-status-ok --instance-ids "$id"
host="$(aws ec2 describe-instances --instance-ids "$id" \
  --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)"
ssh_rig() {
  ssh -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -i "$RIG_KEY" "ubuntu@$host" "$@"
}

status=0
ssh_rig bash -s -- "$REPO" "$OLD_REF" "$NEW_REF" "${ROUNDS:-3}" "${VUS:-4000}" "${DURATION:-3m}" \
  "${BENCH_RELEASE:-}" <<'REMOTE' || status=$?
set -euo pipefail
export PATH="/opt/node/bin:$PATH"
repo=$1
for side in old new; do
  ref=$([ $side = old ] && echo "$2" || echo "$3")
  git -C ~/trails-$side fetch -q "$repo" "$ref"
  git -C ~/trails-$side checkout -q -f FETCH_HEAD
  app=~/trails-$side/examples/conduit
  [ -d "$app" ] || app=~/trails-$side/examples/twelve-dollar-server
  bash "$app/build.sh" >/tmp/build-$side.log 2>&1
done
rm -rf ~/results/release
CHALLENGE_DIR=~/tdsc OLD_DIR=~/trails-old NEW_DIR=~/trails-new OUT=~/results/release \
  ROUNDS=$4 VUS=$5 DURATION=$6 BENCH_RELEASE=$7 bash ~/trails-new/scripts/bench/conduit/paired.sh
REMOTE
scp -q -r -o StrictHostKeyChecking=accept-new -i "$RIG_KEY" "ubuntu@$host:results/release/." "$OUT/"
exit "$status"
