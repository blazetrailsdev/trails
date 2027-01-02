#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LINT_ALL_SHARDS } from "./lint-shard-paths.mjs";
import { readManifests, sqlLanes } from "./sql-lanes.mjs";
import { affectedPackages, unitPackages } from "./unit-packages.mjs";

/**
 * The CI plan, in two stages.
 *
 * `gates()` runs in the `changes` job: it turns the changed-file list, the
 * event and the workspace dependency graph into the gate outputs
 * (`docs_only`, `*_affected`, `ar_scope`, `lint_files`, ...). Gate reference:
 * scripts/ci-suite-coverage.test.ts ("Gate reference").
 *
 * `plan()` runs in the `plan` job: it turns those outputs and the event into
 * `lanes`, keyed by ci.yml job id. Each planned job reads
 * `fromJSON(needs.plan.outputs.lanes)['<job>']` for its `if:` (`.run`),
 * `strategy.matrix` (`.matrix`) and step gates (`.steps.<name>`), and the `CI`
 * roll-up accepts a planned job's skip exactly when the plan says it does not
 * run.
 */

/**
 * The nightly cron: sqlite-mem-tests and the lanes cut from pushes to main, each
 * only when main changed its inputs since the last completed scheduled run.
 */
export const NIGHTLY = "0 7 * * *";

/**
 * The PR labels that change what CI runs. Any other label (the review-cycle
 * labels btwhooks applies) must not start CI; ci-label.yml re-runs the commit's
 * CI run for these only.
 */
export const OPT_IN_LABELS = [
  "run-parity-sqlite",
  "run-parity-postgres",
  "run-parity-mysql",
  "run-sqlite-mem",
  "run-mysql-prepared",
  "run-bun",
  "run-vite-bundle",
  "run-db-adapters",
  "run-full-ci",
  "run-trailties-postgres",
  "run-trailties-maria",
  "website",
  "release",
];

/** The promise-counts matrix. The last shard takes each package no other names. */
export const PROMISE_SHARDS = JSON.parse(
  readFileSync(new URL("./promise-shards.json", import.meta.url), "utf8"),
);

export const ADDITIVE_CANDIDATE_RE =
  /^(pnpm-lock\.yaml|tsconfig[^/]*\.json|vitest[^/]*\.config\.ts|\.github\/workflows\/ci\.yml)$/;
/** Cross-cutting paths: a change here forces every per-package gate true. */
export const INFRA_RE =
  /^(pnpm-lock\.yaml$|pnpm-workspace\.yaml$|package\.json$|tsconfig[^/]*\.json$|vitest[^/]*\.config\.ts$|scripts\/|\.github\/workflows\/ci\.yml$|\.github\/actions\/)/;
/** Subtrees of scripts/ that INFRA_RE sweeps up but that are not cross-cutting. */
export const INFRA_CARVEOUT_RE =
  /^scripts\/((tasks|ci(?!\/(plan\.mjs|ar-shard-(queue|claims)\.mts)$)|guides-typecheck|phase-g-hunt|fixtures-inventory|test-deps|__fixtures__|fixtures-compare|schema-compare|bench|boot-graph|package-size|papers|deps)\/|(strip-asany|ci-suite-coverage|mixin-declaration-drift|mysql-grant-namespaces|stale-story-references|closing-story-references|generate-(fixture-parity-(exclude|map)|onigmo-ctype|tzdata-(abbreviations|isdst)|unicode-normalize-tables))(\.test)?\.ts$)/;
/** The draft opt-in for the PG/MariaDB suites. */
export const DB_ADAPTER_RE =
  /^(packages\/activerecord\/(test\/cases\/adapters\/(postgresql|abstract-mysql-adapter)|(lib|test\/cases)\/connection-adapters\/(postgresql|mysql|mysql2|abstract-mysql-adapter|abstract\/|abstract-adapter\.ts|column\.ts|adapter-args\.ts|sql-classification\.ts|pool))|packages\/mysql2\/|packages\/pg\/|packages\/arel\/lib\/visitors\/(postgres|mysql)|packages\/activerecord-cli\/test\/__e2e__\/(postgres|mysql))/;
/** The driver itself: MariaDB's prepared-statement lane too. */
export const MYSQL2_RE = /^packages\/mysql2\//;
export const TRAILS_TSC_RE = /^packages\/(trails-tsc|tsc-core)\//;
export const TSE_COMPILER_RE = /^packages\/tse-compiler\//;
export const UNIT_TESTS_RE =
  /^(\.github\/(dependabot|workflows\/(pages|upstream-drift))\.yml$|packages\/|examples\/[^/]+\/packages\/|scripts\/|parity\/|parity\.config\.ts$|eslint\/|eslint\.config\.mjs$|vendor\/((sources\.ts|sources\.lock\.json|sources\.test\.ts)$|[^/]+\/bump-ledger\/))/;
/**
 * A PR's own example, guide and playground paths; browser-runtime, which is
 * private and publishes its source, so it has no declarations to compare; and
 * the source of the compilers, which changes what an app's own files compile to
 * and no declaration. The nightly adds their package dependencies. A PR that changes a package's public types runs the step too: the
 * `examples-on-types` step gate, with what `parity:types:unknown:ci` finds.
 */
export const EXAMPLES_RE =
  /^(examples\/|scripts\/(guides-typecheck\/|examples-typecheck\.sh$)|packages\/(website\/(docs\/guides|playground)|browser-runtime|(trails-tsc|tsc-core|tse-compiler)\/(lib|bin)|activerecord-cli\/lib\/(type-virtualization|tsc-wrapper))\/)/;
export const EXAMPLES_DEPS_RE =
  /^((packages|examples|scripts\/guides-typecheck)\/|scripts\/examples-typecheck\.sh$)/;
export const WEBSITE_RE = /^(packages\/website\/|examples\/homepage\/)/;
export const WEBSITE_DEPS_RE = /^(packages|examples\/homepage)\//;
export const CHAT_RE = /^examples\/chat\//;
export const CHAT_DEPS_RE = /^(packages|examples\/chat)\//;
export const GENERATORS_RE = /^(packages\/trailties\/|scripts\/generated-app-smoke\.sh$)/;
export const GENERATED_APP_RE =
  /^(packages\/(trailties|inertia|vite-trails)\/|scripts\/generated-app-(smoke\.sh|inertia\.mjs)$)/;
/** What decides the packages of a generated PostgreSQL app, and the test that lists them. */
export const GENERATED_PACKAGES_RE =
  /^packages\/trailties\/(lib\/generators\/((app-base|database)\.ts$|trails\/(app\/templates\/package\.json\.tt$|db\/system\/change\/))|test\/application\/bin-setup\.test\.ts$)/;
export const COMPARISON_RE =
  /^(packages\/|examples\/chat\/|scripts\/(fixtures|schema)-compare\/|scripts\/generate-|vendor\/|parity\/|parity\.config\.ts$|docs\/ruby-ts-conventions\.md$)/;
/** What the standalone parity job copies out and runs; the nightly adds the packages it packs. */
export const PARITY_PACKAGE_RE =
  /^(packages\/(app-parity|parity|connection-pool)\/|scripts\/parity-standalone\/|vendor\/sources\.(ts|lock\.json)$)/;
/** A changed rule INPUT: the scoped lint is unsound, so the whole tree is linted. */
export const LINT_ALL_RE =
  /^(eslint\.config\.mjs$|(packages\/parity\/)?eslint\/|package\.json$|pnpm-lock\.yaml$|tsconfig[^/]*\.json$|vendor\/|packages\/activerecord\/test\/support\/stubbed-ddl-methods\.ts$|scripts\/boot-graph\/scc-map\.json$|scripts\/ci\/lint-shard-paths\.mjs$)/;
export const LINTABLE_RE = /\.(m|c)?(t|j)sx?$/;
const PRETTIER_ALL_RE = /^(\.prettierrc\.json|\.prettierignore|package\.json)$/;
/** A script a package's tests read counts as a change to those packages. */
const READ_BY = {
  "scripts/deps/range-owners.json": ["packages/trailties/test/", "packages/activerecord-cli/test/"],
};
const DOCS_RE = /^docs\/|^examples\/|^README\.md$|^(packages\/[^/]+\/)?CLAUDE\.md$/;
const THOR_ONLY_RE = /^(packages\/thor\/|vendor\/thor\/)/;
const ACTIONCABLE_ONLY_RE = /^packages\/actioncable\//;
const WEBSITE_ONLY_RE = /^packages\/website\//;
const PACKAGE_ONLY_RE =
  /^(packages\/(?!(app-)?parity\/)[^/]+|examples|docs)\/(?!(.*\/)?(package\.json|parity\.config\.ts|tsconfig[^/]*\.json)$)/;
/** A change to the scoping machinery itself un-scopes the SQL lanes. */
const UNSCOPED_RE =
  /^(scripts\/ci\/(plan|unit-packages|sql-lanes)\.mjs$|(packages\/parity\/)?eslint\/|eslint\.config\.mjs$|vendor\/)/;

/**
 * The package gates derived from the workspace graph: each names the suites
 * its lanes run, and fires for a change to any of them or to any package in
 * the closure `laneClosure` computes.
 */
export const PACKAGE_GATES = {
  actionpack_affected: ["actionpack"],
  actionview_affected: ["actionview", "autolink"],
  trailties_affected: ["trailties", "thor"],
  system_affected: ["flipper"],
  ember_affected: ["ember-cli-trails"],
  rack_affected: [
    "rack",
    "rack-attack",
    "rack-contrib",
    "rack-cors",
    "rack-protection",
    "rack-proxy",
    "rack-session",
    "rack-test",
    "rack-timeout",
    "rackup",
    "rack-cache",
    "warden",
    "dalli",
  ],
  actioncable_affected: [
    "actioncable",
    "redis",
    "redis-client",
    "rack-attack",
    "activesupport",
    "dalli",
    "flipper",
    "devise-webauthn",
  ],
};

const OWN_EDGES = ["dependencies", "devDependencies", "peerDependencies"];

function workspaceDeps(manifest, kinds) {
  return kinds.flatMap((kind) =>
    Object.keys(manifest?.[kind] ?? {})
      .filter((dep) => dep.startsWith("@blazetrails/"))
      .map((dep) => dep.slice("@blazetrails/".length)),
  );
}

/**
 * What a lane's suites load: every edge a suite declares (its tests' dev and
 * peer imports included), then the runtime `dependencies` closure of those, as
 * `upstream()` in sql-lanes.mjs walks it. Dev and peer edges past the first hop
 * would close the graph into one cycle.
 */
export function laneClosure(suites, manifests) {
  const seen = new Set();
  const queue = [...suites, ...suites.flatMap((s) => workspaceDeps(manifests.get(s), OWN_EDGES))];
  while (queue.length > 0) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    queue.push(...workspaceDeps(manifests.get(name), ["dependencies"]));
  }
  return seen;
}

/** A `packages/<name>/` matcher for a package-name set. */
function packagesRe(names) {
  return { test: (f) => names.has(f.match(/^packages\/([^/]+)\//)?.[1]) };
}

const GATE_NAMES = [
  "db_adapter_affected",
  "mysql2_affected",
  "actionpack_affected",
  "actionview_affected",
  "rack_affected",
  "actioncable_affected",
  "trailties_affected",
  "system_affected",
  "ember_affected",
  "trails_tsc_affected",
  "tse_compiler_affected",
  "unit_tests_affected",
  "website_affected",
  "comparison_affected",
  "examples_affected",
  "chat_affected",
  "generators_affected",
  "generated_app_affected",
  "generated_packages_affected",
  "parity_package_affected",
];

function setAll(out, value) {
  out.activerecord_affected = value;
  for (const name of GATE_NAMES) out[name] = value;
}

/**
 * Port of the additive-registration narrowing: a lockfile, tsconfig, vitest
 * config or ci.yml hunk that only registers a package (or a test path) the same
 * diff adds is not a cross-cutting change.
 *
 * @param {string} file
 * @param {string} body the file's `git diff --unified=0` text
 * @param {string[]} files every changed path
 */
export function isAdditiveRegistration(file, body, files) {
  const changed = body.split("\n").filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
  const lines = changed.length > 0 ? changed : [""];
  if (lines.some((l) => l.startsWith("-"))) return false;
  let shape = null;
  if (/^tsconfig[^/]*\.json$/.test(file)) {
    shape =
      /^\+\s*([\]{}[,]*|\{\s*"path"\s*:\s*"packages\/[a-z0-9-]+(\/tsconfig[a-z.]*\.json)?"\s*\},?)$/;
  } else if (/^vitest[^/]*\.config\.ts$/.test(file)) {
    shape =
      /^\+\s*([\]{}[(),]*|"@blazetrails\/[a-z0-9/-]+"\s*:.*|find:\s*\/\^@blazetrails\\\/[^/]+\/,|replacement:\s*path\.resolve\(.*|__dirname,|"packages\/[a-z0-9-]+\/((lib|src)\/[^"*]*|test\/\*\*\/\*\.test\.ts)",?)$/;
  } else if (file === ".github/workflows/ci.yml") {
    shape = /^\+\s*(packages\/[a-z0-9-]+|scripts\/[A-Za-z0-9/._-]+\.test\.(ts|mjs))$/;
  } else if (file !== "pnpm-lock.yaml") {
    return false;
  }
  if (shape !== null && !lines.every((l) => shape.test(l))) return false;
  const named = new Set();
  for (const l of lines) {
    for (const m of l.matchAll(
      /(^\+\s*|")(packages\/[a-z0-9-]+|scripts\/[A-Za-z0-9/._-]+\.test\.(ts|mjs))/g,
    )) {
      named.add(m[2]);
    }
  }
  for (const p of named) {
    const re = new RegExp(`^${p}(/|$)`);
    if (!files.some((f) => re.test(f))) return false;
  }
  return true;
}

/**
 * The `changes` job's gate outputs.
 *
 * @param {object} input
 * @param {string[] | null} input.files the changed paths, or null when no
 *   reliable diff exists (zero base, unreachable base): run everything
 * @param {string[] | null} [input.acmr] the added/copied/modified/renamed paths
 * @param {string} input.event github.event_name
 * @param {string} [input.schedule] github.event.schedule
 * @param {string[]} [input.labels] the PR's label names
 * @param {boolean} [input.versionChanged] packages/trails/package.json's version moved
 * @param {(file: string) => boolean} [input.additive] see {@link isAdditiveRegistration}
 * @param {Map<string, object>} [input.manifests]
 * @param {Record<string, string[]>} [input.packageGates] the suites per package gate
 */
export function gates({
  files,
  acmr = files,
  event,
  schedule = "",
  labels = [],
  versionChanged = false,
  additive = () => false,
  manifests = readManifests(),
  packageGates = PACKAGE_GATES,
}) {
  const out = {};
  const pr = event === "pull_request";
  if (files === null) {
    out.docs_only = false;
    out.prettier_files = "__ALL__";
    out.lint_files = "__ALL__";
    setAll(out, true);
  } else {
    if (files.some((f) => PRETTIER_ALL_RE.test(f)) || acmr === null) {
      out.prettier_files = "__ALL__";
    } else {
      out.prettier_files = acmr.join("\n");
    }
    if (!pr || files.some((f) => LINT_ALL_RE.test(f)) || acmr === null) {
      out.lint_files = "__ALL__";
    } else {
      out.lint_files = acmr.filter((f) => LINTABLE_RE.test(f)).join("\n");
    }
    out.docs_only =
      files.length > 0 &&
      files.every((f) => DOCS_RE.test(f)) &&
      !files.includes("docs/ruby-ts-conventions.md");
    if (event === "schedule" && schedule === NIGHTLY) {
      Object.assign(out, scopedGates(files, additive, manifests, packageGates, true), {
        ar_scope: "",
        sqlite_only: false,
      });
    } else if (["push", "schedule", "workflow_dispatch"].includes(event)) {
      setAll(out, true);
    } else if (files.length === 0) {
      setAll(out, false);
    } else {
      Object.assign(out, scopedGates(files, additive, manifests, packageGates));
    }
  }
  const release = pr && (labels.includes("release") || versionChanged);
  out.release = release;
  out.website_label = pr && (release || labels.includes("website"));
  const sweep = event === "schedule" || event === "workflow_dispatch" || release;
  for (const adapter of ["sqlite", "postgres", "mysql"]) {
    out[`parity_${adapter}`] = sweep || (pr && labels.includes(`run-parity-${adapter}`));
  }
  if (schedule === NIGHTLY) {
    out.docs_only = true;
    for (const adapter of ["sqlite", "postgres", "mysql"]) out[`parity_${adapter}`] = false;
  }
  return Object.fromEntries(
    Object.entries(out).map(([k, v]) => [k, typeof v === "boolean" ? String(v) : v]),
  );
}

/**
 * The pull_request arm of {@link gates}, over a non-empty diff, and the nightly's
 * over main since the last completed scheduled run; `deps` widens the example, website and chat gates
 * to the packages they depend on.
 */
function scopedGates(changed, additive, manifests, packageGates, deps = false) {
  const out = {};
  const files = changed.flatMap((f) => [f, ...(READ_BY[f] ?? [])]);
  const infraAll = files.filter(
    (f) => !INFRA_CARVEOUT_RE.test(f) && !(ADDITIVE_CANDIDATE_RE.test(f) && additive(f)),
  );
  const infraHit = (infra) => infra.some((f) => INFRA_RE.test(f));
  const setGate = (name, re, infra = infraAll, gateFiles = files) => {
    out[name] = infraHit(infra) || gateFiles.some((f) => re.test(f));
  };
  setGate(
    "db_adapter_affected",
    DB_ADAPTER_RE,
    infraAll.filter((f) => f !== ".github/workflows/ci.yml"),
  );
  setGate("mysql2_affected", MYSQL2_RE, []);
  for (const [name, suites] of Object.entries(packageGates)) {
    setGate(name, packagesRe(laneClosure(suites, manifests)));
  }
  setGate("trails_tsc_affected", TRAILS_TSC_RE);
  setGate("tse_compiler_affected", TSE_COMPILER_RE);
  setGate("parity_package_affected", PARITY_PACKAGE_RE, []);
  if (deps) {
    const packed = packagesRe(laneClosure(["parity", "connection-pool"], manifests));
    if (files.some((f) => packed.test(f))) out.parity_package_affected = true;
  }
  setGate("unit_tests_affected", UNIT_TESTS_RE);
  setGate("website_affected", deps ? WEBSITE_DEPS_RE : WEBSITE_RE);
  setGate("examples_affected", deps ? EXAMPLES_DEPS_RE : EXAMPLES_RE);
  setGate("chat_affected", deps ? CHAT_DEPS_RE : CHAT_RE);
  setGate("generators_affected", GENERATORS_RE);
  setGate("generated_app_affected", GENERATED_APP_RE);
  setGate("generated_packages_affected", GENERATED_PACKAGES_RE, []);
  setGate(
    "comparison_affected",
    COMPARISON_RE,
    infraAll,
    files.filter((f) => !f.startsWith("packages/website/")),
  );
  const only = (re) => files.every((f) => re.test(f));
  out.thor_only = only(THOR_ONLY_RE);
  out.actioncable_only = only(ACTIONCABLE_ONLY_RE);
  out.website_only = only(WEBSITE_ONLY_RE);
  out.package_only = only(PACKAGE_ONLY_RE);
  if (infraHit(infraAll)) {
    Object.assign(out, { activerecord_affected: true, ar_scope: "", sqlite_only: false });
    out.unit_packages = "";
  } else {
    Object.assign(out, sqlLanes(files, manifests));
    if (files.some((f) => UNSCOPED_RE.test(f))) {
      Object.assign(out, { ar_scope: "", sqlite_only: false });
      out.unit_packages = "";
    } else {
      const listed = unitPackages();
      const unit = affectedPackages(files).filter((p) => listed.includes(p));
      out.unit_packages = unit.length > 0 ? unit.join(" ") : "none";
    }
  }
  return out;
}

const FULL = [1, 2, 3];

/**
 * Per lane: `gate`, the `changes` output whose firing wakes the lane (read by
 * the suite-coverage guard), `disabled` for a lane parked off, `run`, and
 * optionally `shards`, `matrix`, `steps` (named step gates) and `sat`, the
 * scripts/ci/pr-scope.sh satellite lane it also needs.
 */
export const LANES = {
  "build-and-typecheck": {
    gate: "examples_affected",
    run: (c) => (!c.docs && !c.is("website_only")) || examples(c),
    steps: {
      typecheck: (c) => !c.docs && !c.is("website_only"),
      "dx-types": (c) => !c.docs && !c.is("website_only"),
      examples: (c) => examples(c),
      "examples-on-types": (c) => c.pr && !examples(c) && !c.docs && !c.is("website_only"),
    },
  },
  lint: {
    run: (c) => !c.docs || (c.pr && c.is("examples_affected")),
    shards: (c) => (c.out.lint_files === "__ALL__" ? LINT_ALL_SHARDS : ["rest"]),
  },
  "promise-counts": {
    run: (c) => (c.pr || c.event === "push") && !c.docs && promiseShards(c).length > 0,
    matrix: (c) => ({ include: promiseShards(c) }),
  },
  "chat-tests": {
    gate: "chat_affected",
    run: (c) => chat(c),
  },
  "chat-system-tests": {
    gate: "chat_affected",
    run: (c) => chat(c),
  },
  "repo-checks": {
    gate: "unit_tests_affected",
    run: (c) => !c.docs && c.is("unit_tests_affected"),
    steps: {
      build: (c) => !onePackage(c),
      full: (c) => !onePackage(c) && !c.is("package_only"),
      tree: (c) => !onePackage(c) && c.is("package_only"),
      narrow: (c) => onePackage(c),
    },
  },
  "unit-tests": {
    gate: "unit_tests_affected",
    run: (c) =>
      suitesOptIn(c) && !c.docs && c.is("unit_tests_affected") && c.out.unit_packages !== "none",
    shards: (c) => {
      const packages = (c.out.unit_packages ?? "").split(" ").filter(Boolean);
      return packages.length > 0 && packages.length <= 5 ? [1] : [1, 2];
    },
  },
  "leaf-tests": {
    run: (c) =>
      suitesOptIn(c) && !c.docs && Object.values(LANES["leaf-tests"].steps).some((step) => step(c)),
    steps: {
      rack: (c) => c.is("rack_affected"),
      actioncable: (c) => c.is("actioncable_affected"),
      actionview: (c) => c.is("actionview_affected"),
      "tse-compiler": (c) => c.is("tse_compiler_affected"),
    },
  },
  "actionpack-tests": {
    gate: "actionpack_affected",
    run: (c) => suitesOptIn(c) && !c.docs && c.is("actionpack_affected"),
  },
  "system-tests": {
    gate: "actionpack_affected",
    run: (c) =>
      suitesOptIn(c) &&
      !c.docs &&
      (c.is("actionpack_affected") ||
        c.is("trailties_affected") ||
        c.is("system_affected") ||
        c.ar),
  },
  "ember-tests": {
    gate: "ember_affected",
    run: (c) => suitesOptIn(c) && !c.docs && c.is("ember_affected"),
  },
  "playground-smoke": {
    gate: "actionpack_affected",
    run: (c) => LANES["system-tests"].run(c),
    matrix: (c) => ({ "regexp-modifiers": c.sat("compat") ? ["on", "off"] : ["on"] }),
  },
  "trailties-tests": {
    gate: "trailties_affected",
    run: (c) =>
      suitesOptIn(c) && !c.docs && (c.is("trailties_affected") || c.is("actioncable_only")),
    steps: {
      full: (c) => !c.is("thor_only") && !c.is("actioncable_only"),
      thor: (c) => c.is("thor_only"),
      actioncable: (c) => c.is("actioncable_only"),
    },
  },
  "generated-app-tests": {
    gate: "generated_app_affected",
    run: (c) =>
      c.label("run-vite-bundle") ||
      c.release ||
      weekly(c) ||
      (nightly(c) && (c.is("generated_app_affected") || c.is("trailties_affected") || c.ar)) ||
      (c.pr && suitesOptIn(c) && !c.docs && c.is("generated_app_affected")),
    steps: { "vite-bundle": (c) => c.sweep || c.label("run-vite-bundle") || c.release },
  },
  quickstart: {
    gate: "release",
    run: (c) =>
      weekly(c) ||
      c.release ||
      (nightly(c) && (c.is("trailties_affected") || c.ar)) ||
      (c.pr && suitesOptIn(c) && !c.docs && c.is("generators_affected")),
  },
  "trails-tsc-tests": {
    gate: "trails_tsc_affected",
    run: (c) => !c.docs && (c.is("trails_tsc_affected") || c.is("tse_compiler_affected")),
  },
  "standalone-ar-install": {
    gate: "activerecord_affected",
    run: (c) =>
      offPush(c) &&
      (nightly(c) || !c.docs) &&
      (arSuite(c, "activerecord-cli") || c.is("trails_tsc_affected")),
  },
  "parity-standalone": {
    gate: "parity_package_affected",
    run: (c) => offPush(c) && (nightly(c) || !c.docs) && c.is("parity_package_affected"),
  },
  "activestorage-cloud-tests": {
    gate: "activerecord_affected",
    sat: "activestorage",
    run: (c) => activestorage(c),
  },
  "activestorage-s3-public-tests": {
    gate: "activerecord_affected",
    sat: "activestorage",
    run: (c) => c.s3PublicRole && (!c.pr || !c.fork) && activestorage(c),
  },
  "actioncable-redis-tests": {
    gate: "actioncable_affected",
    sat: "actioncable",
    run: (c) => actioncable(c),
  },
  "redis-client-tests": {
    gate: "actioncable_affected",
    sat: "actioncable",
    run: (c) => actioncable(c),
  },
  "actioncable-postgres-tests": {
    gate: "actioncable_affected",
    sat: "actioncable",
    run: (c) => actioncable(c),
  },
  "trailties-postgres-tests": {
    gate: "release",
    run: (c) => trailtiesPostgres(c) || generatedPackages(c),
    matrix: (c) => ({ suite: trailtiesPostgres(c) ? ["multi-dbs", "rest"] : ["rest"] }),
  },
  "trailties-maria-tests": {
    gate: "release",
    run: (c) =>
      weekly(c) ||
      (nightly(c) && c.is("trailties_affected")) ||
      (!c.docs && c.label("run-trailties-maria")),
  },
  website: {
    gate: "website_affected",
    run: (c) =>
      weekly(c) ||
      (nightly(c) && c.is("website_affected")) ||
      (c.pr && !c.docs && (c.is("website_affected") || c.is("website_label"))),
  },
  "rails-comparison": {
    gate: "comparison_affected",
    run: (c) => !c.docs && c.is("comparison_affected") && !c.out.comparison_scope,
  },
  "rails-comparison-scoped": {
    gate: "comparison_affected",
    run: (c) => !c.docs && c.is("comparison_affected") && !!c.out.comparison_scope,
  },
  ...Object.fromEntries(
    [
      "schema-parity-rails",
      "schema-parity-trails",
      "schema-parity-diff",
      "query-parity-frozen-at",
      "query-parity-rails",
      "query-parity-trails",
      "query-parity-diff",
    ].map((job) => [job, { gate: "parity_sqlite", run: (c) => !c.docs && c.is("parity_sqlite") }]),
  ),
  papers: {
    gate: "papers_affected",
    run: (c) => c.is("papers_affected"),
  },
  "sqlite-tests": {
    gate: "activerecord_affected",
    run: (c) => !c.docs && c.ar && dbAdaptersOptIn(c),
    shards: (c) => (c.arScope && !c.arScope.includes(" ") ? [1] : FULL),
  },
  "sqlite-mem-tests": {
    gate: "activerecord_affected",
    run: (c) =>
      (nightly(c) && c.ar) ||
      (!c.docs &&
        c.ar &&
        (c.sweep ||
          c.out.sqlite_mem_affected === "true" ||
          c.label("run-sqlite-mem") ||
          c.release)),
    shards: () => [1, 2, 3, 4],
  },
  "postgres-tests": {
    gate: "activerecord_affected",
    run: (c) => !c.docs && c.ar && c.out.sqlite_only !== "true" && dbAdaptersOptIn(c),
    shards: (c) => (c.arScope && !c.arScope.includes(" ") ? [1] : FULL),
  },
  "maria-tests": {
    gate: "activerecord_affected",
    run: (c) =>
      (nightly(c) && c.ar) ||
      (offPush(c) &&
        !c.docs &&
        c.ar &&
        c.out.sqlite_only !== "true" &&
        (!c.pr ||
          c.out.db_adapter_affected === "true" ||
          c.label("run-db-adapters") ||
          c.label("run-full-ci") ||
          c.release)),
    shards: (c) => (c.arScope && !c.arScope.includes(" ") ? [1] : FULL),
  },
  "maria-prepared-tests": {
    gate: "activerecord_affected",
    run: (c) =>
      (nightly(c) && c.ar) ||
      (!c.docs &&
        c.ar &&
        (weekly(c) ||
          (c.pr && (c.is("mysql2_affected") || c.label("run-mysql-prepared") || c.release)))),
    shards: () => [1, 2, 3, 4],
  },
  "mysql-tests": {
    gate: "activerecord_affected",
    disabled: true,
    run: (c) => !c.docs && c.ar,
  },
  "bun-tests": {
    gate: "release",
    run: (c) =>
      weekly(c) ||
      (nightly(c) && (c.ar || c.is("unit_tests_affected"))) ||
      c.label("run-bun") ||
      c.release,
    shards: () => FULL,
  },
  "ar-sqlite-coverage": {
    gate: "activerecord_affected",
    disabled: true,
    run: (c) => !c.docs && c.ar,
  },
  "ar-cli-coverage": {
    gate: "activerecord_affected",
    disabled: true,
    run: (c) => !c.docs && c.ar,
  },
};

function nightly(c) {
  return c.schedule === NIGHTLY;
}

/** The weekly sweep and workflow_dispatch: everything runs. */
function weekly(c) {
  return c.sweep && !nightly(c);
}

/** A lane cut from pushes to main: the nightly runs it once its inputs changed. */
function offPush(c) {
  return c.event !== "push";
}

function trailtiesPostgres(c) {
  return (
    weekly(c) ||
    (nightly(c) && c.is("trailties_affected")) ||
    (!c.docs && c.label("run-trailties-postgres"))
  );
}

function generatedPackages(c) {
  return c.pr && suitesOptIn(c) && !c.docs && c.is("generated_packages_affected");
}

function promiseShards(c) {
  return c.event === "push" ? PROMISE_SHARDS : JSON.parse(c.out.promise_shards || "[]");
}

function examples(c) {
  return offPush(c) && c.is("examples_affected");
}

function chat(c) {
  return weekly(c) || ((nightly(c) || c.pr) && c.is("chat_affected"));
}

function actioncable(c) {
  return (
    offPush(c) && (nightly(c) || !c.docs) && c.sat("actioncable") && c.is("actioncable_affected")
  );
}

function arCore(c) {
  return c.ar && c.arScope === "";
}

function arSuite(c, suite) {
  return arCore(c) || (c.ar && c.arScope.split(" ").includes(`packages/${suite}`));
}

function onePackage(c) {
  return c.is("thor_only") || c.is("actioncable_only") || c.is("website_only");
}

function activestorage(c) {
  return (
    offPush(c) &&
    (nightly(c) || !c.docs) &&
    c.sat("activestorage") &&
    c.ar &&
    (c.arScope === "" || c.arScope.includes("packages/activestorage"))
  );
}

/** A draft PR defers the sharded suites unless run-full-ci or a release opts it in. */
function suitesOptIn(c) {
  return !c.pr || c.draft === false || c.label("run-full-ci") || c.release;
}

/** A draft PR defers the SQL lanes unless an adapter path, a label or a release opts it in. */
function dbAdaptersOptIn(c) {
  return (
    !c.pr ||
    c.draft === false ||
    c.out.db_adapter_affected === "true" ||
    c.label("run-db-adapters") ||
    c.label("run-full-ci") ||
    c.release
  );
}

/**
 * @param {object} input
 * @param {Record<string, string>} input.changes the `changes` job's outputs
 * @param {string} input.event github.event_name
 * @param {string} [input.schedule] github.event.schedule
 * @param {boolean | null} [input.draft] whether the PR is a draft now
 * @param {boolean} [input.fork] the PR's head is another repository
 * @param {string[]} [input.labels] the PR's label names
 */
export function plan({
  changes,
  event,
  schedule = "",
  draft = null,
  fork = false,
  labels = [],
  s3PublicRole = true,
}) {
  const satLanes = ` ${changes.sat_lanes ?? ""} `;
  const c = {
    out: changes,
    is: (name) => changes[name] === "true",
    docs: changes.docs_only === "true",
    ar: changes.activerecord_affected === "true",
    release: changes.release === "true",
    arScope: changes.ar_scope ?? "",
    pr: event === "pull_request",
    event,
    sweep: event === "schedule" || event === "workflow_dispatch",
    schedule,
    draft,
    fork,
    s3PublicRole,
    label: (name) => labels.includes(name),
    sat: (lane) => satLanes.includes(` ${lane} `),
  };
  const lanes = {};
  for (const [job, lane] of Object.entries(LANES)) {
    const entry = { run: !lane.disabled && lane.run(c) };
    if (lane.shards) entry.matrix = { shard: lane.shards(c) };
    if (lane.matrix) entry.matrix = lane.matrix(c);
    if (lane.steps) {
      entry.steps = Object.fromEntries(
        Object.entries(lane.steps).map(([name, step]) => [name, step(c)]),
      );
    }
    lanes[job] = entry;
  }
  return { lanes, ar_scope: c.arScope };
}

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 28 });
}

function diffNames(base, head, filter, cwd) {
  try {
    return git(["diff", "--name-only", ...filter, `${base}...${head}`], cwd)
      .split("\n")
      .filter(Boolean);
  } catch {
    return null;
  }
}

/**
 * The head of the newest scheduled run that ran to the end (a nightly or the
 * weekly sweep, which runs everything), newest first, or "" when none did: a
 * cancelled run tested nothing, and neither did a failed one whose plan never
 * ran, so their commits stay in the next window.
 *
 * @param {{ databaseId: number, headSha: string, conclusion: string | null }[]} runs
 * @param {(run: { databaseId: number }) => boolean} planned the run's `Plan lanes` job passed
 */
export function pickNightlyBase(runs, planned) {
  return (
    runs.find((r) => r.conclusion === "success" || (r.conclusion === "failure" && planned(r)))
      ?.headSha ?? ""
  );
}

/** main as the last completed scheduled run tested it, or "" (run everything). */
function lastNightlyBase(head, cwd) {
  try {
    const runs = JSON.parse(
      execFileSync(
        "gh",
        ["run", "list", "-w", "ci.yml", "-e", "schedule", "-b", "main", "-L", "30"].concat([
          "--json",
          "databaseId,headSha,conclusion",
        ]),
        { cwd, encoding: "utf8" },
      ),
    );
    const planned = ({ databaseId }) =>
      JSON.parse(
        execFileSync("gh", ["run", "view", String(databaseId), "--json", "jobs"], {
          cwd,
          encoding: "utf8",
        }),
      ).jobs.some((job) => job.name === "Plan lanes" && job.conclusion === "success");
    const base = pickNightlyBase(runs, planned);
    if (base) git(["merge-base", "--is-ancestor", base, head], cwd);
    return base;
  } catch {
    return "";
  }
}

/** The `changes` job's filter step: gate outputs for BASE...HEAD. */
function gatesFromGit({ base, head, event, schedule, labels, cwd, paths = null }) {
  if (event === "schedule" && schedule === NIGHTLY) base = lastNightlyBase(head, cwd);
  const zero = !base || /^0+$/.test(base);
  const files = paths ?? (zero ? null : diffNames(base, head, ["--no-renames"], cwd));
  if (files === null && !zero) {
    console.error("git diff failed (base may be unreachable after force-push): running everything");
  }
  const acmr =
    paths ?? (files === null ? null : diffNames(base, head, ["--diff-filter=ACMR"], cwd));
  let versionChanged = false;
  if (event === "pull_request") {
    const version = (rev) => {
      try {
        return JSON.parse(git(["show", `${rev}:packages/trails/package.json`], cwd)).version;
      } catch {
        return undefined;
      }
    };
    versionChanged = version(base) !== version(head);
  }
  const additive = (file) => {
    if (zero) return false;
    const body = git(["diff", "--unified=0", `${base}...${head}`, "--", file], cwd);
    return isAdditiveRegistration(file, body, files);
  };
  return {
    ...gates({ files, acmr, event, schedule, labels, versionChanged, additive }),
    diff_base: zero ? "" : base,
  };
}

/**
 * The gates `plan()` reads, without the changed-file lists: an env value over
 * Linux's 128 KiB per-string limit fails the `plan` step.
 */
export function planInput(outputs) {
  const { prettier_files: _prettier, lint_files: lintFiles, diff_base: _base, ...rest } = outputs;
  return lintFiles === "__ALL__" ? { ...rest, lint_files: lintFiles } : rest;
}

/** GITHUB_OUTPUT lines, with a heredoc for a multi-line value. */
function outputLines(outputs) {
  return Object.entries(outputs)
    .map(([k, v]) =>
      String(v).includes("\n") ? `${k}<<__PLAN_EOF__\n${v}\n__PLAN_EOF__` : `${k}=${v}`,
    )
    .join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const labels = (JSON.parse(env.PR_LABELS || "null") ?? []).map((l) =>
    typeof l === "string" ? l : l.name,
  );
  if (process.argv[2] === "gates") {
    const paths = process.argv.slice(3);
    const outputs = gatesFromGit({
      base: env.BASE ?? "",
      head: env.HEAD ?? "",
      event: env.EVENT_NAME ?? "",
      schedule: env.EVENT_SCHEDULE ?? "",
      labels,
      paths: paths.length > 0 ? paths : null,
    });
    console.log(outputLines({ ...outputs, plan_input: JSON.stringify(planInput(outputs)) }));
  } else {
    const draft = env.PR_DRAFT === "true" ? true : env.PR_DRAFT === "false" ? false : null;
    const result = plan({
      changes: {
        ...JSON.parse(env.CHANGES || readFileSync(0, "utf8")),
        ...Object.fromEntries(
          Object.entries(env)
            .filter(([k]) => k.startsWith("CHANGES_"))
            .map(([k, v]) => [k.slice("CHANGES_".length).toLowerCase(), v]),
        ),
      },
      event: env.EVENT_NAME ?? "",
      schedule: env.EVENT_SCHEDULE ?? "",
      draft,
      fork: env.PR_FORK === "true",
      s3PublicRole: env.S3_PUBLIC_ROLE !== "false",
      labels,
    });
    console.log(`lanes=${JSON.stringify(result.lanes)}`);
    console.log(`ar_scope=${result.ar_scope}`);
  }
}
