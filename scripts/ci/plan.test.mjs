import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LANES, NIGHTLY, plan } from "./plan.mjs";
import { readManifests, sqlLanes } from "./sql-lanes.mjs";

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

/** The jobs the plan runs, sorted, each with its shard list when it has one. */
function running(input) {
  const { lanes } = plan(input);
  return Object.entries(lanes)
    .filter(([, l]) => l.run)
    .map(([job, l]) => (l.matrix ? `${job}${JSON.stringify(l.matrix.shard)}` : job))
    .sort();
}

const READY_PR = { event: "pull_request", draft: false };
const DRAFT_PR = { event: "pull_request", draft: true };

describe("plan: SQL lanes", () => {
  it("runs sqlite, postgres and maria in full on a ready PR touching the core", () => {
    expect(running({ ...READY_PR, changes: changes() })).toEqual([
      "maria-tests[1,2,3]",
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
      "maria-tests[1]",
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
        "maria-prepared-tests",
        "maria-tests[1,2,3]",
        "postgres-tests[1,2,3]",
        "sqlite-mem-tests[1,2]",
        "sqlite-tests[1,2,3]",
      ]);
    }
    const pr = (labels, over) => running({ ...READY_PR, labels, changes: changes(over) });
    expect(pr(["run-sqlite-mem"])).toContain("sqlite-mem-tests[1,2]");
    expect(pr([], { sqlite_mem_affected: "true" })).toContain("sqlite-mem-tests[1,2]");
    expect(pr(["run-mysql-prepared"])).toContain("maria-prepared-tests");
    expect(pr(["run-bun"])).toContain("bun-tests[1,2,3]");
    expect(pr([])).not.toContain("sqlite-mem-tests[1,2]");
  });

  it("runs a push to main in full, without the second passes", () => {
    expect(running({ event: "push", changes: changes() })).toEqual([
      "maria-tests[1,2,3]",
      "postgres-tests[1,2,3]",
      "sqlite-tests[1,2,3]",
    ]);
  });

  it("runs sqlite-mem-tests and bun-tests on the nightly, whose changes output is docs-only", () => {
    expect(
      running({ event: "schedule", schedule: NIGHTLY, changes: changes({ docs_only: "true" }) }),
    ).toEqual(["bun-tests[1,2,3]", "sqlite-mem-tests[1,2]"]);
  });

  it("runs no gated lane when its gate output is false", () => {
    const exceptions = { "sqlite-mem-tests": { schedule: NIGHTLY } };
    const gated = Object.entries(LANES).filter(([job]) => job !== "bun-tests");
    for (const [job, lane] of gated) {
      for (const event of ["pull_request", "push", "schedule", "workflow_dispatch"]) {
        const input = {
          event,
          draft: false,
          labels: ["run-db-adapters", "run-sqlite-mem", "run-mysql-prepared", "run-bun"],
          changes: changes({ [lane.gate]: "false" }),
        };
        expect(plan(input).lanes[job].run, `${job} on ${event}`).toBe(false);
        if (exceptions[job]) {
          expect(plan({ ...input, ...exceptions[job] }).lanes[job].run).toBe(true);
        }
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
    [
      ["packages/activerecord/lib/relation.ts"],
      ["maria-tests[1,2,3]", "postgres-tests[1,2,3]", "sqlite-tests[1,2,3]"],
    ],
    [["packages/ruby-compat/lib/a.ts"], ["sqlite-tests[1,2,3]"]],
    [["packages/devise/lib/a.ts"], ["maria-tests[1]", "postgres-tests[1]", "sqlite-tests[1]"]],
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
    expect(lanes["maria-prepared-tests"]).toEqual({ run: false });
  });
});
