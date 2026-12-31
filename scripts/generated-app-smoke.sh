#!/usr/bin/env bash
# Usage: scripts/generated-app-smoke.sh [work-dir]   (after `pnpm build`)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-$(mktemp -d)}"
VENDOR="$WORK/vendor"
APP="$WORK/smoke"
rm -rf "$VENDOR" "$APP" "$WORK/in-process" "$WORK/ci" "$WORK/no-javascript" "$WORK/engine_mountable" "$WORK/engine_full"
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

install_app() {
  printf 'packages: []\npublicHoistPattern:\n  - "@blazetrails/*"\noverrides:\n%sallowBuilds:\n  "@parcel/watcher": false\n  better-sqlite3: true\n  esbuild: true\n' "$OVERRIDES" \
    > pnpm-workspace.yaml
  pnpm install --no-frozen-lockfile
}
cd "$APP"
install_app

pnpm trails generate model Author name:string
pnpm trails generate model Book title:string author:references
node -e '
const fs=require("fs"),f="app/models/author.ts";
const s=fs.readFileSync(f,"utf8").replace(/(class Author extends \w+ \{)\}/, "$1\n  static {\n    this.hasMany(\"books\");\n  }\n}");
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
    const books = await Book.joins(":author")
      .where({ authors: { name: "Ursula" } })
      .pluck("title");
    expect(books).toEqual(["The Dispossessed"]);
  });
});
EOF
pnpm test

check_development() {
  local html="" asset="" href=""
  DEV_LOG="$WORK/$1.log"
  shift
  "$@" >"$DEV_LOG" 2>&1 &
  DEV_SERVER=$!
  trap 'cat "$DEV_LOG"; kill "$DEV_SERVER" 2>/dev/null || true' EXIT
  # ViteAssets keeps its "dev server is not running" answer while it is asked more
  # than once a second (`dev_server_meta`'s `ensure`, vite_ruby.rb), so poll slower.
  for _ in $(seq 60); do
    html="$(curl -fs "http://localhost:$DEV_PORT/pages/home" || true)"
    # A page rendered while Vite starts can have the entrypoint without the client.
    [[ "$html" == *"/vite-dev/@vite/client"*"/vite-dev/entrypoints/application.js"* ]] && break
    sleep 2
  done
  [[ "$html" == *"Pages#home"* ]]
  [[ "$html" == *"/vite-dev/@vite/client"* ]]
  asset="$(curl -fsS "http://localhost:$DEV_PORT/vite-dev/entrypoints/application.js")"
  [[ "$asset" == *"Vite"* ]]
  asset="$(curl -fsS "http://localhost:$DEV_PORT/icon.svg")"
  [[ "$asset" == *"<svg"* ]]
  check_stylesheet "$DEV_PORT" "$html"
  [ -z "${BROWSER_CHECK:-}" ] || node "$BROWSER_CHECK" "http://localhost:$DEV_PORT" ${BROWSER_FLAGS:-}
  # Only the command itself gets the signal, as from a process manager: the
  # programs it started must stop with it.
  kill "-${DEV_SIGNAL:-TERM}" "$DEV_SERVER"
  DEV_STATUS=0
  wait "$DEV_SERVER" || DEV_STATUS=$?
  if curl -fs "http://localhost:$DEV_PORT/up" >/dev/null; then
    echo "the server outlived the command that started it" >&2; exit 1
  fi
  trap - EXIT
  if grep -E "Unrecognized command|RoutingError" "$DEV_LOG"; then exit 1; fi
}
check_stylesheet() {
  href="$(grep -o '<link[^>]*rel="stylesheet"[^>]*>' <<<"$2" | grep -o 'href="[^"]*"' | head -1 | cut -d'"' -f2)"
  [ -n "$href" ] || { echo "the layout links no stylesheet" >&2; exit 1; }
  curl -fsSL -o /dev/null -w '%{content_type}' -H "Accept: text/css,*/*;q=0.1" "http://localhost:$1$href" |
    grep -q "^text/css"
}
check_page() {
  local html=""
  bin/trails server -p "$DEV_PORT" &
  SERVER=$!
  trap 'kill "$SERVER" 2>/dev/null || true' EXIT
  for _ in $(seq 240); do
    html="$(curl -fs "http://localhost:$DEV_PORT/pages/home" || true)"
    [ -z "$html" ] || break
    sleep 0.5
  done
  [[ "$html" == *"Pages#home"* && "$html" != *"<script"* ]]
  check_stylesheet "$DEV_PORT" "$html"
  for page in "$@"; do
    html="$(curl -fsS "http://localhost:$DEV_PORT/$page")"
    check_stylesheet "$DEV_PORT" "$html"
    curl -fsSL "http://localhost:$DEV_PORT$href" | grep -q "engine-only"
  done
  kill "$SERVER"
  wait "$SERVER" || true
  trap - EXIT
}
DEV_PORT=3916
pnpm trails vite:install
pnpm trails generate controller Pages home
PORT="$DEV_PORT" check_development bin-dev bin/dev
grep -q "Booting Node" "$WORK/bin-dev.log"

(
  cd "$WORK"
  node "$ROOT/packages/trailties/bin/trails.js" new in-process --dev-server=in-process \
    --skip-install --skip-git --skip-docker --skip-system-test --skip-ci >/dev/null
  cd in-process
  [ ! -e bin/dev ] && [ ! -e Procfile.dev ]
  install_app
  pnpm trails vite:install
  pnpm trails turbo:install stimulus:install
  pnpm trails generate controller Pages home
  pnpm trails db:prepare
  DEV_SIGNAL=INT check_development in-process bin/trails server -p "$DEV_PORT"
  grep -q "Booting DevServer" "$WORK/in-process.log"
  [ "$DEV_STATUS" = 0 ]
)

(
  cd "$WORK"
  node "$ROOT/packages/trailties/bin/trails.js" new no-javascript --skip-javascript \
    --skip-install --skip-git --skip-system-test --skip-ci >/dev/null
  cd no-javascript
  grep -q "bin/trails assets:precompile$" Dockerfile
  install_app
  pnpm trails generate controller Pages home
  pnpm trails db:prepare
  pnpm trails build
  check_page
  export TRAILS_ENV=production SECRET_KEY_BASE_DUMMY=1
  bin/trails assets:precompile
  bin/trails db:prepare
  check_page
)

for flag in --mountable --full; do
  (
    cd "$WORK"
    node "$ROOT/packages/trailties/bin/trails.js" plugin new "engine_${flag#--}" "$flag" \
      --skip-install --skip-git >/dev/null
    cd "engine_${flag#--}"
    git init -q
    install_app
    if [ "$flag" = --mountable ]; then
      bin/trails generate controller Home index
      echo ".engine-only { color: red }" >> app/assets/stylesheets/engine-mountable/application.css
      bin/trails build
    fi
    cd test/dummy
    bin/trails generate controller Pages home
    bin/trails build
    if [ "$flag" = --full ]; then check_page; else check_page engine_mountable/home/index; fi
    if [ "$flag" = --mountable ]; then
      (
        export TRAILS_ENV=production SECRET_KEY_BASE_DUMMY=1 DATABASE_URL=sqlite3:storage/production.sqlite3
        bin/trails assets:precompile
        check_page engine_mountable/home/index
      )
    fi
    [ -z "$(git ls-files --others --exclude-standard dist)" ]
    cd ../..
    bin/eslint .
    bin/trails test
  )
done

(
  cd "$WORK/no-javascript"
  mkdir engines
  tar -C "$WORK" --exclude=node_modules --exclude=.git --exclude=engine_mountable/test -cf - engine_mountable | tar -xf - -C engines
  sed -i 's|^import "@blazetrails/trailties/all";$|&\nimport "../engines/engine_mountable/lib/engine-mountable.ts";|' config/application.ts
  sed -i 's|^import { Trails } .*|&\nimport { Engine } from "../engines/engine_mountable/lib/engine-mountable/engine.ts";|; s|^  this.get("up".*|&\n  this.mount(Engine, undefined, { at: "/engine_mountable" });|' config/routes.ts
  export TRAILS_ENV=production SECRET_KEY_BASE_DUMMY=1
  bin/trails assets:precompile
  check_page engine_mountable/home/index
)

# The commands .github/workflows/ci.yml runs, in an app with system tests.
ci_app() {
  local database="$1"
  cd "$WORK"
  rm -rf ci
  node "$ROOT/packages/trailties/bin/trails.js" new ci --database="$database" --skip-install --skip-git >/dev/null
  cd ci
  install_app
  pnpm trails vite:install
  pnpm trails active-storage:install
  pnpm trails generate scaffold Post title:string photo:attachment --system-tests=true
  pnpm trails generate integration-test Flow
  pnpm trails generate mailer Notice welcome
  pnpm trails generate controller Pages home
  pnpm trails generate scaffold OrganizationSubscriptionInvoiceAdjustment title:string --system-tests=true
  grep -q "bin/trails db:test:prepare test$" .github/workflows/ci.yml
  grep -q "bin/trails db:test:prepare test:system$" .github/workflows/ci.yml
  export TRAILS_ENV=test
  pnpm trails db:create db:migrate
  bin/trails db:test:prepare test
  if [ "$database" = sqlite3 ]; then
    PLAYWRIGHT_SKIP_BROWSER_GC=1 pnpm exec playwright install chromium
    bin/trails db:test:prepare test:system
    unset TRAILS_ENV
    pnpm trails generate authentication
    pnpm trails db:migrate
    sed -i 's|^  // this.root(.*|  this.root("pages#home");|' config/routes.ts
    pnpm trails build
    bin/eslint .
    echo "export const  unformatted = 1" > lib/unformatted.ts
    if bin/eslint lib/unformatted.ts; then echo "bin/eslint passed an unformatted file" >&2; exit 1; fi
    rm lib/unformatted.ts
    echo 'console.log(undefinedName as any);' > lib/offense.ts
    if bin/eslint lib/offense.ts; then echo "bin/eslint passed an offense" >&2; exit 1; fi
    bin/eslint --fix --fail-level=E --quiet lib/offense.ts
    echo 'export const = ;' > lib/offense.ts
    if bin/eslint --fix --fail-level=E --quiet lib/offense.ts; then echo "bin/eslint passed a file that does not parse" >&2; exit 1; fi
    rm lib/offense.ts
    for flags in --skip-test "--api --skip-test" --devcontainer "--devcontainer --database=postgresql" "--devcontainer --database=mysql"; do
      name="formatted$(tr -d ' =' <<<"$flags")"
      rm -rf "${WORK:?}/$name"
      # shellcheck disable=SC2086
      (cd "$WORK" && node "$ROOT/packages/trailties/bin/trails.js" new "$name" $flags --skip-install --skip-git >/dev/null)
      (cd "$WORK/$name" && "$OLDPWD/node_modules/.bin/prettier" --check .)
    done
    bin/trails test test/controllers/{passwords,sessions}-controller.test.ts
  fi
}
(ci_app sqlite3)
[ -z "${SMOKE_POSTGRESQL_URL:-}" ] || (export DATABASE_URL="$SMOKE_POSTGRESQL_URL"; ci_app postgresql)
[ -z "${SMOKE_MYSQL_URL:-}" ] || (export DATABASE_URL="$SMOKE_MYSQL_URL"; ci_app mysql)

pnpm add "@blazetrails/inertia@${TGZ[@blazetrails/inertia]}"
sed -i 's|^import "@blazetrails/trailties/all";$|&\nimport "@blazetrails/inertia";|' config/application.ts
grep -q '^import "@blazetrails/inertia";$' config/application.ts
boot_inertia() {
  local framework="$1"
  shift
  pnpm trails generate inertia:install --framework "$framework" --typescript --no-interactive --force "$@"
  pnpm trails generate inertia:scaffold Note body:string
  pnpm trails db:migrate
  bin/eslint .
  pnpm check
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
check_stylesheet "$PORT" "$POSTS"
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
