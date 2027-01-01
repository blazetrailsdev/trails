import { defineConfig } from "vitest/config";
import path from "path";
import os from "os";
import { DurationSequencer } from "./scripts/ci/duration-sequencer.js";
import { autoloadPlugin } from "./packages/vite-plugin-trails/lib/autoload.js";
import { resolveForkCount } from "./packages/activerecord/test/support/ar-db-forks-default.js";

// AR_DB_FORKS (read in test-setup-worker-db.ts) requests a vitest worker
// count; TEST_FORKS below is the effective one — the request clamped to the
// host ceiling, the same clamp ar-db-slots.ts applies via the OS adapter. The
// advisory-lock slot pool is sized SEPARATELY, with headroom over that
// effective count — see support/ar-db-slots.ts (slots = workers +
// headroom, or an explicit AR_DB_SLOTS override). TRAILS_TEST_FORKS
// caps the vitest worker count so that concurrent local worktrees don't
// saturate the machine. Precedence: TRAILS_TEST_FORKS > AR_DB_FORKS >
// DEFAULT_FORKS, all capped by the host ceiling. Raise with TRAILS_TEST_FORKS=N
// for a solo full run; the live AR DB jobs (postgres-tests, mysql-tests,
// maria-tests) set neither, so both the worker count and the slot pool follow
// the runner's vCPU count with no workflow edit when that shape changes.
//
// Historical note: those jobs used to set AR_DB_FORKS=8, but the per-project
// `maxForks` was a vitest-3 no-op, so every CI run actually ran at vitest's
// own `numCpus - 1` fallback. The 8 only inflated the advisory-slot pool
// (ar-db-slots.ts sizes it from AR_DB_FORKS + 2) with slot DBs no worker could
// ever claim. The tune-ar-db-forks-to-runner-cores sweep (RFC 0028) that found
// forks=8 and forks=4 wall-clock-indistinguishable was comparing the clamped
// fallback against itself, so it says nothing about 8 forks either way.
//
// forks=2 used to fail deterministically in that sweep (acquireAdvisorySlotPg
// threw "all 2 advisory lock slots are held" after its bounded 5s retry) — not
// a deadlock, and NOT "pool == worker count" per se (forks=8 was also pool ==
// workers and fine). The cause was the lack of headroom: each worker holds its
// slot for its whole process lifetime and frees it only on exit (see
// test-setup-worker-db.ts), so while the fork pool recycles a worker between
// files a replacement worker can start and try to claim a slot before the
// outgoing process has exited and released its lock. Decoupling the slot pool
// from the worker count (ar-db-slots.ts) gives every fork count that headroom,
// so sub-8 fork counts are now viable too.

const __dirname = import.meta.dirname;

const ISOLATION_DIST = process.env.ISOLATION_DIST
  ? process.env.ISOLATION_DIST === "1"
  : !process.env.CI;

const SHARED_EXCLUDE = [
  "**/node_modules/**",
  "**/dist/**",
  // The website is deliberately out of CI, tests included. Its suite needs a
  // `svelte-kit sync` and a browser-shaped environment, and the site being
  // stale between manual runs is acceptable — the `Website` build job in
  // ci.yml is disabled for the same reason. Run it by hand from
  // packages/website: `pnpm exec svelte-kit sync && pnpm exec vitest run`.
  "packages/website/!(playground)/**",
  "packages/*/dx-tests/**",
  // System tests launch real browsers; only the `system` project runs them.
  "**/*.system.test.ts",
];

const SYSTEM_SCREENSHOT_DIRECTORY = "tmp/screenshots";

// Rails model: ARCONN selects one backend; that backend's adapter dirs
// run as part of the shared `pnpm vitest run packages/activerecord/` invocation;
// the other backends' adapter dirs are excluded (mirrors `rake test:postgresql`
// / `rake test:mysql2` / `rake test:sqlite3`).
//
// The pure-unit `connection-adapters/<db>/**` subdirs (OID types, quoting
// helpers, schema-creation stubs) are NOT in this exclude — they run on every
// CI job regardless of ARCONN. Live-DB cases inside them are wrapped in
// `describeIfPg` /
// `describe.runIf(currentAdapter(...))`.
//
// CI sets ARCONN=postgresql on postgres-tests and ARCONN=mysql2 on
// mysql-tests. sqlite-tests leaves ARCONN unset (defaults to sqlite3).
const ARCONN = process.env.ARCONN ?? "sqlite3";

const PG_ADAPTER_DIRS = [
  "packages/activerecord/test/cases/adapters/postgresql/**",
  "packages/activerecord/test/cases/tasks/postgresql-*.test.ts",
];
const MYSQL_ADAPTER_DIRS = [
  "packages/activerecord/test/cases/adapters/abstract-mysql-adapter/**",
  "packages/activerecord/test/cases/adapters/mysql2/**",
  "packages/activerecord/test/cases/connection-adapters/mysql2-*.test.ts",
  "packages/activerecord/test/cases/tasks/mysql-*.test.ts",
];
const SQLITE_ADAPTER_DIRS = [
  "packages/activerecord/test/cases/adapters/sqlite3/**",
  "packages/activerecord/test/cases/tasks/sqlite-*.test.ts",
];

const ADAPTER_SPECIFIC_EXCLUDE =
  ARCONN === "postgresql"
    ? [...MYSQL_ADAPTER_DIRS, ...SQLITE_ADAPTER_DIRS]
    : ARCONN === "mysql2"
      ? [...PG_ADAPTER_DIRS, ...SQLITE_ADAPTER_DIRS]
      : [...PG_ADAPTER_DIRS, ...MYSQL_ADAPTER_DIRS]; // default: sqlite3

// Low-level SQLite driver wrappers + the adapter driver-binding tests. These
// are pure unit tests that construct adapters/drivers directly and must NOT
// load cases/helper.ts, whose connection bootstrap opens a DB at module load.
// Run them in their own setup-free project.
const SQLITE_DRIVER_TESTS = [
  "packages/sqlite3/test/**/*.test.ts",
  "packages/activerecord/test/cases/sqlite-adapter.trails.test.ts",
  "packages/activerecord/test/cases/libsql-adapter.trails.test.ts",
];

// Clamp to vitest's own host-derived ceiling (numCpus - 1): while the root
// worker cap was a per-project no-op, that ceiling is what every run
// actually used, and the suite's timeouts are tuned to it — on the 4-vCPU CI
// runner, honoring a fork count above it (AR_DB_FORKS=8, as CI used to set)
// oversubscribes PG enough to push the full-DB schema-dump tests past their
// 5s timeout. The env vars can only lower the cap, never raise it past the
// host. The precedence + clamp itself is shared with ar-db-slots.ts's
// workerForkCount() via the dependency-free ar-db-forks-default.ts (the config
// is loaded before any workspace package is built, so it cannot import the
// activesupport-backed module directly); only the host-core reading differs.
const _hostForkCap = Math.max(os.availableParallelism() - 1, 1);
const TEST_FORKS = resolveForkCount(process.env, _hostForkCap);

const alias = {
  "@blazetrails/activemodel/testing/lint": path.resolve(
    __dirname,
    "packages/activemodel/lib/lint.ts",
  ),
  "@blazetrails/activemodel/validations": path.resolve(
    __dirname,
    "packages/activemodel/lib/validations.ts",
  ),
  "@blazetrails/activemodel/locale/en": path.resolve(
    __dirname,
    "packages/activemodel/lib/locale/en.ts",
  ),
  "@blazetrails/activesupport/core-ext/numeric/bytes": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/numeric/bytes.ts",
  ),
  "@blazetrails/activesupport/core-ext/array/conversions": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/array/conversions.ts",
  ),
  "@blazetrails/activesupport/core-ext/tse/util": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/tse/util.ts",
  ),
  "@blazetrails/activesupport/hash-utils": path.resolve(
    __dirname,
    "packages/activesupport/lib/hash-utils.ts",
  ),
  "@blazetrails/activesupport/json/encoding": path.resolve(
    __dirname,
    "packages/activesupport/lib/json/encoding.ts",
  ),
  "@blazetrails/activesupport/ordered-hash": path.resolve(
    __dirname,
    "packages/activesupport/lib/ordered-hash.ts",
  ),
  "@blazetrails/activesupport/message-verifier": path.resolve(
    __dirname,
    "packages/activesupport/lib/message-verifier.ts",
  ),
  "@blazetrails/activesupport/messages/codec": path.resolve(
    __dirname,
    "packages/activesupport/lib/messages/codec.ts",
  ),
  "@blazetrails/activesupport/messages/metadata": path.resolve(
    __dirname,
    "packages/activesupport/lib/messages/metadata.ts",
  ),
  "@blazetrails/activesupport/messages/rotation-configuration": path.resolve(
    __dirname,
    "packages/activesupport/lib/messages/rotation-configuration.ts",
  ),
  "@blazetrails/activesupport/messages/serializer-with-fallback": path.resolve(
    __dirname,
    "packages/activesupport/lib/messages/serializer-with-fallback.ts",
  ),
  "@blazetrails/activesupport/message-encryptor": path.resolve(
    __dirname,
    "packages/activesupport/lib/message-encryptor.ts",
  ),
  "@blazetrails/activesupport/core-ext/kernel/reporting": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/kernel/reporting.ts",
  ),
  "@blazetrails/activesupport/core-ext/date/calculations": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/date/calculations.ts",
  ),
  "@blazetrails/activesupport/core-ext/date/conversions": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/date/conversions.ts",
  ),
  "@blazetrails/activesupport/core-ext/string/inflections": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/string/inflections.ts",
  ),
  "@blazetrails/activesupport/core-ext/date-time/calculations": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/date-time/calculations.ts",
  ),
  "@blazetrails/activesupport/core-ext/time/conversions": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/time/conversions.ts",
  ),
  "@blazetrails/activesupport/core-ext/date-time/conversions": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/date-time/conversions.ts",
  ),
  "@blazetrails/activesupport/core-ext/date-and-time/zones": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/date-and-time/zones.ts",
  ),
  "@blazetrails/activesupport/core-ext/hash/slice": path.resolve(
    __dirname,
    "packages/activesupport/lib/core-ext/hash/slice.ts",
  ),
  "@blazetrails/activesupport/temporal": path.resolve(
    __dirname,
    "packages/activesupport/lib/temporal.ts",
  ),
  "@blazetrails/activesupport/key-generator": path.resolve(
    __dirname,
    "packages/activesupport/lib/key-generator.ts",
  ),
  "@blazetrails/activesupport/namespaces": path.resolve(
    __dirname,
    "packages/activesupport/lib/namespaces.ts",
  ),
  "@blazetrails/activesupport/digest": path.resolve(
    __dirname,
    "packages/activesupport/lib/digest.ts",
  ),
  // Above the bare entry: Vite's object alias is a prefix match, so "…/cache"
  // alone would also swallow "…/cache/*".
  "@blazetrails/activesupport/cache/":
    path.resolve(__dirname, "packages/activesupport/lib/cache/") + "/",
  "@blazetrails/activesupport/cache": path.resolve(
    __dirname,
    "packages/activesupport/lib/cache.ts",
  ),
  "@blazetrails/activesupport/configuration-file": path.resolve(
    __dirname,
    "packages/activesupport/lib/configuration-file.ts",
  ),
  "@blazetrails/activesupport/glob": path.resolve(__dirname, "packages/activesupport/lib/glob.ts"),
  "@blazetrails/activesupport/rexml/document": path.resolve(
    __dirname,
    "packages/activesupport/lib/rexml/document.ts",
  ),
  "@blazetrails/activesupport/message-pack": path.resolve(
    __dirname,
    "packages/activesupport/lib/message-pack.ts",
  ),
  "@blazetrails/activesupport/test-case": path.resolve(
    __dirname,
    "packages/activesupport/lib/test-case.ts",
  ),
  "@blazetrails/activesupport/log-subscriber/test-helper": path.resolve(
    __dirname,
    "packages/activesupport/lib/log-subscriber/test-helper.ts",
  ),
  "@blazetrails/activesupport/testing/autorun": path.resolve(
    __dirname,
    "packages/activesupport/lib/testing/autorun.ts",
  ),
  "@blazetrails/activesupport/gzip": path.resolve(__dirname, "packages/activesupport/lib/gzip.ts"),
  "@blazetrails/activesupport/encrypted-file": path.resolve(
    __dirname,
    "packages/activesupport/lib/encrypted-file.ts",
  ),
  "@blazetrails/activesupport/testing/temporal-helpers": path.resolve(
    __dirname,
    "packages/activesupport/lib/testing/temporal-helpers.ts",
  ),
  "@blazetrails/activesupport/test/cache/behaviors/":
    path.resolve(__dirname, "packages/activesupport/test/cache/behaviors") + "/",
  "@blazetrails/activesupport/node": path.resolve(__dirname, "packages/activesupport/lib/node.ts"),
  "@blazetrails/activesupport": path.resolve(__dirname, "packages/activesupport/lib/index.ts"),
  "@blazetrails/arel/test": path.resolve(__dirname, "packages/arel/test"),
  "@blazetrails/arel": path.resolve(__dirname, "packages/arel/lib/index.ts"),
  "@blazetrails/activemodel": path.resolve(__dirname, "packages/activemodel/lib/index.ts"),
  "@blazetrails/activerecord/destroy-association-async-job": path.resolve(
    __dirname,
    "packages/activerecord/lib/destroy-association-async-job.ts",
  ),
  "@blazetrails/activerecord/message-pack": path.resolve(
    __dirname,
    "packages/activerecord/lib/message-pack.ts",
  ),
  "@blazetrails/activerecord/tasks": path.resolve(__dirname, "packages/activerecord/lib/tasks"),
  "@blazetrails/activerecord/trailties": path.resolve(
    __dirname,
    "packages/activerecord/lib/trailties",
  ),
  "@blazetrails/activerecord/enum.js": path.resolve(__dirname, "packages/activerecord/lib/enum.ts"),
  "@blazetrails/activerecord/model-schema.js": path.resolve(
    __dirname,
    "packages/activerecord/lib/model-schema.ts",
  ),
  "@blazetrails/activerecord/fixtures.js": path.resolve(
    __dirname,
    "packages/activerecord/lib/fixtures.ts",
  ),
  "@blazetrails/activerecord/connection-adapters/abstract-mysql-adapter.js": path.resolve(
    __dirname,
    "packages/activerecord/lib/connection-adapters/abstract-mysql-adapter.ts",
  ),
  "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js": path.resolve(
    __dirname,
    "packages/activerecord/lib/connection-adapters/sqlite3-adapter.ts",
  ),
  "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js": path.resolve(
    __dirname,
    "packages/activerecord/lib/connection-adapters/postgresql-adapter.ts",
  ),
  "@blazetrails/activerecord/adapters/postgresql-adapter.js": path.resolve(
    __dirname,
    "packages/activerecord/lib/adapters/postgresql-adapter.ts",
  ),
  "@blazetrails/activerecord/adapters/mysql2-adapter.js": path.resolve(
    __dirname,
    "packages/activerecord/lib/adapters/mysql2-adapter.ts",
  ),
  "@blazetrails/activerecord/fixtures": path.resolve(
    __dirname,
    "packages/activerecord/lib/fixtures.ts",
  ),
  "@blazetrails/activerecord/active-record": path.resolve(
    __dirname,
    "packages/activerecord/lib/active-record.ts",
  ),
  "@blazetrails/activerecord/test-databases": path.resolve(
    __dirname,
    "packages/activerecord/lib/test-databases.ts",
  ),
  "@blazetrails/activerecord/test-fixtures": path.resolve(
    __dirname,
    "packages/activerecord/lib/test-fixtures.ts",
  ),
  "@blazetrails/activerecord/testing/query-assertions": path.resolve(
    __dirname,
    "packages/activerecord/lib/testing/query-assertions.ts",
  ),
  "@blazetrails/activerecord/coders/json": path.resolve(
    __dirname,
    "packages/activerecord/lib/coders/json.ts",
  ),
  "@blazetrails/activerecord/schema.js": path.resolve(
    __dirname,
    "packages/activerecord/lib/schema.ts",
  ),
  "@blazetrails/activerecord/schema-dumper.js": path.resolve(
    __dirname,
    "packages/activerecord/lib/schema-dumper.ts",
  ),
  "@blazetrails/activerecord/migration": path.resolve(
    __dirname,
    "packages/activerecord/lib/migration.ts",
  ),
  "@blazetrails/activerecord/sqlite-adapter": path.resolve(
    __dirname,
    "packages/activerecord/lib/sqlite-adapter.ts",
  ),
  "@blazetrails/activerecord/encryption/extended-deterministic-queries": path.resolve(
    __dirname,
    "packages/activerecord/lib/encryption/extended-deterministic-queries.ts",
  ),
  "@blazetrails/activerecord/encryption/message-pack-message-serializer": path.resolve(
    __dirname,
    "packages/activerecord/lib/encryption/message-pack-message-serializer.ts",
  ),
  "@blazetrails/activerecord/encryption": path.resolve(
    __dirname,
    "packages/activerecord/lib/encryption/index.ts",
  ),
  "@blazetrails/activerecord/connection-adapters/":
    path.resolve(__dirname, "packages/activerecord/lib/connection-adapters") + "/",
  "@blazetrails/activerecord/type/":
    path.resolve(__dirname, "packages/activerecord/lib/type") + "/",
  "@blazetrails/activerecord-cli/ts-plugin": path.resolve(
    __dirname,
    "packages/activerecord-cli/lib/ts-plugin.ts",
  ),
  "@blazetrails/activerecord-cli/tsc": path.resolve(
    __dirname,
    "packages/activerecord-cli/lib/tsc-wrapper/index.ts",
  ),
  "@blazetrails/activerecord-cli": path.resolve(
    __dirname,
    "packages/activerecord-cli/lib/index.ts",
  ),
  "@blazetrails/activerecord": path.resolve(__dirname, "packages/activerecord/lib/index.ts"),
  "@blazetrails/dalli/": path.resolve(__dirname, "packages/dalli/lib") + "/",
  "@blazetrails/dalli": path.resolve(__dirname, "packages/dalli/lib/index.ts"),
  "@blazetrails/rack-cache/": path.resolve(__dirname, "packages/rack-cache/lib") + "/",
  "@blazetrails/rack-cache": path.resolve(__dirname, "packages/rack-cache/lib/index.ts"),
  "@blazetrails/redis-client/": path.resolve(__dirname, "packages/redis-client/lib") + "/",
  "@blazetrails/redis-client": path.resolve(__dirname, "packages/redis-client/lib/index.ts"),
  "@blazetrails/redis/": path.resolve(__dirname, "packages/redis/lib") + "/",
  "@blazetrails/redis": path.resolve(__dirname, "packages/redis/lib/index.ts"),
  "@blazetrails/rack-attack/": path.resolve(__dirname, "packages/rack-attack/lib") + "/",
  "@blazetrails/rack-attack": path.resolve(__dirname, "packages/rack-attack/lib/index.ts"),
  "@blazetrails/rack-contrib/": path.resolve(__dirname, "packages/rack-contrib/lib") + "/",
  "@blazetrails/rack-timeout/": path.resolve(__dirname, "packages/rack-timeout/lib") + "/",
  "@blazetrails/rack-cors/": path.resolve(__dirname, "packages/rack-cors/lib") + "/",
  "@blazetrails/rack-cors": path.resolve(__dirname, "packages/rack-cors/lib/index.ts"),
  "@blazetrails/rack-protection/": path.resolve(__dirname, "packages/rack-protection/lib") + "/",
  "@blazetrails/rack-protection": path.resolve(__dirname, "packages/rack-protection/lib/index.ts"),
  "@blazetrails/rack-proxy/": path.resolve(__dirname, "packages/rack-proxy/lib") + "/",
  "@blazetrails/rack-proxy": path.resolve(__dirname, "packages/rack-proxy/lib/index.ts"),
  "@blazetrails/rack-session/": path.resolve(__dirname, "packages/rack-session/lib") + "/",
  "@blazetrails/rack-session": path.resolve(__dirname, "packages/rack-session/lib/index.ts"),
  "@blazetrails/rack-test/": path.resolve(__dirname, "packages/rack-test/lib") + "/",
  "@blazetrails/rack-test": path.resolve(__dirname, "packages/rack-test/lib/index.ts"),
  "@blazetrails/hashie/": path.resolve(__dirname, "packages/hashie/lib") + "/",
  "@blazetrails/oauth2/": path.resolve(__dirname, "packages/oauth2/lib") + "/",
  "@blazetrails/omniauth-auth0/": path.resolve(__dirname, "packages/omniauth-auth0/lib") + "/",
  "@blazetrails/omniauth-gitlab/": path.resolve(__dirname, "packages/omniauth-gitlab/lib") + "/",
  "@blazetrails/omniauth-google-oauth2/":
    path.resolve(__dirname, "packages/omniauth-google-oauth2/lib") + "/",
  "@blazetrails/omniauth-oauth2/": path.resolve(__dirname, "packages/omniauth-oauth2/lib") + "/",
  "@blazetrails/omniauth-entra-id/":
    path.resolve(__dirname, "packages/omniauth-entra-id/lib") + "/",
  "@blazetrails/omniauth-facebook/":
    path.resolve(__dirname, "packages/omniauth-facebook/lib") + "/",
  "@blazetrails/omniauth-github/": path.resolve(__dirname, "packages/omniauth-github/lib") + "/",
  "@blazetrails/omniauth-openid/": path.resolve(__dirname, "packages/omniauth-openid/lib") + "/",
  "@blazetrails/omniauth-openid-connect/":
    path.resolve(__dirname, "packages/omniauth-openid-connect/lib") + "/",
  "@blazetrails/omniauth-saml/": path.resolve(__dirname, "packages/omniauth-saml/lib") + "/",
  "@blazetrails/omniauth-rails-csrf-protection/":
    path.resolve(__dirname, "packages/omniauth-rails-csrf-protection/lib") + "/",
  "@blazetrails/omniauth/": path.resolve(__dirname, "packages/omniauth/lib") + "/",
  "@blazetrails/warden/": path.resolve(__dirname, "packages/warden/lib") + "/",
  "@blazetrails/warden": path.resolve(__dirname, "packages/warden/lib/index.ts"),
  "@blazetrails/controller-testing/":
    path.resolve(__dirname, "packages/controller-testing/lib") + "/",
  "@blazetrails/controller-testing": path.resolve(
    __dirname,
    "packages/controller-testing/lib/index.ts",
  ),
  "@blazetrails/pundit/": path.resolve(__dirname, "packages/pundit/lib") + "/",
  "@blazetrails/rotp/": path.resolve(__dirname, "packages/rotp/lib") + "/",
  "@blazetrails/flipper/": path.resolve(__dirname, "packages/flipper/lib") + "/",
  "@blazetrails/state-machines/": path.resolve(__dirname, "packages/state-machines/lib") + "/",
  "@blazetrails/state-machines-activemodel/":
    path.resolve(__dirname, "packages/state-machines-activemodel/lib") + "/",
  "@blazetrails/state-machines-activerecord/":
    path.resolve(__dirname, "packages/state-machines-activerecord/lib") + "/",
  "@blazetrails/state-machines-audit-trail/":
    path.resolve(__dirname, "packages/state-machines-audit-trail/lib") + "/",
  "@blazetrails/state-machines-diagram/":
    path.resolve(__dirname, "packages/state-machines-diagram/lib") + "/",
  "@blazetrails/state-machines-graphviz/":
    path.resolve(__dirname, "packages/state-machines-graphviz/lib") + "/",
  "@blazetrails/sanitize/": path.resolve(__dirname, "packages/sanitize/lib") + "/",
  "@blazetrails/responders/": path.resolve(__dirname, "packages/responders/lib") + "/",
  "@blazetrails/responders": path.resolve(__dirname, "packages/responders/lib/index.ts"),
  "@blazetrails/rackup/": path.resolve(__dirname, "packages/rackup/lib") + "/",
  "@blazetrails/rackup": path.resolve(__dirname, "packages/rackup/lib/index.ts"),
  "@blazetrails/rack": path.resolve(__dirname, "packages/rack/lib/index.ts"),
  "@blazetrails/actionview/": path.resolve(__dirname, "packages/actionview/lib") + "/",
  "@blazetrails/actionview": path.resolve(__dirname, "packages/actionview/lib/index.ts"),
  "@blazetrails/tse-compiler": path.resolve(__dirname, "packages/tse-compiler/lib/index.ts"),
  "@blazetrails/actionpack/system-testing": path.resolve(
    __dirname,
    "packages/actionpack/lib/system-testing.ts",
  ),
  "@blazetrails/actionpack/action-dispatch/http/rack-cache": path.resolve(
    __dirname,
    "packages/actionpack/lib/action-dispatch/http/rack-cache.ts",
  ),
  "@blazetrails/actionpack/testing": path.resolve(__dirname, "packages/actionpack/lib/testing.ts"),
  "@blazetrails/actionpack/action-controller/api/api-rendering": path.resolve(
    __dirname,
    "packages/actionpack/lib/action-controller/api/api-rendering.ts",
  ),
  "@blazetrails/actionpack/abstract-controller/helpers": path.resolve(
    __dirname,
    "packages/actionpack/lib/abstract-controller/helpers.ts",
  ),
  "@blazetrails/actionpack/action-dispatch": path.resolve(
    __dirname,
    "packages/actionpack/lib/action-dispatch.ts",
  ),
  "@blazetrails/actionpack": path.resolve(__dirname, "packages/actionpack/lib/index.ts"),
  "@blazetrails/globalid/signed-global-id": path.resolve(
    __dirname,
    "packages/globalid/lib/signed-global-id.ts",
  ),
  "@blazetrails/globalid": path.resolve(__dirname, "packages/globalid/lib/index.ts"),
  "@blazetrails/activejob/": path.resolve(__dirname, "packages/activejob/lib") + "/",
  "@blazetrails/activejob": path.resolve(__dirname, "packages/activejob/lib/index.ts"),
  "@blazetrails/actionmailer/": path.resolve(__dirname, "packages/actionmailer/lib") + "/",
  "@blazetrails/actionmailer": path.resolve(__dirname, "packages/actionmailer/lib/index.ts"),
  "@blazetrails/actioncable/test/support/":
    path.resolve(__dirname, "packages/actioncable/test/support") + "/",
  "@blazetrails/actioncable/": path.resolve(__dirname, "packages/actioncable/lib") + "/",
  "@blazetrails/actioncable": path.resolve(__dirname, "packages/actioncable/lib/index.ts"),
  "@blazetrails/solid-cable/": path.resolve(__dirname, "packages/solid-cable/lib") + "/",
  "@blazetrails/solid-cable": path.resolve(__dirname, "packages/solid-cable/lib/index.ts"),
  "@blazetrails/solid-cache/": path.resolve(__dirname, "packages/solid-cache/lib") + "/",
  "@blazetrails/solid-cache": path.resolve(__dirname, "packages/solid-cache/lib/index.ts"),
  "@blazetrails/activestorage/testing/fixture-set": path.resolve(
    __dirname,
    "packages/activestorage/lib/fixture-set.ts",
  ),
  "@blazetrails/activestorage/test-helpers/":
    path.resolve(__dirname, "packages/activestorage/test/support") + "/",
  "@blazetrails/activestorage/": path.resolve(__dirname, "packages/activestorage/lib") + "/",
  "@blazetrails/activestorage": path.resolve(__dirname, "packages/activestorage/lib/index.ts"),
  "@blazetrails/actionmailbox/": path.resolve(__dirname, "packages/actionmailbox/lib") + "/",
  "@blazetrails/actionmailbox": path.resolve(__dirname, "packages/actionmailbox/lib/index.ts"),
  "@blazetrails/actiontext/": path.resolve(__dirname, "packages/actiontext/lib") + "/",
  "@blazetrails/actiontext": path.resolve(__dirname, "packages/actiontext/lib/index.ts"),
  "@blazetrails/stimulus/": path.resolve(__dirname, "packages/stimulus/lib") + "/",
  "@blazetrails/stimulus": path.resolve(__dirname, "packages/stimulus/lib/index.ts"),
  "@blazetrails/turbo/": path.resolve(__dirname, "packages/turbo/lib") + "/",
  "@blazetrails/solid-queue/": path.resolve(__dirname, "packages/solid-queue/lib") + "/",
  "@blazetrails/solid-queue": path.resolve(__dirname, "packages/solid-queue/lib/index.ts"),
  "@blazetrails/trails-tsc/ts-plugin": path.resolve(
    __dirname,
    "packages/trails-tsc/lib/lsp-plugin.ts",
  ),
  "@blazetrails/trails-tsc/": path.resolve(__dirname, "packages/trails-tsc/lib") + "/",
  "@blazetrails/trails-tsc": path.resolve(__dirname, "packages/trails-tsc/lib/index.ts"),
  "@blazetrails/tsc-core": path.resolve(__dirname, "packages/tsc-core/lib/index.ts"),
  "@blazetrails/trailties/code-statistics": path.resolve(
    __dirname,
    "packages/trailties/lib/code-statistics.ts",
  ),
  "@blazetrails/trailties/all": path.resolve(__dirname, "packages/trailties/lib/all.ts"),
  "@blazetrails/trailties/test-help": path.resolve(
    __dirname,
    "packages/trailties/lib/test-help.ts",
  ),
  "@blazetrails/trailties/trailties/":
    path.resolve(__dirname, "packages/trailties/lib/trailties") + "/",
  "@blazetrails/trailties/rack/logger": path.resolve(
    __dirname,
    "packages/trailties/lib/rack/logger.ts",
  ),
  "@blazetrails/trailties/engine": path.resolve(__dirname, "packages/trailties/lib/engine.ts"),
  "@blazetrails/trailties/health-controller": path.resolve(
    __dirname,
    "packages/trailties/lib/health-controller.ts",
  ),
  "@blazetrails/trailties/generators/test-case": path.resolve(
    __dirname,
    "packages/trailties/lib/generators/test-case.ts",
  ),
  "@blazetrails/trailties/generators/active-record": path.resolve(
    __dirname,
    "packages/trailties/lib/generators/active-record.ts",
  ),
  "@blazetrails/trailties/generators": path.resolve(
    __dirname,
    "packages/trailties/lib/generators/index.ts",
  ),
  "@blazetrails/trailties/test-unit/trailtie": path.resolve(
    __dirname,
    "packages/trailties/lib/test-unit/trailtie.ts",
  ),
  "@blazetrails/trailties/trailtie/configuration": path.resolve(
    __dirname,
    "packages/trailties/lib/trailtie/configuration.ts",
  ),
  "@blazetrails/trailties/trailtie": path.resolve(__dirname, "packages/trailties/lib/trailtie.ts"),
  "@blazetrails/ruby-compat/": path.resolve(__dirname, "packages/ruby-compat/lib") + "/",
  "@blazetrails/ruby-compat": path.resolve(__dirname, "packages/ruby-compat/lib/index.ts"),
  "@blazetrails/bcrypt": path.resolve(__dirname, "packages/bcrypt/lib/index.ts"),
  "@blazetrails/vitest-matchers/i18n-spec": path.resolve(
    __dirname,
    "packages/vitest-matchers/lib/i18n-spec/index.ts",
  ),
  "@blazetrails/vitest-matchers/state-machines-rspec": path.resolve(
    __dirname,
    "packages/vitest-matchers/lib/state-machines-rspec/index.ts",
  ),
  "@blazetrails/vitest-matchers/setup": path.resolve(
    __dirname,
    "packages/vitest-matchers/lib/setup.ts",
  ),
  "@blazetrails/vitest-matchers": path.resolve(__dirname, "packages/vitest-matchers/lib/index.ts"),
  "@blazetrails/date": path.resolve(__dirname, "packages/date/lib/index.ts"),
  "@blazetrails/cbor": path.resolve(__dirname, "packages/cbor/lib/index.ts"),
  "@blazetrails/android-key-attestation": path.resolve(
    __dirname,
    "packages/android-key-attestation/lib/index.ts",
  ),
  "@blazetrails/tpm-key-attestation/":
    path.resolve(__dirname, "packages/tpm-key-attestation/lib") + "/",
  "@blazetrails/tpm-key-attestation": path.resolve(
    __dirname,
    "packages/tpm-key-attestation/lib/index.ts",
  ),
  "@blazetrails/webauthn/": path.resolve(__dirname, "packages/webauthn/lib") + "/",
  "@blazetrails/webauthn": path.resolve(__dirname, "packages/webauthn/lib/index.ts"),
  "@blazetrails/msgpack": path.resolve(__dirname, "packages/msgpack/lib/index.ts"),
  "@blazetrails/pg": path.resolve(__dirname, "packages/pg/lib/index.ts"),
  "@blazetrails/mysql2": path.resolve(__dirname, "packages/mysql2/lib/index.ts"),
  "@blazetrails/sqlite3/engine/better-sqlite3": path.resolve(
    __dirname,
    "packages/sqlite3/lib/engine/better-sqlite3.ts",
  ),
  "@blazetrails/sqlite3/engine/libsql": path.resolve(
    __dirname,
    "packages/sqlite3/lib/engine/libsql.ts",
  ),
  "@blazetrails/sqlite3/engine/bun-sqlite": path.resolve(
    __dirname,
    "packages/sqlite3/lib/engine/bun-sqlite.ts",
  ),
  "@blazetrails/sqlite3/engine/node-sqlite": path.resolve(
    __dirname,
    "packages/sqlite3/lib/engine/node-sqlite.ts",
  ),
  "@blazetrails/sqlite3/engine/expo-sqlite": path.resolve(
    __dirname,
    "packages/sqlite3/lib/engine/expo-sqlite.ts",
  ),
  "@blazetrails/sqlite3": path.resolve(__dirname, "packages/sqlite3/lib/index.ts"),
  "@blazetrails/mail/": path.resolve(__dirname, "packages/mail/lib") + "/",
  "@blazetrails/mail": path.resolve(__dirname, "packages/mail/lib/index.ts"),
  "@blazetrails/thor/": path.resolve(__dirname, "packages/thor/lib") + "/",
  "@blazetrails/did-you-mean": path.resolve(__dirname, "packages/did-you-mean/lib/index.ts"),
  "@blazetrails/i18n": path.resolve(__dirname, "packages/i18n/lib/index.ts"),
  "@blazetrails/builder": path.resolve(__dirname, "packages/builder/lib/builder.ts"),
  "@blazetrails/jbuilder/": path.resolve(__dirname, "packages/jbuilder/lib") + "/",
  "@blazetrails/lexxy/": path.resolve(__dirname, "packages/lexxy/lib") + "/",
  "@blazetrails/useragent/": path.resolve(__dirname, "packages/useragent/lib") + "/",
  "@blazetrails/jwt/": path.resolve(__dirname, "packages/jwt/lib") + "/",
  "@blazetrails/web-push/": path.resolve(__dirname, "packages/web-push/lib") + "/",
  "@blazetrails/autolink/": path.resolve(__dirname, "packages/autolink/lib") + "/",
  "@blazetrails/addressable/": path.resolve(__dirname, "packages/addressable/lib") + "/",
  "@blazetrails/orm-adapter/": path.resolve(__dirname, "packages/orm-adapter/lib") + "/",
  "@blazetrails/devise-i18n/": path.resolve(__dirname, "packages/devise-i18n/lib") + "/",
  "@blazetrails/trails-i18n/": path.resolve(__dirname, "packages/trails-i18n/lib") + "/",
  "@blazetrails/devise-passwordless/":
    path.resolve(__dirname, "packages/devise-passwordless/lib") + "/",
  "@blazetrails/devise/": path.resolve(__dirname, "packages/devise/lib") + "/",
  "@blazetrails/devise-invitable/": path.resolve(__dirname, "packages/devise-invitable/lib") + "/",
  "@blazetrails/devise-security/": path.resolve(__dirname, "packages/devise-security/lib") + "/",
  "@blazetrails/devise-two-factor/":
    path.resolve(__dirname, "packages/devise-two-factor/lib") + "/",
  "@blazetrails/devise-webauthn/": path.resolve(__dirname, "packages/devise-webauthn/lib") + "/",
  "@blazetrails/aasm/": path.resolve(__dirname, "packages/aasm/lib") + "/",
  "@blazetrails/discard/": path.resolve(__dirname, "packages/discard/lib") + "/",
  "@blazetrails/paper-trail/": path.resolve(__dirname, "packages/paper-trail/lib") + "/",
  "@blazetrails/strong-migrations/":
    path.resolve(__dirname, "packages/strong-migrations/lib") + "/",
  "@blazetrails/email-validator/": path.resolve(__dirname, "packages/email-validator/lib") + "/",
  "@blazetrails/pagy/": path.resolve(__dirname, "packages/pagy/lib") + "/",
  "@blazetrails/inertia/testing/vitest": path.resolve(__dirname, "packages/inertia/lib/rspec.ts"),
  "@blazetrails/inertia/": path.resolve(__dirname, "packages/inertia/lib") + "/",
  "@blazetrails/kaminari/": path.resolve(__dirname, "packages/kaminari/lib") + "/",
  "@blazetrails/geared-pagination/":
    path.resolve(__dirname, "packages/geared-pagination/lib") + "/",
  "@blazetrails/chunky-png/": path.resolve(__dirname, "packages/chunky-png/lib") + "/",
  "@blazetrails/rqrcode-core/": path.resolve(__dirname, "packages/rqrcode-core/lib") + "/",
  "@blazetrails/rqrcode/": path.resolve(__dirname, "packages/rqrcode/lib") + "/",
  "@blazetrails/dotenv/": path.resolve(__dirname, "packages/dotenv/lib") + "/",
  "@blazetrails/lograge/": path.resolve(__dirname, "packages/lograge/lib") + "/",
  "@blazetrails/ember-cli-trails/": path.resolve(__dirname, "packages/ember-cli-trails/lib") + "/",
  "@blazetrails/letter-opener/letter-opener-web": path.resolve(
    __dirname,
    "packages/letter-opener/lib/letter-opener-web/index.ts",
  ),
  "@blazetrails/letter-opener/": path.resolve(__dirname, "packages/letter-opener/lib") + "/",
  "@blazetrails/kredis/": path.resolve(__dirname, "examples/chat/packages/kredis/lib") + "/",
  "@blazetrails/platform-agent/":
    path.resolve(__dirname, "examples/chat/packages/platform-agent/lib") + "/",
  "@blazetrails/surfguard/": path.resolve(__dirname, "examples/chat/packages/surfguard/lib") + "/",
  "@blazetrails/marcel/magic": path.resolve(__dirname, "packages/marcel/lib/magic.ts"),
  "@blazetrails/marcel": path.resolve(__dirname, "packages/marcel/lib/marcel.ts"),
  "@blazetrails/listen": path.resolve(__dirname, "packages/listen/lib/listen.ts"),
  "@blazetrails/mini-mime": path.resolve(__dirname, "packages/mini-mime/lib/mini-mime.ts"),
  "@blazetrails/net-smtp": path.resolve(__dirname, "packages/net-smtp/lib/smtp.ts"),
  "@blazetrails/rake": path.resolve(__dirname, "packages/rake/lib/rake.ts"),
  "@blazetrails/mini-magick/": path.resolve(__dirname, "packages/mini-magick/lib") + "/",
  "@blazetrails/image-processing/": path.resolve(__dirname, "packages/image-processing/lib") + "/",
  "@blazetrails/chronic": path.resolve(__dirname, "packages/chronic/lib/chronic.ts"),
  "@blazetrails/tzinfo/data/all": path.resolve(
    __dirname,
    "packages/tzinfo/dist/tzinfo-data/load-path.js",
  ),
  "@blazetrails/tzinfo": path.resolve(__dirname, "packages/tzinfo/lib/index.ts"),
  "@blazetrails/et-orbi": path.resolve(__dirname, "packages/et-orbi/lib/et-orbi.ts"),
  "@blazetrails/raabro": path.resolve(__dirname, "packages/raabro/lib/raabro.ts"),
  "@blazetrails/connection-pool/": path.resolve(__dirname, "packages/connection-pool/lib") + "/",
  "@blazetrails/zeitwerk": path.resolve(__dirname, "packages/zeitwerk/lib/zeitwerk.ts"),
  "@blazetrails/vite-assets/": path.resolve(__dirname, "packages/vite-assets/lib") + "/",
  "@blazetrails/vite-assets": path.resolve(__dirname, "packages/vite-assets/lib/index.ts"),
  "@blazetrails/vite-plugin-trails": path.resolve(
    __dirname,
    "packages/vite-plugin-trails/lib/index.ts",
  ),
  "@blazetrails/vite-trails/": path.resolve(__dirname, "packages/vite-trails/lib") + "/",
  "@blazetrails/vite-trails": path.resolve(__dirname, "packages/vite-trails/lib/index.ts"),
  "@blazetrails/fugit": path.resolve(__dirname, "packages/fugit/lib/fugit.ts"),
  "@blazetrails/libxml": path.resolve(__dirname, "packages/libxml/lib/libxml-ruby.ts"),
  "@blazetrails/nokogiri": path.resolve(__dirname, "packages/nokogiri/lib/index.ts"),
  "@blazetrails/crass": path.resolve(__dirname, "packages/crass/lib/crass.ts"),
  "@blazetrails/html-sanitizer": path.resolve(__dirname, "packages/html-sanitizer/lib/index.ts"),
};

// Reporting-only code-coverage config (v8 provider — no instrumentation step,
// faster than istanbul). Wired into the non-blocking `Coverage` CI job, which
// passes `--coverage`; untested files matching `coverage.include` count in the
// denominator. No `thresholds` key is set, so coverage NEVER fails the build.
//
// activerecord / activerecord-cli are excluded from the light-package baseline:
// their suite forks 6 workers and dominates CI time. AR coverage is collected
// separately on the sqlite lane only (story ar-sqlite-lane-coverage-reporting,
// RFC 0028) by setting AR_COVERAGE=1, which flips the include/exclude below to
// scope coverage to activerecord source. Keeping it env-gated means the light
// `coverage` job's baseline stays honest (it never counts AR
// source at 0%, and the AR run never counts the light packages at 0%).
// website is excluded (built, not unit-tested here).
const AR_COVERAGE = process.env.AR_COVERAGE === "1";
// activerecord-cli coverage runs in its own non-blocking job (story
// ar-cli-coverage-reporting, RFC 0028), separate from the AR_COVERAGE run so a
// second vitest invocation against the shared ./coverage dir can't clobber the
// activerecord report. AR_CLI_COVERAGE=1 scopes the include/denominator to
// activerecord-cli source, mirroring the AR_COVERAGE flip so its
// baseline stays honest (no cross-package 0% skew).
const AR_CLI_COVERAGE = process.env.AR_CLI_COVERAGE === "1";
// trails-tsc coverage runs in its own isolated CI job (story
// trails-tsc-coverage-isolation, RFC 0028). Its watcher/build tests spawn
// subprocesses that trip vitest's worker-RPC `onTaskUpdate` timeout under
// load, aborting the run and writing NO report. Run alone (its own job, one
// fork via TRAILS_TEST_FORKS=1), a timeout can only void trails-tsc's own
// numbers, never the shared non-AR baseline. TRAILS_TSC_COVERAGE=1 scopes the
// include/denominator to trails-tsc source, mirroring the AR_COVERAGE flip so
// each isolated run's baseline stays honest (no cross-package
// 0% skew).
const TRAILS_TSC_COVERAGE = process.env.TRAILS_TSC_COVERAGE === "1";
const COVERAGE_INCLUDE = AR_COVERAGE
  ? ["packages/activerecord/lib/**/*.ts", "packages/activerecord/lib/**/*.mts"]
  : AR_CLI_COVERAGE
    ? ["packages/activerecord-cli/lib/**/*.ts", "packages/activerecord-cli/lib/**/*.mts"]
    : TRAILS_TSC_COVERAGE
      ? [
          "packages/trails-tsc/lib/**/*.ts",
          "packages/trails-tsc/lib/**/*.mts",
          "packages/tsc-core/lib/**/*.ts",
        ]
      : ["packages/*/lib/**/*.ts", "packages/*/lib/**/*.mts", "examples/*/packages/*/lib/**/*.ts"];
const COVERAGE_EXCLUDE = [
  "packages/parity/**",
  "**/*.test.ts",
  "**/*.test.mts",
  "**/*.d.ts",
  "**/dist/**",
  "**/__snapshots__/**",
  "**/test-helpers/**",
  "**/test-support/**",
  "**/*.config.ts",
  "packages/website/**",
  // The AR run scopes COVERAGE_INCLUDE to activerecord; the AR_CLI run scopes it
  // to activerecord-cli; the light baseline run excludes both (the 6-fork AR
  // suite dominates CI time and isn't run there). Each run excludes the sibling
  // package so its denominator never counts it at 0%.
  ...(AR_COVERAGE ? ["packages/activerecord-cli/**"] : []),
  ...(AR_CLI_COVERAGE ? ["packages/activerecord/**"] : []),
  ...(!AR_COVERAGE && !AR_CLI_COVERAGE
    ? ["packages/activerecord/**", "packages/activerecord-cli/**"]
    : []),
  // trails-tsc is covered only in its own isolated job (TRAILS_TSC_COVERAGE=1);
  // in every other run its subprocess-spawning watcher/build tests aren't
  // executed, so exclude its source so coverage doesn't count it at 0%
  // and skew the baseline.
  ...(TRAILS_TSC_COVERAGE ? [] : ["packages/trails-tsc/**", "packages/tsc-core/**"]),
  "packages/*/dx-tests/**",
];

const aliasEntries = [
  {
    find: /^@blazetrails\/activesupport\/testing\/(.+)$/,
    replacement: path.resolve(__dirname, "packages/activesupport/lib/testing") + "/$1.ts",
  },
  {
    find: /^@blazetrails\/image-processing$/,
    replacement: path.resolve(__dirname, "packages/image-processing/lib/image-processing.ts"),
  },
  {
    find: /^@blazetrails\/mini-magick$/,
    replacement: path.resolve(__dirname, "packages/mini-magick/lib/mini-magick.ts"),
  },
  {
    find: /^@blazetrails\/jbuilder$/,
    replacement: path.resolve(__dirname, "packages/jbuilder/lib/jbuilder.ts"),
  },
  {
    find: /^@blazetrails\/connection-pool$/,
    replacement: path.resolve(__dirname, "packages/connection-pool/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/useragent$/,
    replacement: path.resolve(__dirname, "packages/useragent/lib/user-agent.ts"),
  },
  {
    find: /^@blazetrails\/lexxy$/,
    replacement: path.resolve(__dirname, "packages/lexxy/lib/lexxy.ts"),
  },
  {
    find: /^@blazetrails\/orm-adapter$/,
    replacement: path.resolve(__dirname, "packages/orm-adapter/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/hashie$/,
    replacement: path.resolve(__dirname, "packages/hashie/lib/hashie.ts"),
  },
  {
    find: /^@blazetrails\/rack-contrib$/,
    replacement: path.resolve(__dirname, "packages/rack-contrib/lib/contrib.ts"),
  },
  {
    find: /^@blazetrails\/rack-timeout$/,
    replacement: path.resolve(__dirname, "packages/rack-timeout/lib/rack-timeout.ts"),
  },
  {
    find: /^@blazetrails\/turbo$/,
    replacement: path.resolve(__dirname, "packages/turbo/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/oauth2$/,
    replacement: path.resolve(__dirname, "packages/oauth2/lib/oauth2.ts"),
  },
  {
    find: /^@blazetrails\/omniauth$/,
    replacement: path.resolve(__dirname, "packages/omniauth/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/omniauth-auth0$/,
    replacement: path.resolve(__dirname, "packages/omniauth-auth0/lib/omniauth-auth0.ts"),
  },
  {
    find: /^@blazetrails\/omniauth-gitlab$/,
    replacement: path.resolve(__dirname, "packages/omniauth-gitlab/lib/omniauth-gitlab.ts"),
  },
  {
    find: /^@blazetrails\/omniauth-google-oauth2$/,
    replacement: path.resolve(
      __dirname,
      "packages/omniauth-google-oauth2/lib/omniauth-google-oauth2.ts",
    ),
  },
  {
    find: /^@blazetrails\/omniauth-oauth2$/,
    replacement: path.resolve(__dirname, "packages/omniauth-oauth2/lib/omniauth-oauth2.ts"),
  },
  {
    find: /^@blazetrails\/omniauth-entra-id$/,
    replacement: path.resolve(__dirname, "packages/omniauth-entra-id/lib/omniauth-entra-id.ts"),
  },
  {
    find: /^@blazetrails\/omniauth-facebook$/,
    replacement: path.resolve(__dirname, "packages/omniauth-facebook/lib/omniauth-facebook.ts"),
  },
  {
    find: /^@blazetrails\/omniauth-github$/,
    replacement: path.resolve(__dirname, "packages/omniauth-github/lib/omniauth-github.ts"),
  },
  {
    find: /^@blazetrails\/omniauth-openid$/,
    replacement: path.resolve(__dirname, "packages/omniauth-openid/lib/omniauth-openid.ts"),
  },
  {
    find: /^@blazetrails\/omniauth-openid-connect$/,
    replacement: path.resolve(
      __dirname,
      "packages/omniauth-openid-connect/lib/omniauth-openid-connect.ts",
    ),
  },
  {
    find: /^@blazetrails\/omniauth-saml$/,
    replacement: path.resolve(__dirname, "packages/omniauth-saml/lib/omniauth-saml.ts"),
  },
  {
    find: /^@blazetrails\/omniauth-rails-csrf-protection$/,
    replacement: path.resolve(
      __dirname,
      "packages/omniauth-rails-csrf-protection/lib/trails-csrf-protection.ts",
    ),
  },
  {
    find: /^@blazetrails\/devise-i18n$/,
    replacement: path.resolve(__dirname, "packages/devise-i18n/lib/devise-i18n.ts"),
  },
  {
    find: /^@blazetrails\/trails-i18n$/,
    replacement: path.resolve(__dirname, "packages/trails-i18n/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/devise-passwordless$/,
    replacement: path.resolve(__dirname, "packages/devise-passwordless/lib/passwordless.ts"),
  },
  {
    find: /^@blazetrails\/devise$/,
    replacement: path.resolve(__dirname, "packages/devise/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/devise-invitable$/,
    replacement: path.resolve(__dirname, "packages/devise-invitable/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/strong-migrations$/,
    replacement: path.resolve(__dirname, "packages/strong-migrations/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/paper-trail$/,
    replacement: path.resolve(__dirname, "packages/paper-trail/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/paper-trail\/vitest$/,
    replacement: path.resolve(__dirname, "packages/paper-trail/lib/frameworks/vitest.ts"),
  },
  {
    find: /^@blazetrails\/devise-security$/,
    replacement: path.resolve(__dirname, "packages/devise-security/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/devise-two-factor$/,
    replacement: path.resolve(__dirname, "packages/devise-two-factor/lib/devise-two-factor.ts"),
  },
  {
    find: /^@blazetrails\/devise-webauthn$/,
    replacement: path.resolve(__dirname, "packages/devise-webauthn/lib/webauthn.ts"),
  },
  {
    find: /^@blazetrails\/aasm$/,
    replacement: path.resolve(__dirname, "packages/aasm/lib/aasm.ts"),
  },
  {
    find: /^@blazetrails\/discard$/,
    replacement: path.resolve(__dirname, "packages/discard/lib/discard.ts"),
  },
  {
    find: /^@blazetrails\/email-validator$/,
    replacement: path.resolve(__dirname, "packages/email-validator/lib/trails-email-validator.ts"),
  },
  {
    find: /^@blazetrails\/addressable$/,
    replacement: path.resolve(__dirname, "packages/addressable/lib/uri.ts"),
  },
  {
    find: /^@blazetrails\/pagy\/client$/,
    replacement: path.resolve(__dirname, "packages/pagy/client/pagy.ts"),
  },
  {
    find: /^@blazetrails\/pagy$/,
    replacement: path.resolve(__dirname, "packages/pagy/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/inertia$/,
    replacement: path.resolve(__dirname, "packages/inertia/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/kaminari$/,
    replacement: path.resolve(__dirname, "packages/kaminari/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/geared-pagination$/,
    replacement: path.resolve(__dirname, "packages/geared-pagination/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/jwt$/,
    replacement: path.resolve(__dirname, "packages/jwt/lib/jwt.ts"),
  },
  {
    find: /^@blazetrails\/web-push$/,
    replacement: path.resolve(__dirname, "packages/web-push/lib/web-push.ts"),
  },
  {
    find: /^@blazetrails\/chunky-png$/,
    replacement: path.resolve(__dirname, "packages/chunky-png/lib/chunky-png.ts"),
  },
  {
    find: /^@blazetrails\/rqrcode-core$/,
    replacement: path.resolve(__dirname, "packages/rqrcode-core/lib/rqrcode-core.ts"),
  },
  {
    find: /^@blazetrails\/rqrcode$/,
    replacement: path.resolve(__dirname, "packages/rqrcode/lib/rqrcode.ts"),
  },
  {
    find: /^@blazetrails\/ember-cli-trails\/assets$/,
    replacement: path.resolve(__dirname, "packages/ember-cli-trails/lib/assets/index.ts"),
  },
  {
    find: /^@blazetrails\/ember-cli-trails$/,
    replacement: path.resolve(__dirname, "packages/ember-cli-trails/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/letter-opener$/,
    replacement: path.resolve(__dirname, "packages/letter-opener/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/lograge$/,
    replacement: path.resolve(__dirname, "packages/lograge/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/dotenv$/,
    replacement: path.resolve(__dirname, "packages/dotenv/lib/index.ts"),
  },
  {
    find: /^@blazetrails\/pundit$/,
    replacement: path.resolve(__dirname, "packages/pundit/lib/pundit.ts"),
  },
  {
    find: /^@blazetrails\/rotp$/,
    replacement: path.resolve(__dirname, "packages/rotp/lib/rotp.ts"),
  },
  {
    find: /^@blazetrails\/flipper$/,
    replacement: path.resolve(__dirname, "packages/flipper/lib/flipper.ts"),
  },
  {
    find: /^@blazetrails\/state-machines$/,
    replacement: path.resolve(__dirname, "packages/state-machines/lib/state-machines.ts"),
  },
  {
    find: /^@blazetrails\/state-machines-activemodel$/,
    replacement: path.resolve(
      __dirname,
      "packages/state-machines-activemodel/lib/state-machines-activemodel.ts",
    ),
  },
  {
    find: /^@blazetrails\/state-machines-activerecord$/,
    replacement: path.resolve(
      __dirname,
      "packages/state-machines-activerecord/lib/state-machines-activerecord.ts",
    ),
  },
  {
    find: /^@blazetrails\/state-machines-audit-trail$/,
    replacement: path.resolve(__dirname, "packages/state-machines-audit-trail/lib/audit-trail.ts"),
  },
  {
    find: /^@blazetrails\/state-machines-diagram$/,
    replacement: path.resolve(
      __dirname,
      "packages/state-machines-diagram/lib/state-machines-diagram.ts",
    ),
  },
  {
    find: /^@blazetrails\/state-machines-graphviz$/,
    replacement: path.resolve(
      __dirname,
      "packages/state-machines-graphviz/lib/state-machines-graphviz.ts",
    ),
  },
  {
    find: /^@blazetrails\/sanitize$/,
    replacement: path.resolve(__dirname, "packages/sanitize/lib/sanitize.ts"),
  },
  {
    find: /^@blazetrails\/kredis$/,
    replacement: path.resolve(__dirname, "examples/chat/packages/kredis/lib/kredis.ts"),
  },
  {
    find: /^@blazetrails\/platform-agent$/,
    replacement: path.resolve(
      __dirname,
      "examples/chat/packages/platform-agent/lib/platform-agent.ts",
    ),
  },
  {
    find: /^@blazetrails\/autolink$/,
    replacement: path.resolve(__dirname, "packages/autolink/lib/helpers.ts"),
  },
  {
    find: /^@blazetrails\/surfguard$/,
    replacement: path.resolve(__dirname, "examples/chat/packages/surfguard/lib/surfguard.ts"),
  },
  {
    find: /^@blazetrails\/thor$/,
    replacement: path.resolve(__dirname, "packages/thor/lib/thor.ts"),
  },
  {
    find: /^@blazetrails\/trailties$/,
    replacement: path.resolve(__dirname, "packages/trailties/lib/index.ts"),
  },
  ...Object.entries(alias).map(([find, replacement]) => ({ find, replacement })),
];

const otherResolve = {
  alias: [
    ...aliasEntries,
    // A generated app under tmp/ must share the suite's source Trails, not dist's.
    {
      find: /^@blazetrails\/trailties\/(trails|test-unit\/trailtie)$/,
      replacement: path.resolve(__dirname, "packages/trailties/lib") + "/$1.ts",
    },
    {
      find: /^@blazetrails\/trailties$/,
      replacement: path.resolve(__dirname, "packages/trailties/lib/index.ts"),
    },
    {
      find: /^(?:file:\/\/)?.*\/node_modules\/@blazetrails\/(kredis|platform-agent|surfguard)\/dist\/(.+)\.js$/,
      replacement: path.resolve(__dirname, "examples/chat/packages") + "/$1/lib/$2.ts",
    },
    {
      find: /^(?:file:\/\/)?.*\/node_modules\/@blazetrails\/([^/]+)\/dist\/(.+)\.js$/,
      replacement: path.resolve(__dirname, "packages") + "/$1/lib/$2.ts",
    },
    { find: /^eslint$/, replacement: path.resolve(__dirname, "node_modules/eslint/lib/api.js") },
  ],
};

// Arel's suite needs `Arel::Table.engine` set, exactly as Rails' does
// (it runs under activerecord, where the engine is ActiveRecord::Base).
const otherSetupFiles = [
  "./packages/vitest-matchers/lib/setup.ts",
  "./packages/activesupport/lib/testing/autorun.ts",
  "./packages/activesupport/test/support/test-setup-abstract-unit.ts",
  "./packages/arel/test/support/test-setup-engine.ts",
  "./packages/actionview/test/support/setup-compile-template.ts",
  "./packages/ruby-compat/test-setup/class-paths.ts",
  "./packages/nokogiri/test/support/setup-extension.ts",
  "./packages/mail/test/support/setup-unicode-tables.ts",
];

const RUBY_COMPAT_IN_OTHER = ["include", "logger.trails"];

// tzinfo stays in `other`: timestamp.test.ts asserts `toBeInstanceOf(rbCInteger)`
// on a primitive, which holds only once activesupport's Duration seats
// `Symbol.hasInstance` on `rbCNumeric` (packages/activesupport/lib/duration.ts:836).
// Importing it would make tzinfo depend on activesupport, which already depends on
// tzinfo (packages/activesupport/package.json, tsconfig.json references).
/** The redis-client suites that need the servers `packages/redis-client/docker-compose.yml` starts. */
const REDIS_CLIENT_SERVER_TESTS = [
  "packages/redis-client/test/redis-client.test.ts",
  "packages/redis-client/test/sentinel/**",
  "packages/redis-client/test/redis-client/{blocking-call.trails,circuit-breaker,connection,decorator,decorator.trails,middlewares,multi.trails,pooled,ractor,subscriptions}.test.ts",
];

const RUNTIME_PACKAGES = [
  "addressable",
  "android-key-attestation",
  "app-parity",
  "autolink",
  "bcrypt",
  "builder",
  "cbor",
  "chronic",
  "chunky-png",
  "controller-testing",
  "crass",
  "dalli",
  "date",
  "did-you-mean",
  "dotenv",
  "email-validator",
  "globalid",
  "hashie",
  "html-sanitizer",
  "i18n",
  "image-processing",
  "jbuilder",
  "jwt",
  "libxml",
  "listen",
  "marcel",
  "mini-magick",
  "mini-mime",
  "msgpack",
  "net-smtp",
  "oauth2",
  "omniauth",
  "omniauth-entra-id",
  "omniauth-facebook",
  "omniauth-github",
  "omniauth-auth0",
  "omniauth-gitlab",
  "omniauth-google-oauth2",
  "omniauth-oauth2",
  "omniauth-openid",
  "omniauth-openid-connect",
  "omniauth-rails-csrf-protection",
  "omniauth-saml",
  "parity",
  "pg",
  "pundit",
  "rotp",
  "state-machines",
  "state-machines-activemodel",
  "state-machines-diagram",
  "state-machines-graphviz",
  "rack",
  "rack-attack",
  "rack-cache",
  "rack-cors",
  "rack-protection",
  "rack-proxy",
  "rack-session",
  "rack-test",
  "rack-contrib",
  "rack-timeout",
  "rackup",
  "rake",
  "redis",
  "redis-client",
  "responders",
  "rqrcode",
  "rqrcode-core",
  "sanitize",
  "tpm-key-attestation",
  "trails-tsc",
  "tsc-core",
  "tse-compiler",
  "useragent",
  "vitest-matchers",
  "warden",
  "web-push",
  "webauthn",
];
const RUNTIME_GLOB = `packages/{${RUNTIME_PACKAGES.join(",")}}`;

const DALLI_SERVER_TESTS = [
  "packages/dalli/test/integration/**/*.test.ts",
  "packages/dalli/test/benchmark.test.ts",
  "packages/dalli/test/test-instrumentation.test.ts",
  "packages/dalli/test/test-rack-session.test.ts",
];

const VENDOR_EXCLUDE = process.env.OTHER_EXCLUDE?.split(",") ?? [];

const AR_SPLIT = process.env.AR_SPLIT;
const AR_ISOLATED_CASES = [
  // Asserts module defaults that serialized-attribute.test.ts leaks: needs a fresh module graph.
  "packages/activerecord/test/cases/ar-config.trails.test.ts",
  "packages/activerecord/test/cases/connection-adapters/registration.test.ts",
  // Asserts `active_support/message_pack` was never loaded: needs a fresh module graph.
  "packages/activerecord/test/cases/encryption/message-pack-message-serializer.trails.test.ts",
  "packages/activerecord/test/cases/support/drop-all-tables.trails.test.ts",
];

export default defineConfig({
  resolve: { alias: aliasEntries },
  test: {
    globals: true,
    includeTaskLocation: true,
    clearMocks: false,
    fsModuleCache: true,
    maxWorkers: TEST_FORKS,
    isolate: AR_SPLIT !== "cases",
    execArgv: ["--expose-gc"],
    // In the isolated trails-tsc coverage run, the build-views/watch tests are
    // CPU-pegged in tsc under v8 instrumentation long enough to starve vitest's
    // reporter heartbeat, surfacing a `Timeout calling "onTaskUpdate"` worker
    // RPC error as an UNHANDLED error — which fails the run even though every
    // test passes and the coverage report is fully written. Ignore unhandled
    // errors ONLY in this isolated, reporting-only run so the timeout can't
    // redden a job whose sole purpose is to emit numbers. Never set elsewhere:
    // in the shared runs an unhandled error is a real signal.
    // AR_CLI_COVERAGE is included here for the same reason as TRAILS_TSC_COVERAGE:
    // the cli suite's trails-tsc E2E tests spawn tsc subprocesses that, under v8
    // instrumentation, peg a worker long enough to trip the `onTaskUpdate` RPC
    // timeout (an unhandled error) even when every test passes and the report is
    // written. Ignore it ONLY in these isolated, reporting-only runs.
    // AR_COVERAGE is included for the same reason: the full AR sqlite suite under
    // v8 coverage is a ~550s run whose end-of-run report generation pegs
    // the main thread long enough to starve the worker's reporter heartbeat,
    // surfacing the same `onTaskUpdate` RPC timeout as an unhandled error AFTER
    // every test has passed and the coverage summary is written — reddening a
    // job whose sole purpose is to emit numbers. Ignore it ONLY in this isolated,
    // reporting-only run; the gating AR suite (`sqlite-tests`) runs without
    // coverage and keeps unhandled errors as a real signal.
    dangerouslyIgnoreUnhandledErrors: TRAILS_TSC_COVERAGE || AR_CLI_COVERAGE || AR_COVERAGE,
    // Balances `--shard` by ar-shard-durations.json when VITEST_SHARD_DURATIONS is set.
    sequence: { sequencer: DurationSequencer },
    coverage: {
      provider: "v8",
      // text-summary → CI log; json-summary → parsed into the step summary;
      // json + lcov → uploaded as artifacts for external tooling.
      reporter: ["text-summary", "json-summary", "json", "lcov"],
      reportsDirectory: "./coverage",
      include: COVERAGE_INCLUDE,
      exclude: COVERAGE_EXCLUDE,
    },
    projects: [
      {
        // All activerecord tests. Each fork gets its own database (activerecord_unittest_N
        // for PG/MySQL, provisioned via AR_DB_FORKS) so files can run in parallel.
        // SQLite is file-backed too: globalSetup builds one on-disk template and
        // each fork restores it into its own private `.sqlite` clone stamped into
        // AR_TEST_WORKER_DB (see support/sqlite-template.ts).
        resolve: { alias: aliasEntries },
        test: {
          name: "activerecord",
          include:
            AR_SPLIT === "cases"
              ? ["packages/activerecord/test/cases/**/*.test.ts"]
              : [
                  ...(AR_SPLIT === "rest"
                    ? [
                        "packages/activerecord/test/!(cases)/**/*.test.ts",
                        "packages/activerecord/test/*.test.ts",
                        ...AR_ISOLATED_CASES,
                      ]
                    : ["packages/activerecord/test/**/*.test.ts"]),
                  "packages/activerecord/scripts/**/*.test.ts",
                  "packages/solid-queue/test/**/*.test.ts",
                  "packages/solid-cable/test/**/*.test.ts",
                  "packages/solid-cache/test/**/*.test.ts",
                  "packages/geared-pagination/test/**/*.test.ts",
                  "packages/pagy/test/**/*.test.ts",
                  "packages/kaminari/test/**/*.test.ts",
                  "packages/lexxy/test/**/*.test.ts",
                  "packages/orm-adapter/test/**/*.test.ts",
                  "packages/devise/test/**/*.test.ts",
                  "packages/devise-invitable/test/**/*.test.ts",
                  "packages/devise-passwordless/test/**/*.test.ts",
                  "packages/devise-security/test/**/*.test.ts",
                  "packages/devise-two-factor/test/**/*.test.ts",
                  "packages/devise-webauthn/test/**/*.test.ts",
                  "packages/aasm/test/**/*.test.ts",
                  "packages/discard/test/**/*.test.ts",
                  "packages/paper-trail/test/**/*.test.ts",
                  "packages/state-machines-activerecord/test/**/*.test.ts",
                  "packages/state-machines-audit-trail/test/**/*.test.ts",
                  "packages/strong-migrations/test/**/*.test.ts",
                  "packages/activestorage/test/**/*.test.ts",
                  "packages/actionmailbox/test/**/*.test.ts",
                  "packages/actiontext/test/**/*.test.ts",
                  "packages/turbo/test/**/*.test.ts",
                ],
          exclude: [
            ...(AR_SPLIT === "cases" ? AR_ISOLATED_CASES : []),
            ...SHARED_EXCLUDE,
            ...ADAPTER_SPECIFIC_EXCLUDE,
            ...SQLITE_DRIVER_TESTS,
            "packages/solid-cable/test/generators/**",
            "packages/solid-queue/test/generators/**",
            "packages/solid-queue/test/update-generator.test.ts",
            "packages/solid-cache/test/lib/generators/**",
            "packages/actionmailbox/test/generators/**",
            "packages/actiontext/test/generators/**",
            "packages/devise/test/generators/**",
            "packages/devise-invitable/test/generators/**",
            "packages/devise-invitable/test/generators.test.ts",
            "packages/devise-passwordless/test/generators/**",
            "packages/devise-security/test/test-install-generator.test.ts",
            "packages/state-machines-audit-trail/test/audit-trail-generator.test.ts",
            "packages/strong-migrations/test/generators/**/*.test.ts",
            "packages/kaminari/test/generators/**/*.test.ts",
            "packages/aasm/test/generators/**",
            "packages/devise-two-factor/test/generators/**",
            "packages/devise-webauthn/test/generators/**",
            "packages/responders/test/generators/**",
          ],
          // Phase 0 sqlite template-clone (perf): build the canonical schema
          // into a template file once for the whole run; workers clone it
          // instead of re-issuing the DDL per file. No-op on PG/MySQL runs.
          globalSetup: [
            "./packages/activerecord/test/support/template-global-setup.ts",
            "./packages/solid-queue/test/support/fork-bundle-global-setup.ts",
            "./packages/actiontext/test/support/local-secret.ts",
            "./packages/turbo/test/support/local-secret.ts",
            "./packages/activestorage/test/support/local-secret.ts",
            "./packages/actionmailbox/test/support/local-secret.ts",
            "./packages/lexxy/test/support/local-secret.ts",
          ],
          setupFiles: [
            "./packages/activerecord/test/support/test-setup-worker-db.ts",
            "./packages/vitest-matchers/lib/setup.ts",
            // `ActiveSupport::TestCase`'s include list (test_case.rb:144-153),
            // which helper.rb picks up by requiring active_support/test_case.
            "./packages/activesupport/lib/testing/autorun.ts",
            "./packages/activerecord/test/cases/helper.ts",
            "./packages/bcrypt/lib/index.ts",
            "./packages/actionview/test/support/setup-compile-template.ts",
            ...(process.env.ARCONN === "mysql2"
              ? ["./packages/activerecord/test/support/test-setup-mysql.ts"]
              : []),
            ...(process.env.ARCONN === "postgresql"
              ? ["./packages/activerecord/test/support/test-setup-pg-cancel-trace.ts"]
              : []),
            "./packages/activerecord/test/support/test-setup-dy.ts",
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/nokogiri/test/support/setup-extension.ts",
            // Opt-in DDL timing profiler, gated on DDL_PROFILE=1 (dormant/no-op when off).
            ...(process.env.DDL_PROFILE === "1"
              ? ["./packages/activerecord/test/support/test-setup-ddl-profile.ts"]
              : []),
          ],
          retry: 0,
          // Large-schema beforeAll(defineSchema(...)) calls on MySQL issue
          // hundreds of CREATE TABLE statements (e.g. has-many-associations.test.ts
          // creates ~354 tables in one beforeAll). At ~30ms per CREATE on MySQL
          // that's ~10.7s, just over the 10s vitest default and a frequent CI
          // flake source. Bump to 30s to absorb DDL load + CI contention.
          // beforeAll-side existence checks no longer batch (phase-F DDL
          // tracking removal).
          hookTimeout: 30_000,
          pool: "forks",
          env: { SOLID_CACHE_CONFIG: "config/cache_no_database.yml" },
        },
      },
      {
        // SQLite driver wrappers + driver-binding tests: pure unit tests, no
        // AR setup (see SQLITE_DRIVER_TESTS). Excluded from the "activerecord"
        // project above so they don't load the connection bootstrap.
        resolve: { alias: aliasEntries },
        test: {
          name: "sqlite-drivers",
          include: SQLITE_DRIVER_TESTS,
          exclude: [...SHARED_EXCLUDE],
          setupFiles: [
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/vitest-matchers/lib/setup.ts",
            "./packages/nokogiri/test/support/setup-extension.ts",
          ],
        },
      },
      {
        // All non-AR packages + scripts: parallel, no DB concerns.
        resolve: otherResolve,
        test: {
          name: "other",
          testTimeout: 30_000,
          server: { deps: { inline: [/\/node_modules\/@blazetrails\//] } },
          // Projects do NOT inherit the root `test.globals`, and ESLint's
          // RuleTester registers its cases through whatever describe/it it
          // finds on globalThis at import time. Without this, every
          // eslint/*.test.mjs that drives RuleTester alone registers zero
          // cases and collects as "No test suite found in file".
          globals: true,
          include: [
            "packages/*/test/**/*.test.ts",
            "examples/*/test/**/*.test.ts",
            "examples/*/packages/*/test/**/*.test.ts",
            "packages/website/playground/test/**/*.test.ts",
            "scripts/type-tests/*.test.ts",
            "scripts/guides-typecheck/*.test.ts",
            "scripts/fixtures-compare/*.test.ts",
            "scripts/schema-compare/*.test.ts",
            "scripts/*.test.ts",
            "scripts/ci/*.test.mjs",
            "scripts/test-deps/*.test.ts",
            "scripts/papers/*.test.ts",
            "scripts/deps/*.test.ts",
            "scripts/layout/*.test.ts",
            "scripts/package-size/*.test.ts",
            "eslint/*.test.mjs",
            "packages/parity/eslint/*.test.mjs",
            "vendor/*.test.ts",
          ],
          exclude: [
            ...VENDOR_EXCLUDE,
            "packages/activerecord/**",
            "packages/solid-queue/**",
            "packages/solid-cable/**",
            "packages/solid-cache/**",
            "packages/geared-pagination/**",
            "packages/pagy/**",
            "packages/inertia/test/generators/**",
            "packages/kaminari/**",
            "packages/lexxy/**",
            "packages/orm-adapter/**",
            "packages/devise/**",
            "packages/devise-invitable/**",
            "packages/devise-passwordless/**",
            "packages/devise-i18n/test/generators/**",
            "packages/devise-security/**",
            "packages/devise-two-factor/**",
            "packages/devise-webauthn/**",
            "packages/aasm/**",
            "packages/discard/**",
            "packages/ember-cli-trails/test/generators/**",
            "packages/paper-trail/**",
            "packages/state-machines-activerecord/**",
            "packages/state-machines-audit-trail/**",
            "packages/strong-migrations/**",
            "packages/activestorage/**",
            "packages/actionmailbox/**",
            "packages/actiontext/**",
            "packages/turbo/**",
            "packages/trailties/**",
            "packages/thor/**",
            "packages/flipper/**",
            `${RUNTIME_GLOB}/test/**`,
            "packages/ruby-compat/test/*/**",
            `packages/ruby-compat/test/!(${RUBY_COMPAT_IN_OTHER.join("|")}).test.ts`,
            "packages/et-orbi/**",
            "packages/raabro/**",
            "packages/connection-pool/**",
            "packages/zeitwerk/**",
            "packages/vite-assets/**",
            "packages/vite-trails/**",
            "packages/vite-plugin-trails/**",
            "packages/stimulus/**",
            "packages/fugit/**",
            "packages/sqlite3/**",
            "packages/mysql2/**",
            ...(ARCONN === "postgresql"
              ? []
              : ["packages/actioncable/test/subscription-adapter/postgresql.test.ts"]),
            ...(process.env.REDIS_URL
              ? []
              : [
                  "packages/actioncable/test/subscription-adapter/redis.test.ts",
                  "packages/activesupport/test/cache/stores/redis-cache-store.test.ts",
                  "packages/activesupport/test/cache/stores/redis-cache-store.trails.test.ts",
                  "packages/redis/test/**",
                  "examples/chat/packages/kredis/test/types/**",
                  "examples/chat/packages/kredis/test/!(trailtie.trails).test.ts",
                ]),
            ...(process.env.MEMCACHE_SERVERS
              ? []
              : [
                  "packages/activesupport/test/cache/stores/mem-cache-store.test.ts",
                  "packages/activesupport/test/cache/stores/mem-cache-store.trails.test.ts",
                ]),
            ...SHARED_EXCLUDE,
          ],
          globalSetup: [
            "./packages/actionview/test/support/build-precompiled-fixtures.ts",
            "./packages/letter-opener/test/support/build-templates.ts",
          ],
          setupFiles: otherSetupFiles,
        },
      },
      {
        // System tests (RFC 0166): Node workers that each launch one real
        // browser. `screenshotDirectory` reaches the worker through `inject`,
        // since Vitest does not serialize `browser.screenshotDirectory`.
        resolve: otherResolve,
        test: {
          name: "system",
          globals: true,
          include: ["packages/*/test/**/*.system.test.ts"],
          exclude: [
            ...SHARED_EXCLUDE.filter((glob) => glob !== "**/*.system.test.ts"),
            "packages/ember-cli-trails/**",
          ],
          setupFiles: otherSetupFiles,
          globalSetup: [
            "./packages/activerecord/test/support/template-global-setup.ts",
            "./packages/actiontext/test/support/local-secret.ts",
            "./packages/turbo/test/support/local-secret.ts",
            "./packages/activestorage/test/support/local-secret.ts",
            "./packages/actionmailbox/test/support/local-secret.ts",
            "./packages/lexxy/test/support/local-secret.ts",
            "./packages/devise-passwordless/test/support/local-secret.ts",
            "./packages/devise-webauthn/test/support/local-secret.ts",
          ],
          pool: "forks",
          hookTimeout: 120_000,
          expect: { poll: { timeout: 10_000 } },
          browser: { enabled: false, screenshotDirectory: SYSTEM_SCREENSHOT_DIRECTORY },
          provide: { screenshotDirectory: SYSTEM_SCREENSHOT_DIRECTORY },
        },
      },
      {
        resolve: otherResolve,
        plugins: [autoloadPlugin()],
        test: {
          name: "ember",
          globals: true,
          env: { EMBER_APPS: "1" },
          include: [
            "packages/ember-cli-trails/test/app.test.ts",
            "packages/ember-cli-trails/test/**/*.system.test.ts",
          ],
          setupFiles: otherSetupFiles,
          fileParallelism: false,
          testTimeout: 300_000,
          hookTimeout: 120_000,
          pool: "forks",
        },
      },
      {
        resolve: otherResolve,
        plugins: [autoloadPlugin()],
        test: {
          name: "trailties",
          globals: true,
          testTimeout: 60_000,
          hookTimeout: 60_000,
          env: ISOLATION_DIST
            ? {
                ISOLATION_DIST: "1",
                ISOLATION_SETUP_FILES: JSON.stringify(
                  [
                    ...otherSetupFiles.filter((file) => !file.endsWith("/class-paths.ts")),
                    "./packages/trailties/test/abstract-unit.ts",
                    "./packages/trailties/test/support/env-guard.ts",
                  ].map((file) => path.resolve(__dirname, file)),
                ),
              }
            : { ISOLATION_DIST: "0" },
          include: [
            "packages/trailties/test/**/*.test.ts",
            "packages/vite-plugin-trails/test/**/*.test.ts",
            "packages/solid-cable/test/generators/**/*.test.ts",
            "packages/solid-queue/test/generators/**/*.test.ts",
            "packages/solid-queue/test/update-generator.test.ts",
            "packages/solid-cache/test/lib/generators/**/*.test.ts",
            "packages/actionmailbox/test/generators/**/*.test.ts",
            "packages/actiontext/test/generators/**/*.test.ts",
            "packages/devise/test/generators/**/*.test.ts",
            "packages/devise-i18n/test/generators/**/*.test.ts",
            "packages/devise-invitable/test/generators/**/*.test.ts",
            "packages/devise-invitable/test/generators.test.ts",
            "packages/devise-passwordless/test/generators/**/*.test.ts",
            "packages/devise-security/test/test-install-generator.test.ts",
            "packages/state-machines-audit-trail/test/audit-trail-generator.test.ts",
            "packages/strong-migrations/test/generators/**/*.test.ts",
            "packages/kaminari/test/generators/**/*.test.ts",
            "packages/aasm/test/generators/**/*.test.ts",
            "packages/ember-cli-trails/test/generators/**/*.test.ts",
            "packages/inertia/test/generators/**/*.test.ts",
            "packages/devise-two-factor/test/generators/**/*.test.ts",
            "packages/devise-webauthn/test/generators/**/*.test.ts",
            "packages/responders/test/generators/**/*.test.ts",
            "packages/flipper/test/test-trails/generators/**/*.test.ts",
            "packages/pundit/test/generators*.test.ts",
            "packages/pundit/test/app/**/*.test.ts",
            "packages/stimulus/test/generator.test.ts",
            "packages/jbuilder/test/jbuilder-generator.test.ts",
            "packages/jbuilder/test/scaffold-*.test.ts",
          ],
          exclude: process.env.TRAILTIES_EXCLUDE
            ? [...SHARED_EXCLUDE, ...process.env.TRAILTIES_EXCLUDE.split(",")]
            : SHARED_EXCLUDE,
          globalSetup: [
            "./packages/ember-cli-trails/test/support/build-templates.ts",
            ...(ISOLATION_DIST && !process.env.CI
              ? ["./packages/trailties/test/support/isolation/build-dist.ts"]
              : []),
            "./packages/trailties/test/support/global-setup.ts",
          ],
          setupFiles: [
            ...otherSetupFiles,
            "./packages/trailties/test/abstract-unit.ts",
            "./packages/trailties/test/support/env-guard.ts",
            ...(ISOLATION_DIST
              ? ["./packages/trailties/test/support/isolation/plain-node-subprocess.ts"]
              : []),
          ],
        },
      },
      {
        // The gem's specs share tables (`lastIdTest` in client_spec.rb and
        // statement_spec.rb) and RSpec runs the files serially in one process.
        resolve: otherResolve,
        test: {
          name: "mysql2",
          globals: true,
          include: ["packages/mysql2/test/**/*.test.ts"],
          exclude: SHARED_EXCLUDE,
          pool: "forks",
          fileParallelism: false,
          setupFiles: otherSetupFiles,
        },
      },
      {
        // dalli's suite flushes the memcached the files share, and Minitest runs
        // the files serially in one process.
        resolve: otherResolve,
        test: {
          name: "dalli",
          globals: true,
          testTimeout: 30_000,
          hookTimeout: 60_000,
          server: { deps: { inline: [/\/node_modules\/@blazetrails\//] } },
          include: DALLI_SERVER_TESTS,
          exclude: [
            ...VENDOR_EXCLUDE,
            ...SHARED_EXCLUDE,
            ...(process.env.MEMCACHE_SERVERS ? [] : ["packages/dalli/test/integration/**"]),
          ],
          fileParallelism: false,
          setupFiles: [
            "./packages/vitest-matchers/lib/setup.ts",
            "./packages/ruby-compat/test-setup/class-paths.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "thor",
          globals: true,
          include: ["packages/thor/test/**/*.test.ts"],
          exclude: SHARED_EXCLUDE,
          globalSetup: ["./scripts/thor-build-templates.ts"],
          setupFiles: [...otherSetupFiles, "./packages/thor/test/support/setup.ts"],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "flipper",
          globals: true,
          include: ["packages/flipper/test/**/*.test.ts"],
          exclude: [...SHARED_EXCLUDE, "packages/flipper/test/test-trails/generators/**"],
          setupFiles: [
            "./packages/vitest-matchers/lib/setup.ts",
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/flipper/test/support/fail-on-output.ts",
            "./packages/flipper/test/spec-helper.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "runtime",
          globals: true,
          testTimeout: 30_000,
          hookTimeout: 60_000,
          server: { deps: { inline: [/\/node_modules\/@blazetrails\//] } },
          include: ["packages/ruby-compat/test/**/*.test.ts", `${RUNTIME_GLOB}/test/**/*.test.ts`],
          exclude: [
            ...VENDOR_EXCLUDE,
            ...SHARED_EXCLUDE,
            "packages/jbuilder/test/jbuilder-generator.test.ts",
            "packages/jbuilder/test/scaffold-*.test.ts",
            "packages/responders/test/generators/**",
            "packages/pundit/test/generators*.test.ts",
            "packages/pundit/test/app/**",
            ...(process.env.REDIS_URL ? [] : ["packages/redis/test/**"]),
            ...(process.env.REDIS_CLIENT_SERVERS ? [] : REDIS_CLIENT_SERVER_TESTS),
            ...DALLI_SERVER_TESTS,
            ...RUBY_COMPAT_IN_OTHER.map((name) => `packages/ruby-compat/test/${name}.test.ts`),
          ],
          setupFiles: [
            "./packages/vitest-matchers/lib/setup.ts",
            "./packages/ruby-compat/test-setup/class-paths.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "et-orbi",
          globals: true,
          include: ["packages/et-orbi/test/**/*.test.ts"],
          exclude: SHARED_EXCLUDE,
          testTimeout: 30_000,
          setupFiles: [
            "./packages/vitest-matchers/lib/setup.ts",
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/nokogiri/test/support/setup-extension.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "zeitwerk",
          globals: true,
          include: ["packages/zeitwerk/test/**/*.test.ts"],
          exclude: SHARED_EXCLUDE,
          setupFiles: [
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/nokogiri/test/support/setup-extension.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "vite-assets",
          globals: true,
          include: ["packages/vite-assets/test/**/*.test.ts"],
          exclude: SHARED_EXCLUDE,
          setupFiles: [
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/nokogiri/test/support/setup-extension.ts",
            "./packages/vitest-matchers/lib/setup.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "vite-trails",
          globals: true,
          include: ["packages/vite-trails/test/**/*.test.ts"],
          exclude: SHARED_EXCLUDE,
          setupFiles: [
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/nokogiri/test/support/setup-extension.ts",
            "./packages/vitest-matchers/lib/setup.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "stimulus",
          globals: true,
          include: ["packages/stimulus/test/**/*.test.ts"],
          exclude: [...SHARED_EXCLUDE, "packages/stimulus/test/generator.test.ts"],
          setupFiles: [
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/nokogiri/test/support/setup-extension.ts",
            "./packages/vitest-matchers/lib/setup.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "raabro",
          globals: true,
          include: ["packages/raabro/test/**/*.test.ts"],
          exclude: SHARED_EXCLUDE,
          setupFiles: [
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/nokogiri/test/support/setup-extension.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "connection-pool",
          globals: true,
          include: ["packages/connection-pool/test/**/*.test.ts"],
          exclude: SHARED_EXCLUDE,
          setupFiles: [
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/vitest-matchers/lib/setup.ts",
          ],
        },
      },
      {
        resolve: otherResolve,
        test: {
          name: "fugit",
          globals: true,
          include: ["packages/fugit/test/**/*.test.ts"],
          exclude: SHARED_EXCLUDE,
          setupFiles: [
            "./packages/vitest-matchers/lib/setup.ts",
            "./packages/ruby-compat/test-setup/class-paths.ts",
            "./packages/nokogiri/test/support/setup-extension.ts",
          ],
        },
      },
    ],
  },
});
