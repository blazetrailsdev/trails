#!/usr/bin/env bash
set -euxo pipefail
shutdown -h +__RIG_MINUTES__
exec > >(tee /home/ubuntu/setup.log) 2>&1
trails_repo=__TRAILS_REPO__
bench=__BENCH__
challenge_repo=https://github.com/arjaythedev/twelve-dollar-server-challenge
challenge_ref=917f5a82799521b18e6b17c26c746c2b2a8136ef
k6_version=1.3.0
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y git jq sqlite3
curl -fsSL "https://github.com/grafana/k6/releases/download/v${k6_version}/k6-v${k6_version}-linux-amd64.tar.gz" \
  | tar -xz -C /usr/local/bin --strip-components=1 "k6-v${k6_version}-linux-amd64/k6"
cat > /etc/security/limits.d/bench.conf <<'LIMITS'
ubuntu soft nofile 65536
ubuntu hard nofile 65536
LIMITS
echo 'export PATH="/opt/node/bin:/opt/ruby/bin:$PATH"' > /etc/profile.d/bench.sh

su - ubuntu -c "git clone -q ${trails_repo} trails-new"
if [ "$bench" = chat ]; then
  bash /home/ubuntu/trails-new/examples/chat/install.sh
  bash /home/ubuntu/trails-new/scripts/bench/chat/rails/install.sh
  su - ubuntu -c "git clone -q trails-new trails-old"
  touch /home/ubuntu/setup.done
  exit 0
fi
bash /home/ubuntu/trails-new/examples/conduit/install.sh

su - ubuntu -c "git clone -q ${challenge_repo} tdsc && git -C tdsc checkout -q ${challenge_ref}"
bash /home/ubuntu/tdsc/submissions/ruby-rails-gambitboy/install.sh
su - ubuntu -c "bash tdsc/submissions/ruby-rails-gambitboy/build.sh && bash tdsc/seed/make-seed.sh"

su - ubuntu -c "git clone -q trails-new trails-old"
touch /home/ubuntu/setup.done
