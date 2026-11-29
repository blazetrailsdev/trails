#!/usr/bin/env bash
# Usage: scripts/bun-generated-app-smoke.sh [work-dir]   (after `pnpm build`)
# RFC 0252 § CI: a generated app under Bun — new, db:migrate, server plus one
# request, the test suite, and a model edited in development reloaded.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-$(mktemp -d)}"
VENDOR="$WORK/vendor"
APP="$WORK/bun-smoke"
rm -rf "$VENDOR" "$APP"
mkdir -p "$VENDOR"

mapfile -t PKGS < <(cd "$ROOT" && node -e '
const fs=require("fs"),path=require("path");
for(const d of fs.readdirSync("packages").sort()){
  const pj=path.join("packages",d,"package.json");
  if(!fs.existsSync(pj))continue;
  const p=JSON.parse(fs.readFileSync(pj,"utf8"));
  if(p.name?.startsWith("@blazetrails/")&&!p.private) console.log(d+" "+p.name);
}')

OVERRIDES=""
for row in "${PKGS[@]}"; do
  read -r dir name <<<"$row"
  tgz="$(cd "$ROOT/packages/$dir" && pnpm pack --pack-destination "$VENDOR" | tail -1)"
  OVERRIDES+="  \"$name\": \"file:$VENDOR/$(basename "$tgz")\""$'\n'
done

bun "$ROOT/packages/trailties/bin/trails.js" new "$APP" \
  --skip-install --skip-git --skip-docker --skip-system-test --skip-ci >/dev/null

cd "$APP"
printf 'packages: []\npublicHoistPattern:\n  - "@blazetrails/*"\noverrides:\n%sallowBuilds:\n  better-sqlite3: true\n  esbuild: true\n' "$OVERRIDES" \
  > pnpm-workspace.yaml
pnpm install --no-frozen-lockfile

TRAILS="bun bin/trails"
$TRAILS runner 'console.log(1)'
$TRAILS generate scaffold Post title:string
$TRAILS db:migrate
pnpm run prepare

cat > script/reload-check.ts <<'EOF'
import { readFile, writeFile } from "node:fs/promises";
import { Trails } from "@blazetrails/trailties";
import { constGet, TopLevel } from "@blazetrails/ruby-compat";

const file = "app/models/post.ts";
const greet = () => (constGet(TopLevel, "Post") as { greet(): string }).greet();
const before = await readFile(file, "utf8");
await writeFile(file, before.replace(/\{\n/, '{\n  static greet() {\n    return "v1";\n  }\n'));
await Trails.application!.reloader.reloadBang();
if (greet() !== "v1") throw new Error(`expected v1, got ${greet()}`);
await writeFile(file, (await readFile(file, "utf8")).replace('"v1"', '"v2"'));
await Trails.application!.reloader.reloadBang();
if (greet() !== "v2") throw new Error(`edited model did not reload: ${greet()}`);
await writeFile(file, before);
EOF
$TRAILS runner script/reload-check.ts

PORT=3918
$TRAILS server -p "$PORT" &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -fs "http://127.0.0.1:$PORT/up" >/dev/null && break; sleep 0.5; done
curl -fsS "http://127.0.0.1:$PORT/posts" | grep -q "<h1>Posts</h1>"
kill -INT "$SERVER"; wait "$SERVER" || true
trap - EXIT

bun --bun run test
echo "generated app ran under bun"
