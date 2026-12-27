#!/usr/bin/env bash
set -euo pipefail

version=${1:?usage: rc-version.sh <version> <sha>}
sha=${2:?usage: rc-version.sh <version> <sha>}
base=${version%%-*}
pre=${version#"$base"}
echo "$base-RC.${pre:+${pre#-}.}g${sha::7}"
