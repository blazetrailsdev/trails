#!/usr/bin/env node
// Which SQL-lane suites a diff can affect, read off the workspace graph.
// Gate reference: scripts/ci-suite-coverage.test.ts ("activerecord_affected").
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../packages");
const SCOPE = "@blazetrails/";
const RUNTIME = ["dependencies", "peerDependencies", "optionalDependencies"];
const OWN = [...RUNTIME, "devDependencies"];

// The suites the SQL lanes run: the core, then the packages ar-shard-queue.mts
// is handed beside it in ci.yml, then the CLI's own step.
export const CORE = "activerecord";
export const SUITES = [
  CORE,
  "solid-queue",
  "solid-cable",
  "solid-cache",
  "geared-pagination",
  "pagy",
  "orm-adapter",
  "devise",
  "activestorage",
  "actionmailbox",
  "actiontext",
  "lexxy",
  "turbo",
  "activerecord-cli",
];

// A diff whose SQL-affecting packages are all here runs SQLite only.
export const FOUNDATION = [
  "ruby-compat",
  "i18n",
  "msgpack",
  "tzinfo",
  "nokogiri",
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
 * suite and close the graph into one cycle.
 */
export function upstream(suite, manifests) {
  const seen = new Set([suite]);
  const queue = deps(manifests.get(suite), OWN);
  while (queue.length > 0) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    queue.push(...deps(manifests.get(name), RUNTIME));
  }
  return seen;
}

export function sqlLanes(files, manifests = readManifests()) {
  const changed = new Set(
    files.map((f) => f.match(/^packages\/([^/]+)\//)?.[1]).filter((p) => p !== undefined),
  );
  const reach = SUITES.map((suite) => [suite, upstream(suite, manifests)]);
  const suites = reach.filter(([, up]) => [...changed].some((p) => up.has(p))).map(([s]) => s);
  const relevant = [...changed].filter((p) => reach.some(([, up]) => up.has(p)));
  return {
    activerecord_affected: suites.length > 0,
    ar_scope: suites.includes(CORE)
      ? ""
      : suites
          .sort()
          .map((s) => `packages/${s}`)
          .join(" "),
    sqlite_only: relevant.length > 0 && relevant.every((p) => FOUNDATION.includes(p)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2] ?? "";
  const files = (arg === "-" ? readFileSync(0, "utf8") : arg).split("\n").filter(Boolean);
  for (const [key, value] of Object.entries(sqlLanes(files))) console.log(`${key}=${value}`);
}
