#!/usr/bin/env bash
# Builds an example app's image on the Dokku host and deploys it with
# `git:from-image`. The workspace packages are not published, so the image is
# built from a staged copy of the monorepo that reuses each package's dist/;
# run `pnpm build` at the repo root first. Called by the example's bin/deploy.
# Usage: scripts/dokku-deploy-example.sh <example> [app-name]
# NO_DEPLOY=1 builds the image and stops.
set -euo pipefail
EXAMPLE="$1"
APP="${2:-$EXAMPLE}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

cp "$ROOT"/{package.json,pnpm-lock.yaml,pnpm-workspace.yaml,.pnpmfile.cjs,tsconfig.json} "$STAGE/"
cp -r "$ROOT/patches" "$STAGE/"
# Every workspace importer's manifest, so the frozen lockfile resolves.
(cd "$ROOT" && for m in packages/*/package.json examples/*/package.json examples/*/packages/*/package.json scripts/guides-typecheck/package.json; do
  mkdir -p "$STAGE/$(dirname "$m")" && cp "$m" "$STAGE/$m"; done)
rsync -a --exclude node_modules --exclude test --exclude dist-test --exclude '*.tsbuildinfo' "$ROOT/packages/" "$STAGE/packages/"
rsync -a --exclude node_modules --exclude '*.tsbuildinfo' --exclude '.env*' --exclude /config/master.key \
  --exclude /test --exclude /tmp --exclude /log --exclude /storage --exclude /.trails \
  --exclude /public/assets --exclude '/public/vite*' \
  "$ROOT/examples/$EXAMPLE/" "$STAGE/examples/$EXAMPLE/"

REVISION="$(git -C "$ROOT" rev-parse HEAD)"
TAG="dokku/$APP:$(date +%Y%m%d%H%M%S)"
docker build --build-arg GIT_REVISION="$REVISION" -f "$STAGE/examples/$EXAMPLE/Dockerfile" -t "$TAG" "$STAGE"
[ "${NO_DEPLOY:-}" = 1 ] && { echo "built $TAG"; exit 0; }
dokku git:from-image "$APP" "$TAG"
