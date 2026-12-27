#!/usr/bin/env bash
# Usage: scripts/generated-app-smoke.sh [work-dir]   (after `pnpm build`)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-$(mktemp -d)}"
VENDOR="$WORK/vendor"
APP="$WORK/smoke"
rm -rf "$VENDOR" "$APP" "$WORK/in-process"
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
declare -A TGZ
for row in "${PKGS[@]}"; do
  read -r dir name <<<"$row"
  tgz="$(cd "$ROOT/packages/$dir" && pnpm pack --pack-destination "$VENDOR" | tail -1)"
  TGZ[$name]="file:$VENDOR/$(basename "$tgz")"
  OVERRIDES+="  \"$name\": \"${TGZ[$name]}\""$'\n'
done
while read -r alias name; do
  OVERRIDES+="  \"$alias\": \"${TGZ[$name]}\""$'\n'
done < <(cd "$ROOT" && node -e '
const fs=require("fs"),path=require("path"),seen=new Set();
for(const d of fs.readdirSync("packages").sort()){
  const pj=path.join("packages",d,"package.json");
  if(!fs.existsSync(pj))continue;
  for(const [k,v] of Object.entries(JSON.parse(fs.readFileSync(pj,"utf8")).dependencies??{})){
    const m=/^workspace:(@blazetrails\/[^@]+)@/.exec(v);
    if(m&&!seen.has(k)){seen.add(k);console.log(k+" "+m[1]);}
  }
}')
echo "packed ${#PKGS[@]} packages into $VENDOR"

node "$ROOT/packages/trailties/bin/trails.js" new "$APP" \
  --skip-install --skip-git --skip-docker --skip-system-test --skip-ci >/dev/null

cd "$APP"
printf 'packages: []\npublicHoistPattern:\n  - "@blazetrails/*"\noverrides:\n%sallowBuilds:\n  "@parcel/watcher": false\n  better-sqlite3: true\n  esbuild: true\n' "$OVERRIDES" \
  > pnpm-workspace.yaml
pnpm install --no-frozen-lockfile

pnpm trails generate model Author name:string
pnpm trails generate model Book title:string author:references
node -e '
const fs=require("fs"),f="app/models/author.ts";
const s=fs.readFileSync(f,"utf8").replace(/(class Author extends \w+ \{\n)/, "$1  static {\n    this.hasMany(\"books\");\n  }\n");
if(!s.includes("hasMany"))throw new Error("could not add hasMany to "+f);
fs.writeFileSync(f,s);'
pnpm trails db:migrate

cat > test/models/module-graph.test.ts <<'EOF'
import { describe, expect, it } from "vitest";
import "../test-helper.ts";
import { TopLevel } from "@blazetrails/ruby-compat";
import { Author } from "../../app/models/author.ts";
import { Book } from "../../app/models/book.ts";

describe("generated app", () => {
  it("seats the class the test imported", () => {
    expect((TopLevel as Record<string, unknown>).Author).toBe(Author);
    expect((TopLevel as Record<string, unknown>).Book).toBe(Book);
  });

  it("queries an association", async () => {
    const author = await Author.create({ name: "Ursula" });
    await Book.create({ title: "The Dispossessed", author });
    const books = await Book.joins(":author").where({ authors: { name: "Ursula" } }).pluck("title");
    expect(books).toEqual(["The Dispossessed"]);
  });
});
EOF
pnpm test

check_development() {
  local html="" asset=""
  DEV_LOG="$WORK/$1.log"
  shift
  set -m
  "$@" >"$DEV_LOG" 2>&1 &
  DEV_SERVER=$!
  set +m
  trap 'cat "$DEV_LOG"; kill -- -$DEV_SERVER 2>/dev/null || true' EXIT
  for _ in $(seq 240); do
    html="$(curl -fs "http://localhost:$DEV_PORT/pages/home" || true)"
    [[ "$html" == *"/vite-dev/entrypoints/application.js"* ]] && break
    sleep 0.5
  done
  [[ "$html" == *"Pages#home"* ]]
  [[ "$html" == *"/vite-dev/@vite/client"* ]]
  asset="$(curl -fsS "http://localhost:$DEV_PORT/vite-dev/entrypoints/application.js")"
  [[ "$asset" == *"Vite"* ]]
  asset="$(curl -fsS "http://localhost:$DEV_PORT/icon.svg")"
  [[ "$asset" == *"<svg"* ]]
  [ -z "${BROWSER_CHECK:-}" ] || node "$BROWSER_CHECK" "http://localhost:$DEV_PORT" ${BROWSER_FLAGS:-}
  kill -INT -- "-$DEV_SERVER"
  DEV_STATUS=0
  wait "$DEV_SERVER" || DEV_STATUS=$?
  trap - EXIT
}
DEV_PORT=3916
pnpm trails vite:install
pnpm trails generate controller Pages home
PORT="$DEV_PORT" check_development bin-dev bin/dev
grep -q "Booting Node" "$WORK/bin-dev.log"

cp -r vite.config.ts Procfile.dev bin/dev "$WORK/"
(cd "$WORK" && node "$ROOT/packages/trailties/bin/trails.js" new in-process --dev-server=in-process \
  --skip-install --skip-git --skip-docker --skip-system-test --skip-ci >/dev/null)
[ ! -e "$WORK/in-process/bin/dev" ] && [ ! -e "$WORK/in-process/Procfile.dev" ]
cp "$WORK/in-process/vite.config.ts" .
pnpm trails vite:install
rm Procfile.dev bin/dev
check_development in-process bin/trails server -p "$DEV_PORT"
grep -q "Booting DevServer" "$WORK/in-process.log"
[ "$DEV_STATUS" = 0 ]
mv "$WORK/vite.config.ts" "$WORK/Procfile.dev" .
mv "$WORK/dev" bin/dev

pnpm add "@blazetrails/inertia@${TGZ[@blazetrails/inertia]}"
sed -i 's|^import "@blazetrails/trailties/all";$|&\nimport "@blazetrails/inertia";|' config/application.ts
grep -q '^import "@blazetrails/inertia";$' config/application.ts
boot_inertia() {
  local framework="$1"
  shift
  pnpm trails generate inertia:install --framework "$framework" --typescript --no-interactive --force "$@"
  pnpm trails generate inertia:scaffold Note body:string
  pnpm trails db:migrate
  pnpm trails build --no-check
  PORT="$DEV_PORT" BROWSER_FLAGS="$*" BROWSER_CHECK="$ROOT/scripts/generated-app-inertia.mjs" \
    check_development "inertia-$framework" bin/dev
}
for framework in vue svelte; do
  rm -rf "${WORK:?}/$framework"
  cp -a "$APP" "$WORK/$framework"
done
(
  cd "$WORK/vue"
  boot_inertia vue --tailwind
  pnpm build
)
(
  cd "$WORK/svelte"
  boot_inertia svelte
  pnpm build
)
boot_inertia react

# RFC 0258: build, drop dev dependencies, boot from dist/ with type stripping off.
pnpm trails solid-queue:install
pnpm trails generate scaffold Post title:string
pnpm trails generate job Ping
node -e '
const fs=require("fs"),f="app/jobs/ping-job.ts";
const s=fs.readFileSync(f,"utf8").replace(/perform\(\.\.\.args: unknown\[\]\): void \{\n.*\n  \}/,
  "async perform(): Promise<void> {\n    await (await import(\"node:fs/promises\")).writeFile(\"tmp/ping-performed\", \"ok\");\n  }");
if(!s.includes("ping-performed"))throw new Error("could not edit "+f);
fs.writeFileSync(f,s);'
pnpm trails db:migrate
pnpm build
TRAILS_ENV=production SECRET_KEY_BASE_DUMMY=1 ./bin/trails assets:precompile
# As Dockerfile.tt does: copy what tsc does not emit into dist/, build its entry there, prune.
tar --exclude=./dist --exclude=./node_modules --exclude="*.ts" -cf - . | tar -xf - -C dist
(cd dist && ../node_modules/.bin/trails build --no-check)
pnpm prune --prod
for dep in tsx typescript; do
  if (cd dist && node --input-type=module -e "import.meta.resolve('$dep')") 2>/dev/null; then
    echo "$dep resolves under production dependencies" >&2; exit 1
  fi
done

cd dist
export TRAILS_ENV=production SECRET_KEY_BASE_DUMMY=1
TRAILS="node --no-experimental-strip-types bin/trails"
$TRAILS db:prepare
PORT=3917
$TRAILS server -p "$PORT" &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -fs "http://127.0.0.1:$PORT/up" >/dev/null && break; sleep 0.5; done
curl -fsS "http://127.0.0.1:$PORT/up" >/dev/null
POSTS="$(curl -fsS "http://127.0.0.1:$PORT/posts")"
[[ "$POSTS" == *"<h1>Posts</h1>"* ]]
$TRAILS runner 'await PingJob.performLater()'
rm -f tmp/ping-performed
node --no-experimental-strip-types bin/jobs &
JOBS=$!
for _ in $(seq 60); do [ -f tmp/ping-performed ] && break; sleep 0.5; done
kill -TERM "$JOBS"; wait "$JOBS" || true
[ -f tmp/ping-performed ] || { echo "PingJob was not performed" >&2; exit 1; }
kill -INT "$SERVER"; wait "$SERVER"
trap - EXIT
echo "compiled app booted without tsx"
