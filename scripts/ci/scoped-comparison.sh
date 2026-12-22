#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
export CI_BG_DIR="${CI_BG_DIR:-$(mktemp -d)}"

# COMPARISON_ONLY=<gate>, or post-compare/<script>, runs that gate and those it is after.
pkg="${1:?usage: scoped-comparison.sh <package>}"
if [ -n "${PARITY_OUTPUT_DIR:-}" ]; then
  mkdir -p "$PARITY_OUTPUT_DIR"
  PARITY_OUTPUT_DIR="$(cd "$PARITY_OUTPUT_DIR" && pwd)"
  export PARITY_OUTPUT_DIR
fi

manifests=$(
  pnpm exec tsx --input-type=module -e "
    import parityConfig from './parity.config.ts';
    import * as sources from './vendor/sources.ts';
    import { packageSrcDir, siblingUnits } from './packages/parity/lib/api-compare/config.ts';
    import { libPathsFromConfig } from './packages/parity/lib/config.ts';
    console.log(packageSrcDir(process.argv[1]));
    console.log(siblingUnits(process.argv[1]).join(' '));
    console.log(JSON.stringify(libPathsFromConfig(parityConfig, process.cwd())));
    console.log(JSON.stringify(sources.libEntryFilesManifest()));
    console.log(JSON.stringify(sources.libExtraPathsManifest()));
    console.log(JSON.stringify(sources.testPathsManifest()));
  " "$pkg"
)
{
  read -r src
  read -r siblings
  read -r ALL_LIB_PATHS_JSON
  read -r LIB_ENTRY_FILES_JSON
  read -r LIB_EXTRA_PATHS_JSON
  read -r TEST_PATHS_JSON
} <<<"$manifests"
src="${src#"$PWD"/}"
if [ ! -d "$src" ]; then
  echo "::error::$src does not exist"
  exit 1
fi

only="with_entries(select(.key == \"$pkg\"))"
pkg_lib=$(echo "$ALL_LIB_PATHS_JSON" | jq -r --arg pkg "$pkg" '.[$pkg] // empty')
if [ -z "$pkg_lib" ]; then
  echo "::error::$pkg has no vendored lib path, so it is not enrolled in the compare tooling and cannot be compared alone"
  exit 1
fi
mixin_keys=$(
  {
    { grep -rhoE '^\s*(include|extend|prepend)\s+(::)?[A-Z][A-Za-z0-9]*' "$pkg_lib" --include='*.rb' || true; } |
    sed -E 's/.*[[:space:]](::)?//' | tr '[:upper:]' '[:lower:]'
    { grep -rhoE '@inlinedFrom [A-Z][A-Za-z0-9]*' "$src" --include='*.ts' || true; } |
      sed -E 's/.*[[:space:]]//' | tr '[:upper:]' '[:lower:]'
    { grep -rhoE '@inlinedFrom [^ ]+ [a-z_]+/' "$src" --include='*.ts' | grep -v ' rails/$' || true; } |
      sed -E 's/.*[[:space:]]//; s#/$##; s/_/-/g'
    { grep -rhoE '@inlinedFrom [^ ]+ rails/[^/]+/[a-z_]+/' "$src" --include='*.ts' || true; } |
      sed -E 's#.*[[:space:]]rails/[^/]+/##; s#/$##; s/^railties$/trailties/'
  } | sort -u | jq -R . | jq -sc .
)
if [ -n "${COMPARISON_PRINT_MIXINS:-}" ]; then
  echo "$mixin_keys"
  exit 0
fi
LIB_PATHS_JSON=$(echo "$ALL_LIB_PATHS_JSON" | jq -c --arg pkg "$pkg" --argjson mixins "$mixin_keys" \
  'with_entries(select(.key == $pkg or (.key as $k | $mixins | index($k))))')
LIB_ENTRY_FILES_JSON=$(jq -c "$only" <<<"$LIB_ENTRY_FILES_JSON")
TEST_PATHS_JSON=$(jq -c "$only" <<<"$TEST_PATHS_JSON")
LOCKFILE_PATH="$PWD/vendor/sources.lock.json"
PARITY_CONFIG_PATH="$PWD/parity.config.ts"
export LIB_PATHS_JSON LIB_ENTRY_FILES_JSON LIB_EXTRA_PATHS_JSON TEST_PATHS_JSON LOCKFILE_PATH PARITY_CONFIG_PATH

api='pnpm exec tsx packages/parity/lib/api-compare'
tests='pnpm exec tsx packages/parity/lib/test-compare'
unscoped_reasons=(
  "inlined (in post-compare): takes no --package; reads the pairs the scoped compare wrote"
  "reasons: takes no --package; reads committed @missingRailsCall tags and baseline reasons"
  "legacy: takes no --package; greps the repo for retired script names"
)
unscoped=$(
  cat <<SPEC
reasons: pnpm exec tsx packages/parity/lib/api-compare/lint-missing-rails-call-reasons.ts
legacy: pnpm exec tsx packages/parity/lib/lint-legacy-script-names.ts
SPEC
)
scoped=$(
  cat <<SPEC
ts-api: $api/extract-ts-api.ts --package $pkg
ruby-api: cd packages/parity/lib/api-compare && API_COMPARE_FORCE=1 ruby extract-ruby-api.rb
ruby-tests: cd packages/parity/lib/test-compare && ruby extract-ruby-tests.rb
compare after ts-api,ruby-api: $api/compare.ts --package $pkg && $api/compare.ts --privates --package $pkg && $api/compare.ts --calls --package $pkg
body-pins after compare: $api/lint-body-pins.ts --package $pkg
post-compare after compare: $api/post-compare-gates.ts --package $pkg packages/parity/lib/api-compare/extra-surface.ts packages/parity/lib/api-compare/lint-call-args.ts packages/parity/lib/api-compare/lint-extra-surface-ratchet.ts packages/parity/lib/api-compare/report-void-returns.ts packages/parity/lib/api-compare/lint-unexported.ts packages/parity/lib/api-compare/lint-inlined-from.ts
call-mismatches after compare: $api/lint-call-mismatches.ts --no-regen --package $pkg
ruby-compat after compare: $api/lint-ruby-compat-calls.ts --no-regen --package $pkg
arms-report after compare: $api/report-arms.ts --report --package=$pkg
arm-throws after compare: $api/lint-arm-throws.ts --package $pkg
params after compare: $api/lint-param-names.ts --package $pkg
blocks after compare: $api/lint-block-params.ts --package $pkg
predicates after compare: $api/lint-predicate-kinds.ts --package $pkg
parents after compare: $api/lint-ambiguous-parents.ts --package $pkg
class-paths after compare: $api/class-paths.ts --check --package $pkg
privates-manifest after ruby-api: pnpm exec tsx packages/parity/lib/api-compare/build-rails-privates-manifest.ts --package $pkg
rails-private after privates-manifest: pnpm exec eslint --no-inline-config --no-error-on-unmatched-pattern --config packages/parity/eslint/rails-private-jsdoc.config.mjs $src
detached-jsdoc: $api/lint-detached-jsdoc-tags.ts --package $pkg
test-compare after ruby-tests: $tests/extract-ts-tests.ts --package $pkg && $tests/compare.ts --package $pkg --gates
assertions after test-compare: $tests/lint-assertion-mismatches.ts --no-regen --package $pkg
SPEC
)

if [ -n "$siblings" ]; then
  scoped=$(sed -E 's#^ruby-api: .*#ruby-api: pnpm exec parity api:ruby-extract#' <<<"$scoped")
fi
if [ "$TEST_PATHS_JSON" = "{}" ]; then
  scoped=$(grep -vE '^(test-compare|assertions) after ' <<<"$scoped")
fi
spec="$scoped"
if [ -z "${COMPARISON_UNSCOPED_RAN:-}" ]; then
  spec+=$'\n'"$unscoped"
else
  unscoped_reasons=("${unscoped_reasons[0]}")
fi
if [ -n "${COMPARISON_ONLY:-}" ]; then
  want=" ${COMPARISON_ONLY%%/*} "
  kept=""
  while IFS= read -r line; do
    [[ "$line" =~ ^([a-z-]+)(\ after\ ([^:]+))?: ]]
    [[ "$want" == *" ${BASH_REMATCH[1]} "* ]] || continue
    want+="${BASH_REMATCH[3]//,/ } "
    kept="$line"$'\n'"$kept"
  done < <(tac <<<"$spec")
  if ! grep -q "^${COMPARISON_ONLY%%/*}[ :]" <<<"$kept"; then
    echo "::error::COMPARISON_ONLY names no gate of $pkg: $COMPARISON_ONLY"
    exit 1
  fi
  spec="${kept%$'\n'}"
  if [[ "$COMPARISON_ONLY" == */* ]]; then
    spec=$(sed -E "s#^(post-compare .* --package [^ ]+) .*#\1 ${COMPARISON_ONLY#*/}#" <<<"$spec")
  fi
fi
printf "unscoped %s\n" "${unscoped_reasons[@]}"
node scripts/ci/bg-gates.mjs start <<<"$spec"
status=0
while IFS= read -r id; do
  echo "::group::$id"
  node scripts/ci/bg-gates.mjs wait "$id" || status=1
  echo "::endgroup::"
done < <(sed -E 's/^([a-z-]+)( after [^:]+)?: .*/\1/' <<<"$spec")
node scripts/ci/bg-gates.mjs summary
exit "$status"
