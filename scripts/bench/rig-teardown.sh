#!/usr/bin/env bash
set -uo pipefail
RUN_TAG="${1:?usage: rig-teardown.sh <run tag>}"
f="Name=tag:trails-bench-run,Values=$RUN_TAG"
reqs="$(aws ec2 describe-spot-instance-requests --filters "$f" Name=state,Values=open,active \
  --query 'SpotInstanceRequests[].SpotInstanceRequestId' --output text)"
[ -z "$reqs" ] || aws ec2 cancel-spot-instance-requests --spot-instance-request-ids $reqs >/dev/null
ids="$(aws ec2 describe-instances --filters "$f" Name=instance-state-name,Values=pending,running,stopping,stopped,shutting-down \
  --query 'Reservations[].Instances[].InstanceId' --output text)"
if [ -n "$ids" ]; then
  aws ec2 terminate-instances --instance-ids $ids >/dev/null
  aws ec2 wait instance-terminated --instance-ids $ids
fi
for sg in $(aws ec2 describe-security-groups --filters "$f" --query 'SecurityGroups[].GroupId' --output text); do
  for _ in 1 2 3 4 5 6; do aws ec2 delete-security-group --group-id "$sg" && break; sleep 10; done
done
for k in $(aws ec2 describe-key-pairs --filters "$f" --query 'KeyPairs[].KeyName' --output text); do
  aws ec2 delete-key-pair --key-name "$k"
done

left=0
check() {
  local out
  out="$(eval "$2")" || { echo "describe $1 failed" >&2; left=1; return; }
  [ -z "$out" ] || { echo "left behind ($1): $out" >&2; left=1; }
}
check instances 'aws ec2 describe-instances --filters "$f" Name=instance-state-name,Values=pending,running,stopping,stopped,shutting-down --query "Reservations[].Instances[].InstanceId" --output text'
check volumes 'aws ec2 describe-volumes --filters "$f" Name=status,Values=creating,available,in-use,error --query "Volumes[].VolumeId" --output text'
check security-groups 'aws ec2 describe-security-groups --filters "$f" --query "SecurityGroups[].GroupId" --output text'
check spot-requests 'aws ec2 describe-spot-instance-requests --filters "$f" Name=state,Values=open,active --query "SpotInstanceRequests[].SpotInstanceRequestId" --output text'
check key-pairs 'aws ec2 describe-key-pairs --filters "$f" --query "KeyPairs[].KeyName" --output text'
exit "$left"
