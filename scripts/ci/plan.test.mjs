import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LANES,
  NIGHTLY,
  OPT_IN_LABELS,
  PROMISE_SHARDS,
  PACKAGE_GATES,
  gates,
  isAdditiveRegistration,
  pickNightlyBase,
  plan,
  laneClosure,
  planInput,
} from "./plan.mjs";
import { changedTypes } from "../../packages/parity/lib/unknown-count.ts";
import { readManifests, sqlLanes } from "./sql-lanes.mjs";
import ciYml from "../../.github/workflows/ci.yml?raw";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "plan.mjs");

const changes = (over = {}) => ({
  docs_only: "false",
  activerecord_affected: "true",
  ar_scope: "",
  sqlite_only: "false",
  db_adapter_affected: "false",
  sqlite_mem_affected: "false",
  release: "false",
  ...over,
});

const SQL_JOBS = [
  "sqlite-tests",
  "sqlite-mem-tests",
  "postgres-tests",
  "maria-tests",
  "maria-prepared-tests",
  "mysql-tests",
  "bun-tests",
  "ar-sqlite-coverage",
  "ar-cli-coverage",
];

/** The jobs the plan runs, sorted, each with its shard list when it has one. */
function running(input, jobs = SQL_JOBS) {
  const { lanes } = plan(input);
  return Object.entries(lanes)
    .filter(([job, l]) => l.run && jobs.includes(job))
    .map(([job, l]) => (l.matrix ? `${job}${JSON.stringify(l.matrix.shard)}` : job))
    .sort();
}

const READY_PR = { event: "pull_request", draft: false };
const DRAFT_PR = { event: "pull_request", draft: true };

describe("plan: SQL lanes", () => {
  it("runs sqlite and postgres in full on a ready PR touching the core", () => {
    expect(running({ ...READY_PR, changes: changes() })).toEqual([
      "postgres-tests[1,2,3]",
      "sqlite-tests[1,2,3]",
    ]);
  });

  it("defers the adapter lanes on a draft PR unless an adapter path, label or release opts in", () => {
    expect(running({ ...DRAFT_PR, changes: changes() })).toEqual([]);
    const adapters = ["maria-tests[1,2,3]", "postgres-tests[1,2,3]", "sqlite-tests[1,2,3]"];
    expect(running({ ...DRAFT_PR, changes: changes({ db_adapter_affected: "true" }) })).toEqual(
      adapters,
    );
    expect(running({ ...DRAFT_PR, labels: ["run-db-adapters"], changes: changes() })).toEqual(
      adapters,
    );
    expect(running({ ...DRAFT_PR, labels: ["run-full-ci"], changes: changes() })).toEqual(adapters);
    const release = running({ ...DRAFT_PR, changes: changes({ release: "true" }) });
    expect(release).toEqual(expect.arrayContaining([...adapters, "bun-tests[1,2,3]"]));
  });

  it("narrows the sharded lanes to one leg when the scope is a downstream package", () => {
    expect(running({ ...READY_PR, changes: changes({ ar_scope: "packages/devise" }) })).toEqual([
      "postgres-tests[1]",
      "sqlite-tests[1]",
    ]);
    expect(plan({ ...READY_PR, changes: changes({ ar_scope: "packages/devise" }) }).ar_scope).toBe(
      "packages/devise",
    );
  });

  it("keeps a foundation-only diff on SQLite", () => {
    expect(running({ ...READY_PR, changes: changes({ sqlite_only: "true" }) })).toEqual([
      "sqlite-tests[1,2,3]",
    ]);
  });

  it("runs nothing when activerecord is unaffected or the diff is docs-only", () => {
    expect(running({ ...READY_PR, changes: changes({ activerecord_affected: "false" }) })).toEqual(
      [],
    );
    expect(running({ ...READY_PR, changes: changes({ docs_only: "true" }) })).toEqual([]);
  });

  it("runs the second passes on a sweep, by label, or for an inMemoryDb diff", () => {
    for (const event of ["schedule", "workflow_dispatch"]) {
      expect(running({ event, changes: changes() })).toEqual([
        "bun-tests[1,2,3]",
        "maria-prepared-tests[1,2,3,4]",
        "maria-tests[1,2,3]",
        "postgres-tests[1,2,3]",
        "sqlite-mem-tests[1,2,3,4]",
        "sqlite-tests[1,2,3]",
      ]);
    }
    const pr = (labels, over) => running({ ...READY_PR, labels, changes: changes(over) });
    expect(pr(["run-sqlite-mem"])).toContain("sqlite-mem-tests[1,2,3,4]");
    expect(pr([], { sqlite_mem_affected: "true" })).toContain("sqlite-mem-tests[1,2,3,4]");
    expect(pr(["run-mysql-prepared"])).toContain("maria-prepared-tests[1,2,3,4]");
    expect(pr(["run-bun"])).toContain("bun-tests[1,2,3]");
    expect(pr([])).not.toContain("sqlite-mem-tests[1,2,3,4]");
  });

  it("runs the prepared-statement lane on a PR that changes packages/mysql2", () => {
    const lane = (files, over = {}) => {
      const out = gates({ files, event: "pull_request", ...over });
      return plan({ ...DRAFT_PR, changes: planInput(out) }).lanes["maria-prepared-tests"].run;
    };
    expect(lane(["packages/mysql2/lib/client.ts"])).toBe(true);
    expect(lane(["packages/mysql2/package.json"])).toBe(true);
    expect(lane(["packages/activerecord/lib/base.ts"])).toBe(false);
    expect(lane(["scripts/ci/plan.mjs"])).toBe(false);
    expect(running({ event: "push", changes: changes({ mysql2_affected: "true" }) })).not.toContain(
      "maria-prepared-tests[1,2,3,4]",
    );
  });

  it("runs a push to main in full, without the second passes", () => {
    expect(running({ event: "push", changes: changes() })).toEqual([
      "postgres-tests[1,2,3]",
      "sqlite-tests[1,2,3]",
    ]);
  });

  it("runs sqlite-mem-tests and bun-tests on the nightly, whose changes output is docs-only", () => {
    expect(
      running({ event: "schedule", schedule: NIGHTLY, changes: changes({ docs_only: "true" }) }),
    ).toEqual([
      "bun-tests[1,2,3]",
      "maria-prepared-tests[1,2,3,4]",
      "maria-tests[1,2,3]",
      "sqlite-mem-tests[1,2,3,4]",
    ]);
    expect(
      running({
        event: "schedule",
        schedule: NIGHTLY,
        changes: changes({ docs_only: "true", activerecord_affected: "false" }),
      }),
    ).toEqual([]);
  });

  it("runs no gated lane when its gate output is false", () => {
    const gated = Object.entries(LANES).filter(
      ([job]) => SQL_JOBS.includes(job) && job !== "bun-tests",
    );
    for (const [job, lane] of gated) {
      for (const event of ["pull_request", "push", "schedule", "workflow_dispatch"]) {
        const input = {
          event,
          draft: false,
          labels: ["run-db-adapters", "run-sqlite-mem", "run-mysql-prepared", "run-bun"],
          changes: changes({ [lane.gate]: "false" }),
        };
        expect(plan(input).lanes[job].run, `${job} on ${event}`).toBe(false);
        expect(plan({ ...input, schedule: NIGHTLY }).lanes[job].run, `${job} nightly`).toBe(false);
      }
    }
  });

  it("evaluates a disabled lane's own rule", () => {
    for (const [job, lane] of Object.entries(LANES).filter(([, l]) => l.disabled)) {
      expect(lane.run({ docs: false, ar: true, out: {}, label: () => false }), job).toBe(true);
    }
  });

  it("never runs a disabled lane", () => {
    const disabled = Object.entries(LANES).filter(([, l]) => l.disabled);
    expect(disabled.map(([job]) => job).sort()).toEqual([
      "ar-cli-coverage",
      "ar-sqlite-coverage",
      "mysql-tests",
    ]);
    const { lanes } = plan({ event: "workflow_dispatch", changes: changes() });
    expect(disabled.every(([job]) => lanes[job].run === false)).toBe(true);
  });
});

describe("plan composed with sqlLanes on the workspace graph", () => {
  const manifests = readManifests();
  const lanesFor = (files, over = {}) =>
    running({
      ...READY_PR,
      changes: changes({
        ...Object.fromEntries(
          Object.entries(sqlLanes(files, manifests)).map(([k, v]) => [k, String(v)]),
        ),
        ...over,
      }),
    });

  it.each([
    [["packages/activerecord/lib/relation.ts"], ["postgres-tests[1,2,3]", "sqlite-tests[1,2,3]"]],
    [["packages/ruby-compat/lib/a.ts"], ["sqlite-tests[1,2,3]"]],
    [["packages/devise-invitable/lib/a.ts"], ["postgres-tests[1]", "sqlite-tests[1]"]],
    [["packages/devise-passwordless/lib/a.ts"], ["postgres-tests[1]", "sqlite-tests[1]"]],
    [["packages/devise-security/lib/a.ts"], ["postgres-tests[1,2,3]", "sqlite-tests[1,2,3]"]],
    [["packages/paper-trail/lib/a.ts"], ["postgres-tests[1]", "sqlite-tests[1]"]],
    [["packages/strong-migrations/lib/a.ts"], ["postgres-tests[1]", "sqlite-tests[1]"]],
    [["packages/devise/lib/a.ts"], ["postgres-tests[1,2,3]", "sqlite-tests[1,2,3]"]],
    [["packages/actionpack/lib/a.ts"], ["postgres-tests[1,2,3]", "sqlite-tests[1,2,3]"]],
    [["packages/website/lib/a.ts"], []],
  ])("%j", (files, expected) => {
    expect(lanesFor(files)).toEqual(expected);
  });
});

describe("plan CLI", () => {
  it("reads the changes outputs and event from the environment", () => {
    const { stdout } = spawnSync(process.execPath, [SCRIPT], {
      env: {
        ...process.env,
        CHANGES: JSON.stringify(changes({ ar_scope: "packages/devise" })),
        EVENT_NAME: "pull_request",
        EVENT_SCHEDULE: "",
        PR_DRAFT: "true",
        PR_LABELS: JSON.stringify([{ name: "run-db-adapters" }]),
      },
      encoding: "utf8",
    });
    const out = Object.fromEntries(
      stdout
        .trim()
        .split("\n")
        .map((l) => l.split(/=(.*)/s, 2)),
    );
    expect(out.ar_scope).toBe("packages/devise");
    const lanes = JSON.parse(out.lanes);
    expect(lanes["postgres-tests"]).toEqual({ run: true, matrix: { shard: [1] } });
    expect(lanes["maria-prepared-tests"]).toEqual({ run: false, matrix: { shard: [1, 2, 3, 4] } });
  });
});

/** Every gate on: what a cross-cutting diff produces on a pull_request. */
const ALL_ON = {
  docs_only: "false",
  activerecord_affected: "true",
  ar_scope: "",
  sqlite_only: "false",
  db_adapter_affected: "true",
  actionpack_affected: "true",
  actionview_affected: "true",
  rack_affected: "true",
  actioncable_affected: "true",
  trailties_affected: "true",
  ember_affected: "true",
  system_affected: "true",
  trails_tsc_affected: "true",
  tse_compiler_affected: "true",
  unit_tests_affected: "true",
  website_affected: "true",
  comparison_affected: "true",
  examples_affected: "true",
  chat_affected: "true",
  generators_affected: "true",
  generated_app_affected: "true",
  generated_packages_affected: "true",
  parity_package_affected: "true",
  thor_only: "false",
  actioncable_only: "false",
  website_only: "false",
  unit_packages: "",
  release: "false",
  website_label: "false",
  parity_sqlite: "false",
  papers_affected: "false",
  promise_shards: '[{"shard":"rest","filter":"--except a"}]',
  sat_lanes: "activestorage actioncable compat",
  comparison_scope: "",
  lint_files: "a.ts",
};
const ALL_OFF = Object.fromEntries(
  Object.entries(ALL_ON).map(([k, v]) => [k, v === "true" ? "false" : v]),
);

/** One lane's `run`, per event shape. */
function runs(job, changes, over = {}) {
  return plan({ ...READY_PR, changes, ...over }).lanes[job].run;
}

const EVENTS = {
  ready: READY_PR,
  draft: DRAFT_PR,
  push: { event: "push" },
  schedule: { event: "schedule", schedule: "0 6 * * 1" },
  dispatch: { event: "workflow_dispatch" },
};

/** `run` for each event shape, and with each opt-in label on a draft PR. */
function matrixFor(job, changes) {
  const out = {};
  for (const [name, input] of Object.entries(EVENTS)) out[name] = runs(job, changes, input);
  for (const label of OPT_IN_LABELS)
    out[label] = runs(job, changes, { ...DRAFT_PR, labels: [label] });
  return out;
}

const SUITE_DEFERRED = {
  ready: true,
  draft: false,
  push: true,
  schedule: true,
  dispatch: true,
  ...Object.fromEntries(OPT_IN_LABELS.map((l) => [l, l === "run-full-ci"])),
};
const UNDEFERRED = Object.fromEntries(Object.keys(SUITE_DEFERRED).map((k) => [k, true]));
/** A lane cut from pushes to main: the nightly runs it instead. */
const OFF_PUSH = { ...UNDEFERRED, push: false };

describe("plan: ci-plan-actionpack-actionview-lanes", () => {
  it("defers actionpack-tests and system-tests on a draft, and runs them on their gate", () => {
    for (const job of ["actionpack-tests", "system-tests"]) {
      expect(matrixFor(job, ALL_ON), job).toEqual(SUITE_DEFERRED);
      expect(runs(job, ALL_OFF), job).toBe(false);
    }
    expect(matrixFor("ember-tests", ALL_ON)).toEqual(SUITE_DEFERRED);
    expect(runs("ember-tests", { ...ALL_OFF, ember_affected: "true" })).toBe(true);
    const ap = { ...ALL_OFF, actionpack_affected: "true" };
    expect(runs("actionpack-tests", ap)).toBe(true);
    expect(runs("system-tests", { ...ALL_OFF, trailties_affected: "true" })).toBe(true);
    expect(runs("system-tests", { ...ALL_OFF, activerecord_affected: "true" })).toBe(true);
    expect(runs("actionpack-tests", { ...ap, docs_only: "true" })).toBe(false);
    expect(runs("actionpack-tests", { ...ap, release: "true" }, DRAFT_PR)).toBe(true);
  });

  it("runs the actionview step and the compat playground smoke from their own gates", () => {
    const av = plan({ ...READY_PR, changes: { ...ALL_OFF, actionview_affected: "true" } }).lanes;
    expect(av["leaf-tests"]).toMatchObject({ run: true, steps: { actionview: true, rack: false } });
    const sys = (sat) =>
      plan({ ...READY_PR, changes: { ...ALL_ON, sat_lanes: sat } }).lanes["playground-smoke"]
        .matrix;
    expect(sys("compat")).toEqual({ "regexp-modifiers": ["on", "off"] });
    expect(sys("activestorage")).toEqual({ "regexp-modifiers": ["on"] });
  });
});

describe("plan: ci-plan-trailties-lanes", () => {
  it("defers trailties-tests on a draft and narrows a thor-only or actioncable-only diff", () => {
    expect(matrixFor("trailties-tests", ALL_ON)).toEqual(SUITE_DEFERRED);
    const steps = (over) =>
      plan({ ...READY_PR, changes: { ...ALL_ON, ...over } }).lanes["trailties-tests"];
    expect(steps({}).steps).toEqual({ full: true, thor: false, actioncable: false });
    expect(steps({ thor_only: "true" }).steps).toEqual({
      full: false,
      thor: true,
      actioncable: false,
    });
    const cable = steps({ trailties_affected: "false", actioncable_only: "true" });
    expect(cable).toEqual({
      run: true,
      steps: { full: false, thor: false, actioncable: true },
    });
    expect(runs("trailties-tests", ALL_OFF)).toBe(false);
  });

  it("runs generated-app-tests on its gates, and run-vite-bundle opts a draft in", () => {
    const expected = { ...SUITE_DEFERRED, push: false, "run-vite-bundle": true };
    expect(matrixFor("generated-app-tests", ALL_ON)).toEqual(expected);
    expect(runs("generated-app-tests", ALL_OFF)).toBe(false);
    expect(
      runs(
        "generated-app-tests",
        { ...ALL_OFF, docs_only: "true" },
        {
          ...DRAFT_PR,
          labels: ["run-vite-bundle"],
        },
      ),
    ).toBe(true);
    const vite = (input) =>
      plan({ changes: ALL_ON, ...input }).lanes["generated-app-tests"].steps["vite-bundle"];
    expect(vite(READY_PR)).toBe(false);
    expect(vite(EVENTS.schedule)).toBe(true);
    expect(vite({ ...READY_PR, labels: ["run-vite-bundle"] })).toBe(true);
    expect(vite(EVENTS.push)).toBe(false);
  });

  it.each([
    "packages/inertia/lib/generators/inertia/install/install-generator.ts",
    "packages/vite-trails/lib/tag-helpers.ts",
    "packages/trailties/lib/generators/trails/app/templates/vite.config.ts.tt",
    "scripts/generated-app-smoke.sh",
    "scripts/generated-app-inertia.mjs",
  ])("runs generated-app-tests on a ready PR and a nightly that change %s", (file) => {
    const changes = gates({ files: [file], event: "pull_request", manifests: readManifests() });
    expect(runs("generated-app-tests", changes)).toBe(true);
    expect(runs("generated-app-tests", changes, DRAFT_PR)).toBe(false);
    const nightly = { event: "schedule", schedule: NIGHTLY };
    const since = gates({ files: [file], ...nightly, manifests: readManifests() });
    expect(runs("generated-app-tests", since, nightly)).toBe(true);
  });

  it("runs the rest of trailties-postgres-tests on a ready PR that changes a generated app's packages", () => {
    const lane = (file, input = READY_PR) =>
      plan({
        ...input,
        changes: planInput(
          gates({ files: [file], event: "pull_request", manifests: readManifests() }),
        ),
      }).lanes["trailties-postgres-tests"];
    for (const file of [
      "packages/trailties/lib/generators/trails/app/templates/package.json.tt",
      "packages/trailties/lib/generators/app-base.ts",
      "packages/trailties/lib/generators/database.ts",
      "packages/trailties/lib/generators/trails/db/system/change/change-generator.ts",
      "packages/trailties/test/application/bin-setup.test.ts",
    ]) {
      expect(lane(file), file).toEqual({ run: true, matrix: { suite: ["rest"] } });
      expect(lane(file, DRAFT_PR).run, file).toBe(false);
      expect(lane(file, { ...DRAFT_PR, labels: ["run-trailties-postgres"] }), file).toEqual({
        run: true,
        matrix: { suite: ["multi-dbs", "rest"] },
      });
    }
    for (const file of [
      "packages/trailties/lib/engine.ts",
      "packages/trailties/lib/generators/trails/app/templates/vite.config.ts.tt",
      "packages/trailties/lib/generators/trails/model/model-generator.ts",
      "scripts/ci/plan.mjs",
    ])
      expect(lane(file).run, file).toBe(false);
  });

  it("runs each trailties database lane in full on a sweep or its label only", () => {
    const changes = { ...ALL_ON, generated_packages_affected: "false" };
    for (const over of [EVENTS.schedule, EVENTS.dispatch])
      expect(plan({ changes: ALL_ON, ...over }).lanes["trailties-postgres-tests"].matrix).toEqual({
        suite: ["multi-dbs", "rest"],
      });
    for (const db of ["postgres", "maria"]) {
      const expected = Object.fromEntries(
        Object.keys(SUITE_DEFERRED).map((k) => [
          k,
          ["schedule", "dispatch", `run-trailties-${db}`].includes(k),
        ]),
      );
      expect(matrixFor(`trailties-${db}-tests`, changes)).toEqual(expected);
    }
  });
});

describe("plan: ci-plan-actioncable-lanes", () => {
  it("runs both actioncable lanes on their gate and satellite lane, on every event", () => {
    for (const job of ["actioncable-redis-tests", "actioncable-postgres-tests"]) {
      expect(matrixFor(job, ALL_ON), job).toEqual(OFF_PUSH);
      expect(runs(job, { ...ALL_ON, actioncable_affected: "false" }), job).toBe(false);
      expect(runs(job, { ...ALL_ON, sat_lanes: "activestorage compat" }), job).toBe(false);
      expect(runs(job, { ...ALL_ON, docs_only: "true" }), job).toBe(false);
    }
  });
});

describe("plan: ci-plan-rack-lanes", () => {
  it("runs leaf-tests for a rack change alone, its rack step only", () => {
    const rack = { ...ALL_OFF, rack_affected: "true" };
    expect(matrixFor("leaf-tests", rack)).toEqual(SUITE_DEFERRED);
    expect(plan({ ...READY_PR, changes: rack }).lanes["leaf-tests"].steps).toEqual({
      rack: true,
      actioncable: false,
      actionview: false,
      "tse-compiler": false,
    });
    expect(runs("leaf-tests", ALL_OFF)).toBe(false);
  });
});

describe("plan: ci-plan-lint-shards", () => {
  it("lints the changed files on one shard, and every path on ten", () => {
    const lint = (lintFiles, input = READY_PR) =>
      plan({ ...input, changes: { ...ALL_ON, lint_files: lintFiles } }).lanes.lint;
    expect(lint("a.ts")).toEqual({ run: true, matrix: { shard: ["rest"] } });
    expect(lint("__ALL__").matrix.shard).toEqual([
      ...Array.from({ length: 9 }, (_, i) => `packages-${i + 1}`),
      "rest",
    ]);
    expect(matrixFor("lint", ALL_ON)).toEqual(UNDEFERRED);
    expect(runs("lint", { ...ALL_OFF, docs_only: "true" })).toBe(false);
    const app = { ...ALL_OFF, docs_only: "true", examples_affected: "true" };
    expect(runs("lint", app)).toBe(true);
  });

  it("starts the promise-count shards pr_lanes chose on a PR, and every one on a push", () => {
    const entry = plan({ ...READY_PR, changes: ALL_ON }).lanes["promise-counts"];
    expect(entry).toEqual({
      run: true,
      matrix: { include: [{ shard: "rest", filter: "--except a" }] },
    });
    const expected = Object.fromEntries(
      Object.keys(UNDEFERRED).map((k) => [k, !["schedule", "dispatch"].includes(k)]),
    );
    expect(matrixFor("promise-counts", ALL_ON)).toEqual(expected);
    expect(runs("promise-counts", { ...ALL_ON, promise_shards: "[]" })).toBe(false);

    const push = { event: "push" };
    const none = { ...ALL_ON, promise_shards: "" };
    expect(plan({ ...push, changes: none }).lanes["promise-counts"]).toEqual({
      run: true,
      matrix: { include: PROMISE_SHARDS },
    });
    expect(runs("promise-counts", { ...none, docs_only: "true" }, push)).toBe(false);
  });

  it("counts the website's promises on a website-only PR and push", () => {
    const files = ["packages/website/lib/a.ts"];
    const manifests = readManifests();
    const script = new URL("./pr-scope.sh", import.meta.url).pathname;
    const scope = spawnSync("bash", [script, "--files", files[0]], { encoding: "utf8" }).stdout;
    const promise_shards = /^promise_shards=(.*)$/m.exec(scope)[1];

    const changes = { ...gates({ files, event: "pull_request", manifests }), promise_shards };
    expect(changes.website_only).toBe("true");
    const lane = plan({ ...DRAFT_PR, changes }).lanes["promise-counts"];
    expect(lane.run).toBe(true);
    expect(lane.matrix.include.map(({ shard }) => shard)).toEqual(["rest-3"]);

    const pushed = gates({ files, event: "push", manifests });
    expect(runs("promise-counts", pushed, { event: "push" })).toBe(true);
  });

  it("runs the standalone parity job for every change under packages/parity", () => {
    const affected = (file) =>
      gates({ files: [file], event: "pull_request", manifests: readManifests() })
        .parity_package_affected;
    for (const file of [
      "packages/app-parity/lib/a.ts",
      "packages/parity/lib/a.ts",
      "packages/parity/eslint/a.mjs",
      "packages/parity/README.md",
      "packages/parity/package.json",
      "packages/connection-pool/lib/a.ts",
      "scripts/parity-standalone/run.sh",
      "vendor/sources.lock.json",
    ])
      expect(affected(file), file).toBe("true");
    expect(affected("packages/ruby-compat/lib/symbol.ts")).toBe("false");
  });

  it("runs the standalone parity job nightly for a change to a package it packs", () => {
    const affected = (file) =>
      gates({ files: [file], event: "schedule", schedule: NIGHTLY, manifests: readManifests() })
        .parity_package_affected;
    for (const name of ["ruby-compat", "did-you-mean", "zeitwerk", "vitest-matchers"])
      expect(affected(`packages/${name}/lib/a.ts`), name).toBe("true");
    expect(affected("packages/jwt/lib/jwt.ts")).toBe("false");
  });

  it("lints everything on a non-PR event or a changed rule input", () => {
    const lintFiles = (files, event = "pull_request") =>
      gates({ files, event, manifests: readManifests() }).lint_files;
    expect(lintFiles(["packages/a/lib/a.ts", "packages/a/README.md"])).toBe("packages/a/lib/a.ts");
    expect(lintFiles(["packages/a/lib/a.ts"], "push")).toBe("__ALL__");
    expect(lintFiles(["eslint/x.mjs"])).toBe("__ALL__");
    expect(lintFiles(null)).toBe("__ALL__");
  });
});

describe("plan: ci-plan-remaining-lanes", () => {
  const CASES = {
    "build-and-typecheck": UNDEFERRED,
    "repo-checks": UNDEFERRED,
    "unit-tests": SUITE_DEFERRED,
    "leaf-tests": SUITE_DEFERRED,
    "trails-tsc-tests": UNDEFERRED,
    "standalone-ar-install": OFF_PUSH,
    "parity-standalone": OFF_PUSH,
    "activestorage-cloud-tests": OFF_PUSH,
    website: OFF_PUSH,
    "chat-tests": OFF_PUSH,
    "chat-system-tests": OFF_PUSH,
    "rails-comparison": UNDEFERRED,
  };
  it.each(Object.entries(CASES))("pins %s on every event and label", (job, expected) => {
    expect(matrixFor(job, ALL_ON)).toEqual(expected);
    const docs = {
      ...ALL_ON,
      docs_only: "true",
      examples_affected: "false",
      chat_affected: "false",
    };
    expect(runs(job, docs)).toBe(false);
  });

  it("runs no gated lane when every gate is off", () => {
    const off = Object.entries(plan({ ...READY_PR, changes: ALL_OFF }).lanes)
      .filter(([, l]) => l.run)
      .map(([job]) => job);
    expect(off).toEqual(["build-and-typecheck", "lint", "promise-counts"]);
  });

  it("runs quickstart on a sweep, a release or a ready PR that touches the generators", () => {
    const expected = Object.fromEntries(
      Object.keys(UNDEFERRED).map((k) => [k, ["schedule", "dispatch", "release"].includes(k)]),
    );
    expect(matrixFor("quickstart", ALL_OFF)).toEqual({ ...expected, release: false });
    expect(runs("quickstart", { ...ALL_OFF, release: "true" }, DRAFT_PR)).toBe(true);
    const generators = { ...ALL_OFF, generators_affected: "true" };
    expect(runs("quickstart", generators)).toBe(true);
    expect(runs("quickstart", generators, DRAFT_PR)).toBe(false);
    expect(runs("quickstart", generators, EVENTS.push)).toBe(false);
    expect(runs("quickstart", { ...generators, docs_only: "true" })).toBe(false);
    expect(runs("quickstart", { ...ALL_ON, generators_affected: "false" })).toBe(false);
  });

  it.each(["parity/unscoped.ts", "parity/baseline.json", "parity.config.ts"])(
    "runs the whole comparison on a PR that changes only %s",
    (file) => {
      const changes = gates({ files: [file], event: "pull_request", manifests: readManifests() });
      expect(changes.comparison_affected).toBe("true");
      expect(runs("rails-comparison", changes, DRAFT_PR)).toBe(true);
    },
  );

  it.each(["parity/unscoped.ts", "parity/baseline.json", "parity.config.ts"])(
    "runs the whole Repo Checks suite, with unported-files.test.ts, on a PR that changes only %s",
    (file) => {
      const changes = gates({ files: [file], event: "pull_request", manifests: readManifests() });
      const lane = plan({ ...DRAFT_PR, changes }).lanes["repo-checks"];
      expect(lane.run).toBe(true);
      expect(lane.steps).toMatchObject({ full: true, tree: false, narrow: false });
    },
  );

  it("splits the comparison on comparison_scope", () => {
    const scoped = { ...ALL_ON, comparison_scope: "jwt" };
    expect(runs("rails-comparison", scoped)).toBe(false);
    expect(runs("rails-comparison-scoped", scoped)).toBe(true);
    expect(runs("rails-comparison-scoped", ALL_ON)).toBe(false);
  });

  it("shards unit-tests by how many packages it runs", () => {
    const shards = (unit) =>
      plan({ ...READY_PR, changes: { ...ALL_ON, unit_packages: unit } }).lanes["unit-tests"];
    expect(shards("").matrix.shard).toEqual([1, 2]);
    expect(shards("packages/a packages/b").matrix.shard).toEqual([1]);
    expect(shards("none").run).toBe(false);
  });

  it("shards a scoped SQL lane once its scope holds more than one suite", () => {
    const shards = (scope) =>
      plan({ ...READY_PR, changes: { ...ALL_ON, ar_scope: scope, db_adapter_affected: "true" } })
        .lanes;
    const wide = shards("packages/actiontext packages/activestorage packages/turbo");
    for (const lane of ["sqlite-tests", "postgres-tests", "maria-tests"])
      expect(wide[lane].matrix.shard).toEqual([1, 2, 3]);
    expect(shards("packages/devise")["postgres-tests"].matrix.shard).toEqual([1]);
  });

  it("keeps the activestorage lanes to their scope and the S3 lane off a fork", () => {
    const as = (over, input = READY_PR) =>
      plan({ ...input, changes: { ...ALL_ON, ...over } }).lanes;
    expect(as({ ar_scope: "packages/devise" })["activestorage-cloud-tests"].run).toBe(false);
    expect(as({ ar_scope: "packages/activestorage" })["activestorage-cloud-tests"].run).toBe(true);
    expect(as({}, { ...READY_PR, fork: true })["activestorage-s3-public-tests"].run).toBe(false);
    expect(as({}, { ...EVENTS.schedule, fork: true })["activestorage-s3-public-tests"].run).toBe(
      true,
    );
  });

  it("runs the parity chain and papers on their own outputs", () => {
    const lanes = plan({ ...READY_PR, changes: { ...ALL_OFF, parity_sqlite: "true" } }).lanes;
    const parity = Object.keys(lanes).filter((j) => /^(schema|query)-parity-/.test(j));
    expect(parity).toHaveLength(7);
    expect(parity.every((j) => lanes[j].run)).toBe(true);
    expect(runs("papers", { ...ALL_OFF, papers_affected: "true", docs_only: "true" })).toBe(true);
  });
});

describe("gates: the changes job's outputs", () => {
  const manifests = readManifests();
  const at = (files, over = {}) => gates({ files, event: "pull_request", manifests, ...over });

  it.each(["packages/actionview/lib/x.ts", "packages/actionview/test/fixtures/x.tse"])(
    "an actionview-only PR touching %s runs the leaf actionview step, not trails-tsc-tests",
    (file) => {
      const changes = at([file]);
      expect(changes.actionview_affected).toBe("true");
      expect(changes.trails_tsc_affected).toBe("false");
      const lanes = plan({ ...READY_PR, changes }).lanes;
      expect(lanes["leaf-tests"].steps.actionview).toBe(true);
      expect(lanes["trails-tsc-tests"].run).toBe(false);
    },
  );

  it("the leaf actionview step runs the tse stand-in test", () => {
    const file = "packages/trails-tsc/test/plugins/tse-stand-in.test.ts";
    const stand = import.meta.glob("../../packages/trails-tsc/test/plugins/tse-stand-in.test.ts");
    expect(Object.keys(stand)).toHaveLength(1);
    const step = ciYml.split("- name: Action View tests\n")[1].split("- name:")[0];
    expect(step).toMatch(new RegExp(`run: pnpm vitest run .*${file.replaceAll(".", "\\.")}`));
  });

  it("forces every gate on a non-PR event or with no reliable diff", () => {
    for (const input of [{ event: "push" }, { event: "schedule" }, { files: null }]) {
      const out = at(["docs/a.md"], input);
      expect(out.trailties_affected, JSON.stringify(input)).toBe("true");
      expect(out.db_adapter_affected).toBe("true");
    }
  });

  it.each([
    "pnpm-lock.yaml",
    "tsconfig.base.json",
    "vitest.config.ts",
    ".github/workflows/ci.yml",
    ".github/actions/setup-pnpm/action.yml",
    "package.json",
    "scripts/start-worktree.sh",
  ])("sweeps %s into every package gate", (file) => {
    const out = at([file]);
    for (const gate of Object.keys(PACKAGE_GATES)) expect(out[gate], gate).toBe("true");
    expect(out.activerecord_affected).toBe("true");
  });

  it("does not sweep the carved-out scripts or vendor/ into the package gates", () => {
    expect(at(["scripts/tasks/a.ts"]).trailties_affected).toBe("false");
    expect(at(["vendor/rails/v8.1.4.1/a.rb"]).trailties_affected).toBe("false");
  });

  it("runs both generator suites for the range owners they read", () => {
    const out = at(["scripts/deps/range-owners.json"]);
    expect(out.trailties_affected).toBe("true");
    expect(out.ar_scope.split(" ")).toContain("packages/activerecord-cli");
    const { lanes } = plan({ event: "pull_request", draft: false, changes: planInput(out) });
    expect(lanes["trailties-tests"].run).toBe(true);
    expect(lanes["sqlite-tests"].run).toBe(true);
  });

  it("runs flipper's memcached, generator and system tests on a flipper-only change", () => {
    const out = at(["packages/flipper/lib/adapters/dalli.ts"]);
    const changes = { ...planInput(out), sat_lanes: "actioncable" };
    const { lanes } = plan({ event: "pull_request", draft: false, changes });
    for (const lane of ["actioncable-redis-tests", "unit-tests", "system-tests"]) {
      expect(lanes[lane].run, lane).toBe(true);
    }
    expect(out.unit_packages.split(" ")).toContain("packages/flipper");
    expect(lanes["trailties-tests"].run).toBe(false);
  });

  it("runs devise-webauthn's Redis test on a devise-webauthn-only change", () => {
    const out = at(["packages/devise-webauthn/lib/webauthn/challenge-stores/cache.ts"]);
    const changes = { ...planInput(out), sat_lanes: "actioncable" };
    const { lanes } = plan({ event: "pull_request", draft: false, changes });
    expect(lanes["actioncable-redis-tests"].run).toBe(true);
  });

  it("hands plan() the gates without the changed-file lists", () => {
    const files = Array.from({ length: 5000 }, (_, i) => `packages/jwt/lib/f${i}.ts`);
    const out = at(files);
    const input = JSON.stringify(planInput(out));
    expect(input.length).toBeLessThan(8192);
    expect(plan({ event: "pull_request", draft: false, changes: JSON.parse(input) }).lanes).toEqual(
      plan({ event: "pull_request", draft: false, changes: out }).lanes,
    );
    expect(planInput(at(["eslint/no-raw-sql.mjs"])).lint_files).toBe("__ALL__");
  });

  it("skips the public-bucket S3 lane where its role variable is unset", () => {
    const changes = { ...ALL_ON, sat_lanes: "activestorage" };
    const lane = (s3PublicRole) =>
      plan({ ...EVENTS.schedule, changes, s3PublicRole }).lanes["activestorage-s3-public-tests"]
        .run;
    expect(lane(true)).toBe(true);
    expect(lane(false)).toBe(false);
  });

  it("merges the plan step's CHANGES_* values over the filter gates", () => {
    const out = at(["packages/actioncable/lib/a.ts"]);
    const run = (extra) =>
      JSON.parse(
        spawnSync("node", [fileURLToPath(new URL("./plan.mjs", import.meta.url))], {
          encoding: "utf8",
          env: {
            ...process.env,
            CHANGES: JSON.stringify(planInput(out)),
            EVENT_NAME: "pull_request",
            PR_DRAFT: "false",
            ...extra,
          },
        })
          .stdout.split("\n")
          .find((l) => l.startsWith("lanes="))
          .slice("lanes=".length),
      );
    expect(run({})["actioncable-redis-tests"].run).toBe(false);
    const lanes = run({
      CHANGES_SAT_LANES: "actioncable",
      CHANGES_PROMISE_SHARDS: '[{"shard":"a"}]',
      CHANGES_PAPERS_AFFECTED: "true",
    });
    expect(lanes["actioncable-redis-tests"].run).toBe(true);
    expect(lanes["promise-counts"].run).toBe(true);
    expect(lanes.papers.run).toBe(true);
  });

  it("sweeps a change to the gate logic itself into every package gate", () => {
    const out = at(["scripts/ci/plan.mjs"]);
    for (const gate of Object.keys(PACKAGE_GATES)) expect(out[gate], gate).toBe("true");
    expect(at(["scripts/ci/plan.test.mjs"]).trailties_affected).toBe("false");
  });

  it("sweeps a change to the AR shard queue into the activerecord gate", () => {
    expect(at(["scripts/ci/ar-shard-queue.mts"]).activerecord_affected).toBe("true");
    expect(at(["scripts/ci/ar-shard-claims.mts"]).activerecord_affected).toBe("true");
  });

  it("does not sweep an additive registration into the package gates", () => {
    const out = at(["pnpm-lock.yaml", "packages/rack-proxy/package.json"], {
      additive: (f) => f === "pnpm-lock.yaml",
    });
    expect(out.rack_affected).toBe("true");
    expect(out.trailties_affected).toBe("false");
  });

  it("reads an additive hunk by its shape", () => {
    const files = ["tsconfig.json", "packages/x/a.ts"];
    expect(isAdditiveRegistration("tsconfig.json", '+    { "path": "packages/x" },', files)).toBe(
      true,
    );
    expect(isAdditiveRegistration("tsconfig.json", '+    { "path": "packages/y" },', files)).toBe(
      false,
    );
    expect(isAdditiveRegistration("tsconfig.json", '-  "strict": true', files)).toBe(false);
    expect(isAdditiveRegistration("tsconfig.json", "", files)).toBe(false);
    expect(isAdditiveRegistration("pnpm-lock.yaml", "", files)).toBe(true);
    expect(isAdditiveRegistration("package.json", "+ x", files)).toBe(false);
  });

  it("marks a release by label or by a version bump, and opts the parity suites in", () => {
    expect(at(["a.ts"], { labels: ["release"] })).toMatchObject({
      release: "true",
      website_label: "true",
      parity_sqlite: "true",
    });
    expect(at(["a.ts"], { versionChanged: true }).release).toBe("true");
    expect(at(["a.ts"], { labels: ["run-parity-mysql"] })).toMatchObject({
      release: "false",
      parity_sqlite: "false",
      parity_mysql: "true",
    });
    expect(at(["a.ts"], { event: "push", labels: ["release"] }).release).toBe("false");
  });

  it("turns the nightly into a docs-only run with no parity", () => {
    expect(at(["a.ts"], { event: "schedule", schedule: NIGHTLY })).toMatchObject({
      docs_only: "true",
      parity_sqlite: "false",
    });
  });
});

describe("graph-derived package gates", () => {
  const manifests = readManifests();

  const DROPPED = {
    actionpack_affected: ["bcrypt"],
    actionview_affected: [],
    trailties_affected: [],
    ember_affected: [],
    system_affected: [],
    rack_affected: [],
    actioncable_affected: [],
  };
  const REGEX_LISTS = {
    actionpack_affected:
      "actionpack actionview activemodel bcrypt activesupport rack rack-cache rack-test date did-you-mean i18n msgpack nokogiri ruby-compat tzinfo vitest-matchers",
    actionview_affected: "actionview autolink activesupport date vitest-matchers",
    trailties_affected:
      "trailties actioncable actionmailer actionpack actionview activerecord arel activejob activemodel bcrypt activesupport globalid rack rack-cache date did-you-mean thor trails-tsc tsc-core vitest-matchers",
    system_affected: "flipper",
    ember_affected:
      "ember-cli-trails actionpack actionview activesupport nokogiri rack rackup rake ruby-compat trailties vitest-matchers",
    rack_affected:
      "rack rack-attack rack-cors rack-protection rack-proxy rack-session rack-cache rack-test rack-timeout rackup redis warden activesupport dalli date vitest-matchers",
    actioncable_affected:
      "actioncable actionpack actionview activemodel activerecord arel activesupport bcrypt dalli date did-you-mean html-sanitizer i18n msgpack nokogiri rack rack-attack rack-session rack-test redis ruby-compat tse-compiler vitest-matchers",
  };

  it.each(Object.keys(PACKAGE_GATES))(
    "%s covers its old hand list but the pinned drops",
    (gate) => {
      const derived = laneClosure(PACKAGE_GATES[gate], manifests);
      const missing = REGEX_LISTS[gate].split(" ").filter((p) => !derived.has(p));
      expect(missing.sort()).toEqual(DROPPED[gate]);
    },
  );

  it("names only workspace packages as suites", () => {
    for (const suites of Object.values(PACKAGE_GATES)) {
      for (const suite of suites) expect(manifests.has(suite), suite).toBe(true);
    }
  });

  it("needs no registration for a new package's dependents", () => {
    const fake = new Map(manifests);
    fake.set("actionpack", {
      ...manifests.get("actionpack"),
      dependencies: { ...manifests.get("actionpack").dependencies, "@blazetrails/brand-new": "*" },
    });
    fake.set("brand-new", {});
    const out = gates({
      files: ["packages/brand-new/lib/a.ts"],
      event: "pull_request",
      manifests: fake,
    });
    expect(out.actionpack_affected).toBe("true");
  });
});

describe("example and website gates on a pull request", () => {
  const at = (files, event = "pull_request") => gates({ files, event, manifests: readManifests() });

  it("a package-only change fires neither", () => {
    const out = at(["packages/activerecord/src/base.ts", "packages/trails-tsc/src/index.ts"]);
    expect(out.examples_affected).toBe("false");
    expect(out.website_affected).toBe("false");
  });

  it("pages.yml runs the repo checks that hold its paths to the site build", () => {
    const changes = at([".github/workflows/pages.yml"]);
    const lane = plan({ event: "pull_request", draft: true, changes }).lanes["repo-checks"];
    expect([lane.run, lane.steps.build]).toEqual([true, true]);
  });

  it("their own paths fire them", () => {
    expect(at(["examples/chat/app/x.ts"]).examples_affected).toBe("true");
    expect(at(["packages/website/docs/x.ts"]).website_affected).toBe("true");
    expect(at(["packages/website/docs/guides/a.md"]).examples_affected).toBe("true");
    expect(at(["packages/website/playground/main.ts"]).examples_affected).toBe("true");
    expect(at(["examples/chat/app/x.ts"]).chat_affected).toBe("true");
    expect(at(["examples/twitter-clone/app/x.ts"]).chat_affected).toBe("false");
  });

  const typechecks = (files, was, now, event = "pull_request") => {
    const { steps } = plan({ event, draft: true, changes: at(files, event) }).lanes[
      "build-and-typecheck"
    ];
    const changed = changedTypes(new Map([["a.d.ts", was]]), new Map([["a.d.ts", now]]));
    return steps.examples || (steps["examples-on-types"] && changed.length > 0);
  };

  it("a package change type-checks the examples only when it changes public types", () => {
    const files = [
      "packages/devise/test/app/views/devise.trails.test.ts",
      "packages/libxml2-wasm/README.md",
      "packages/libxml2-wasm/package.json",
      "packages/nokogiri/lib/xml/node.ts",
    ];
    const was = "export declare class Node { text(): string; }";
    const now = "export declare class Node { text(): string | null; }";
    expect(typechecks(files, was, now)).toBe(true);
    expect(typechecks(files, was, `/** The text. */ ${was}`)).toBe(false);
    expect(typechecks(files, was, now, "push")).toBe(false);
    expect(typechecks(["examples/chat/app/x.ts"], was, was)).toBe(true);
    expect(typechecks(["packages/website/docs/x.ts"], was, now)).toBe(false);
    expect(typechecks(["packages/browser-runtime/lib/generate.ts"], was, was)).toBe(true);
  });

  it("a change to a compiler's source type-checks the examples, and to its tests does not", () => {
    const same = "export declare const a: string;";
    for (const file of [
      "packages/trails-tsc/lib/build-views.ts",
      "packages/tsc-core/lib/program.ts",
      "packages/tse-compiler/lib/compile.ts",
      "packages/activerecord-cli/lib/type-virtualization/virtualize.ts",
      "packages/activerecord-cli/lib/tsc-wrapper/cli.ts",
    ]) {
      expect(typechecks([file], same, same), file).toBe(true);
    }
    for (const file of [
      "packages/trails-tsc/test/build-views.test.ts",
      "packages/tsc-core/test/program.test.ts",
      "packages/tse-compiler/test/compile.test.ts",
      "packages/activerecord-cli/test/type-virtualization/virtualize.trails.test.ts",
      "packages/activerecord-cli/lib/init.ts",
    ]) {
      expect(typechecks([file], same, same), file).toBe(false);
    }
  });

  it("the nightly widens them to the packages they depend on", () => {
    const nightly = (files) =>
      gates({ files, event: "schedule", schedule: NIGHTLY, manifests: readManifests() });
    const pkg = nightly(["packages/trails-tsc/src/index.ts"]);
    expect(pkg.examples_affected).toBe("true");
    expect(pkg.website_affected).toBe("true");
    expect(pkg.chat_affected).toBe("true");
    expect(pkg.docs_only).toBe("true");
    const ar = nightly(["packages/devise/lib/a.ts"]);
    expect(ar.ar_scope).toBe("");
    expect(nightly(["packages/activerecord/lib/a.ts"]).website_affected).toBe("true");
    const docs = nightly(["docs/a.md"]);
    expect(docs.examples_affected).toBe("false");
    expect(docs.activerecord_affected).toBe("false");
  });

  it("a push fires both", () => {
    const out = at(["packages/activerecord/src/base.ts"], "push");
    expect(out.examples_affected).toBe("true");
    expect(out.website_affected).toBe("true");
  });
});

describe("pickNightlyBase", () => {
  it("diffs from the newest scheduled run that ran to the end", () => {
    const runs = [
      { databaseId: 4, headSha: "d", conclusion: null },
      { databaseId: 3, headSha: "c", conclusion: "cancelled" },
      { databaseId: 2, headSha: "b", conclusion: "failure" },
      { databaseId: 1, headSha: "a", conclusion: "failure" },
      { databaseId: 0, headSha: "z", conclusion: "success" },
    ];
    expect(pickNightlyBase(runs, () => true)).toBe("b");
    expect(pickNightlyBase(runs, (r) => r.databaseId !== 2)).toBe("a");
    expect(pickNightlyBase(runs, () => false)).toBe("z");
    expect(
      pickNightlyBase([{ databaseId: 3, headSha: "c", conclusion: "cancelled" }], () => true),
    ).toBe("");
    expect(pickNightlyBase([], () => true)).toBe("");
  });
});

describe("gates from git", () => {
  it("keeps a renamed file's old path, so a move to docs is not docs-only", async () => {
    const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
    const os = await import("node:os");
    const dir = await mkdtemp(path.join(os.tmpdir(), "plan-rename-"));
    try {
      const env = { ...process.env };
      delete env.GIT_DIR;
      delete env.GIT_INDEX_FILE;
      delete env.GIT_WORK_TREE;
      const sh = (...args) => {
        const r = spawnSync("git", ["-c", "commit.gpgsign=false", ...args], {
          cwd: dir,
          encoding: "utf8",
          env,
        });
        if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
        return r.stdout.trim();
      };
      sh("init", "-q");
      sh("config", "user.email", "t@t");
      sh("config", "user.name", "t");
      await mkdir(path.join(dir, "packages/x/src"), { recursive: true });
      await writeFile(path.join(dir, "packages/x/src/a.ts"), "export const a = 1;\n".repeat(20));
      sh("add", "-A");
      sh("commit", "-qm", "base");
      const base = sh("rev-parse", "HEAD");
      await mkdir(path.join(dir, "docs"));
      sh("mv", "packages/x/src/a.ts", "docs/a.md");
      sh("commit", "-qm", "move");
      const head = sh("rev-parse", "HEAD");
      const { stdout } = spawnSync(process.execPath, [SCRIPT, "gates"], {
        cwd: dir,
        encoding: "utf8",
        env: { ...env, BASE: base, HEAD: head, EVENT_NAME: "pull_request" },
      });
      expect(stdout).toContain("docs_only=false");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
