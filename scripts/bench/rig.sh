#!/usr/bin/env bash
set -euo pipefail
BENCH="${BENCH:-conduit}"
OLD_REF="${OLD_REF:?set OLD_REF}"
NEW_REF="${NEW_REF:?set NEW_REF}"
RUN_TAG="${RUN_TAG:-${GITHUB_RUN_ID:-local-$(date +%s)-$$}}"
INSTANCE_TYPE="${INSTANCE_TYPE:-c7i.4xlarge}"
MARKET="${MARKET:-spot}"
OUT="${OUT:-$(mktemp -d -t "$BENCH-rig.XXXXXX")}"
PASSES="${PASSES:-plain}"
PAIRS="${PAIRS:-trails:trails}"
REPO="${REPO:-https://github.com/blazetrailsdev/trails}"
here="$(cd "$(dirname "$0")" && pwd)"
name="trails-bench-$RUN_TAG"
mkdir -p "$OUT"
tags() { echo "ResourceType=$1,Tags=[{Key=Name,Value=$name},{Key=trails-bench-run,Value=$RUN_TAG}]"; }

work="$(mktemp -d -t bench-rig-key.XXXXXX)"
key="$work/key"
ssh-keygen -q -t ed25519 -N '' -C "$name" -f "$key"
started="$(date +%s)"
teardown() {
  bash "$here/rig-teardown.sh" "$RUN_TAG" || true
  rm -rf "$work"
  echo "rig ran $(( ($(date +%s) - started) / 60 )) min" >&2
}
trap teardown EXIT

aws ec2 import-key-pair --key-name "$name" --public-key-material "fileb://$key.pub" \
  --tag-specifications "$(tags key-pair)" >/dev/null
cidr="$(curl -fsS https://checkip.amazonaws.com | tr -d '[:space:]')/32"
sg="$(aws ec2 create-security-group --group-name "$name" --description "trails bench run $RUN_TAG" \
  --tag-specifications "$(tags security-group)" --query GroupId --output text)"
aws ec2 authorize-security-group-ingress --group-id "$sg" --protocol tcp --port 22 --cidr "$cidr" >/dev/null
ami="$(aws ec2 describe-images --owners 099720109477 \
  --filters 'Name=name,Values=ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*' 'Name=state,Values=available' \
  --query 'sort_by(Images,&CreationDate)[-1].ImageId' --output text)"
[ "$ami" != None ] || { echo "no noble amd64 gp3 AMI found" >&2; exit 1; }
market=()
spot_tags=()
if [ "$MARKET" = spot ]; then
  market=(--instance-market-options 'MarketType=spot,SpotOptions={SpotInstanceType=one-time,InstanceInterruptionBehavior=terminate}')
  spot_tags=("$(tags spot-instances-request)")
fi
id="$(aws ec2 run-instances --image-id "$ami" --instance-type "$INSTANCE_TYPE" --key-name "$name" \
  --security-group-ids "$sg" "${market[@]}" --instance-initiated-shutdown-behavior terminate \
  --metadata-options HttpTokens=required \
  --block-device-mappings 'DeviceName=/dev/sda1,Ebs={VolumeSize=40,VolumeType=gp3,DeleteOnTermination=true}' \
  --user-data "$(sed "s|__TRAILS_REPO__|$REPO|; s|__BENCH__|$BENCH|; s|__RIG_MINUTES__|${RIG_MINUTES:-120}|" "$here/rig/user-data.sh")" \
  --tag-specifications "$(tags instance)" "$(tags volume)" "${spot_tags[@]}" \
  --query 'Instances[0].InstanceId' --output text)"
aws ec2 wait instance-status-ok --instance-ids "$id"
host="$(aws ec2 describe-instances --instance-ids "$id" \
  --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)"
ssh_rig() {
  ssh -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$work/known_hosts" \
    -o ServerAliveInterval=30 -i "$key" "ubuntu@$host" "$@"
}
until ssh_rig test -f setup.done; do
  ssh_rig 'sudo cloud-init status' | grep -q error && { ssh_rig tail -50 setup.log >&2; exit 1; }
  sleep 30
done

status=0
ssh_rig bash -s -- "$(printf '%q ' "$REPO" "$OLD_REF" "$NEW_REF" "${ROUNDS:-3}" "${VUS:-$([ "$BENCH" = chat ] && echo 200 || echo 4000)}" "${DURATION:-$([ "$BENCH" = chat ] && echo 2m || echo 3m)}" \
  "${BENCH_RELEASE:-}" "$BENCH" "$PASSES" "$PAIRS" "${BENCH_ENV:-}")" <<'REMOTE' || status=$?
set -euo pipefail
export PATH="/opt/node/bin:/opt/ruby/bin:$PATH"
repo=$1 bench=$8
for e in ${11}; do export "$e"; done
for side in old new; do
  ref=$([ $side = old ] && echo "$2" || echo "$3")
  git -C ~/trails-$side fetch -q "$repo" "$ref"
  git -C ~/trails-$side checkout -q -f FETCH_HEAD
  if [ "$bench" = chat ]; then
    bash ~/trails-$side/examples/chat/build.sh >/tmp/build-$side.log 2>&1
  else
    app=~/trails-$side/examples/conduit
    [ -f "$app/build.sh" ] || app=~/trails-$side/examples/twelve-dollar-server
    bash "$app/build.sh" >/tmp/build-$side.log 2>&1
  fi
done
case " ${10} " in *rails:*|*:rails*) bash ~/trails-new/scripts/bench/chat/rails/build.sh >/tmp/build-rails.log 2>&1 ;; esac
rm -rf ~/results/release
status=0
for pass in $9; do
  for pair in ${10}; do
    old_app=${pair%:*} new_app=${pair#*:} old_dir=~/trails-old
    [ "$old_app" = "$new_app" ] || old_dir=~/trails-new
    out=~/results/release
    [ "$9 ${10}" = "plain trails:trails" ] || out=~/results/release/$pass-$old_app-$new_app
    BENCH=$bench PASS=$pass OLD_APP=$old_app NEW_APP=$new_app CHALLENGE_DIR=~/tdsc \
      OLD_DIR=$old_dir NEW_DIR=~/trails-new OUT=$out ROUNDS=$4 VUS=$5 DURATION=$6 BENCH_RELEASE=${7:-} \
      bash ~/trails-new/scripts/bench/paired.sh || status=$?
  done
done
exit "$status"
REMOTE
scp -q -r -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$work/known_hosts" -i "$key" \
  "ubuntu@$host:results/release/." "$OUT/"
exit "$status"
