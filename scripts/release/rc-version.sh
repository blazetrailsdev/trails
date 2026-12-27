#!/usr/bin/env bash
# The version a push to release/v<version> publishes under the `rc` dist-tag.
# "RC" sorts before "alpha" in semver, which compares identifiers in ASCII
# order, so no range over the alphas picks an rc. A `-` after the first is
# avoided: Gem::Version, which the generators read the version through,
# rewrites it to `.pre.`.
# Usage: scripts/release/rc-version.sh <version> <sha>
set -euo pipefail

version=${1:?usage: rc-version.sh <version> <sha>}
sha=${2:?usage: rc-version.sh <version> <sha>}
base=${version%%-*}
pre=${version#"$base"}
echo "$base-RC.${pre:+${pre#-}.}g${sha::7}"
