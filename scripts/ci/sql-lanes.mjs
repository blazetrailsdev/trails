#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../packages");
const SCOPE = "@blazetrails/";
const RUNTIME = ["dependencies", "peerDependencies", "optionalDependencies"];
const OWN = [...RUNTIME, "devDependencies"];

/** The suites the SQL lanes run: the core, the packages ar-shard-queue.mts runs beside it, and the CLI. */
export const CORE = "activerecord";
export const SUITES = [
  CORE,
  "solid-queue",
  "solid-cable",
  "solid-cache",
  "geared-pagination",
  "pagy",
  "kaminari",
  "orm-adapter",
  "aasm",
  "discard",
  "devise",
  "devise-invitable",
  "devise-passwordless",
  "devise-security",
  "devise-two-factor",
  "devise-webauthn",
  "paper-trail",
  "state-machines-activerecord",
  "state-machines-audit-trail",
  "strong-migrations",
  "activestorage",
  "actionmailbox",
  "actiontext",
  "lexxy",
  "turbo",
  "activerecord-cli",
];

/**
 * The packages CORE's tests load only in WEB_TESTS. They are not upstream of
 * CORE: a change to one runs WEB_TESTS beside the suites downstream of it.
 */
export const WEB_STACK = ["actionpack", "actionview", "rack"];

/** The activerecord test files that load WEB_STACK, run as a suite of their own. */
export const WEB_TESTS = [
  "packages/activerecord/test/cases/collection-renderer-integration.trails.test.ts",
  "packages/activerecord/test/cases/connection-management.test.ts",
  "packages/activerecord/test/cases/date-helper-integration.trails.test.ts",
  "packages/activerecord/test/cases/forbidden-attributes-protection.trails.test.ts",
  "packages/activerecord/test/serialization-types.trails.test.ts",
];

/** The activerecord test files that load activerecord-cli's source, run with its suite. */
export const CLI_TESTS = ["packages/activerecord/test/cases/models-dump.trails.test.ts"];

/** The flipper test files that run on every database, beside the packages in SUITES. */
export const FLIPPER_TESTS = ["packages/flipper/test/flipper/adapters/active-record-spec.test.ts"];

/** A diff whose SQL-affecting packages are all here runs SQLite only. */
export const FOUNDATION = [
  "ruby-compat",
  "i18n",
  "msgpack",
  "tzinfo",
  "nokogiri",
  "crass",
  "html-sanitizer",
];

export function readManifests(packagesDir = PACKAGES) {
  const manifests = new Map();
  for (const dir of readdirSync(packagesDir)) {
    const file = path.join(packagesDir, dir, "package.json");
    if (existsSync(file)) manifests.set(dir, JSON.parse(readFileSync(file, "utf8")));
  }
  return manifests;
}

function deps(manifest, fields) {
  return fields
    .flatMap((field) => Object.keys(manifest?.[field] ?? {}))
    .filter((dep) => dep.startsWith(SCOPE))
    .map((dep) => dep.slice(SCOPE.length));
}

/**
 * Every package whose source a suite's tests can load: the suite, its own
 * dependencies of every kind, and from there runtime dependencies only. A
 * devDependency serves its own package's tests and is not installed for its
 * dependents, so following them past the first hop would put the dev-only
 * edge actionpack -> trails-tsc -> activerecord-cli -> trailties under every
 * suite and close the graph into one cycle. CORE leaves WEB_STACK out, which
 * webUpstream() adds back.
 */
export function upstream(suite, manifests) {
  return closure(suite, manifests, suite === CORE ? WEB_STACK : []);
}

/** Every package whose source WEB_TESTS can load: upstream(CORE) and WEB_STACK's own. */
export function webUpstream(manifests) {
  return closure(CORE, manifests, []);
}

function closure(suite, manifests, excluded) {
  const seen = new Set([suite]);
  const queue = deps(manifests.get(suite), OWN);
  while (queue.length > 0) {
    const name = queue.pop();
    if (seen.has(name) || excluded.includes(name)) continue;
    seen.add(name);
    queue.push(...deps(manifests.get(name), RUNTIME));
  }
  return seen;
}

/**
 * The SQL-lane gate outputs for a changed-file list. Gate reference:
 * scripts/ci-suite-coverage.test.ts ("ar_scope").
 */
export function sqlLanes(files, manifests = readManifests()) {
  const changed = new Set(
    files.map((f) => f.match(/^packages\/([^/]+)\//)?.[1]).filter((p) => p !== undefined),
  );
  const reach = [
    ...SUITES.map((suite) => [[`packages/${suite}`], upstream(suite, manifests)]),
    [WEB_TESTS, webUpstream(manifests)],
    [CLI_TESTS, upstream("activerecord-cli", manifests)],
    [FLIPPER_TESTS, upstream("flipper", manifests)],
  ];
  const paths = reach
    .filter(([, up]) => [...changed].some((p) => up.has(p)))
    .flatMap(([suite]) => suite);
  const relevant = [...changed].filter((p) => reach.some(([, up]) => up.has(p)));
  return {
    activerecord_affected: paths.length > 0,
    ar_scope: paths.includes(`packages/${CORE}`) ? "" : paths.sort().join(" "),
    sqlite_only: relevant.length > 0 && relevant.every((p) => FOUNDATION.includes(p)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2] ?? "";
  const files = (arg === "-" ? readFileSync(0, "utf8") : arg).split("\n").filter(Boolean);
  for (const [key, value] of Object.entries(sqlLanes(files))) console.log(`${key}=${value}`);
}
