import { describe, it, expect } from "vitest";
import {
  changedPackages,
  isCurrent,
  objectsAt,
  passedUnits,
  plan,
  scopedPlanFiles,
  poolSize,
  runSchedule,
  steps,
  unitInputs,
  unitOutputDir,
  type Schedule,
  type Step,
} from "../lib/changed.js";

const flat = (s: Schedule): Step[] => [...s.first, ...s.units.flat(), ...s.last];
const labels = (s: Schedule): string[] => flat(s).map((step) => step.label);

describe("changedPackages", () => {
  it("collects each packages/* directory once, ignoring files outside packages", () => {
    expect(
      changedPackages([
        "packages/thor/lib/thor.ts",
        "packages/thor/test/thor.test.ts",
        "packages/activemodel/lib/api.ts",
        "scripts/ci/pr-lanes.sh",
        "CLAUDE.md",
      ]),
    ).toEqual(["activemodel", "thor"]);
  });

  it("names an example app, and each gem it ships, by its unit", () => {
    expect(
      changedPackages([
        "examples/chat/app/helpers/messages-helper.ts",
        "examples/chat/packages/surfguard/lib/surfguard.ts",
        "examples/twitter-clone/app/models/user.ts",
      ]),
    ).toEqual(["chat", "surfguard"]);
  });

  it("names the unit a folder is compared as", () => {
    expect(changedPackages(["packages/turbo/lib/a.ts", "packages/website/d.ts"])).toEqual([
      "turbo-rails",
      "website",
    ]);
  });

  it.each([
    ["packages/ruby-compat/lib/racc/parser.ts", ["racc"]],
    ["packages/ruby-compat/lib/object.ts", ["ruby-compat"]],
    ["packages/actionview/lib/rails-dom-testing/assertions.ts", ["rails-dom-testing"]],
    ["packages/activerecord/test/support/connection.ts", ["activerecord-test-support"]],
    ["packages/activerecord/test/cases/base.test.ts", ["activerecord"]],
    ["packages/actionpack/lib/action-dispatch/journey.ts", ["actiondispatch"]],
    ["packages/actionpack/test/action-dispatch/a.test.ts", ["actioncontroller", "actiondispatch"]],
    [
      "packages/actionpack/package.json",
      ["abstractcontroller", "actioncontroller", "actiondispatch", "actionpackversion"],
    ],
    ["packages/html-sanitizer/lib/loofah/scrubber.ts", ["loofah"]],
  ])("compares %s as %j", (file, units) => {
    expect(changedPackages([file])).toEqual(units);
  });
});

describe("scopedPlanFiles", () => {
  it("adds a package.json only for a scope folder no file lies under most closely", () => {
    expect(
      scopedPlanFiles(
        ["examples/chat/packages/surfguard/lib/a.ts"],
        ["examples/chat", "examples/chat/packages/surfguard"],
      ),
    ).toEqual(["examples/chat/packages/surfguard/lib/a.ts", "examples/chat/package.json"]);
    expect(
      scopedPlanFiles(["packages/jwt/lib/jwt.ts"], ["examples/chat", "jwt", "web-push"]),
    ).toEqual([
      "packages/jwt/lib/jwt.ts",
      "examples/chat/package.json",
      "packages/web-push/package.json",
    ]);
  });
});

describe("plan", () => {
  it("runs a changed example app and the gem beside it", () => {
    const files = ["examples/chat/app/models/a.ts", "examples/chat/packages/surfguard/lib/b.ts"];
    expect(plan(files, new Set(["chat", "surfguard"])).run).toEqual(["chat", "surfguard"]);
  });

  it("runs enrolled packages, skips the rest, and flags shared ones", () => {
    const p = plan(
      [
        "packages/activesupport/lib/a.ts",
        "packages/ruby-compat/lib/b.ts",
        "packages/thor/lib/c.ts",
      ],
      new Set(["activesupport", "thor"]),
    );
    expect(p.run).toEqual(["activesupport", "thor"]);
    expect(p.skipped).toEqual(["ruby-compat"]);
    expect(p.shared).toEqual(["activesupport", "ruby-compat"]);
  });
});

describe("steps", () => {
  const p = plan(
    ["packages/activemodel/lib/a.ts", "packages/ruby-compat/lib/b.ts", "packages/thor/lib/c.ts"],
    new Set(["activemodel", "ruby-compat", "thor"]),
  );

  it("runs the repo-wide steps first, each unit's own steps in the pool, and the naming gate last", () => {
    const schedule = steps(p, true);
    expect(schedule.first.map((s) => [s.cmd, ...s.args].join(" "))).toEqual([
      "env API_COMPARE_FORCE=1 pnpm parity:api",
      "pnpm exec tsx packages/parity/lib/api-compare/lint-missing-rails-call-reasons.ts",
      "pnpm exec tsx packages/parity/lib/lint-legacy-script-names.ts",
    ]);
    expect(schedule.units.map((unit) => unit.map((s) => s.label))).toEqual([
      ["activemodel", "activemodel receipts"],
      ["ruby-compat"],
      ["thor"],
    ]);
    expect(schedule.last.map((s) => s.label)).toEqual(["whole Ruby manifest", "naming-shape"]);
    expect(labels(steps(p, false))[0]).toBe("reasons");
  });

  it("gives each unit its own output directory, which its receipt audit reads", () => {
    for (const step of steps(p, false).units.flat()) {
      expect(step.env?.PARITY_OUTPUT_DIR).toBe(unitOutputDir(step.unit!));
    }
    expect(steps(p, false).units.every(([s]) => s.env?.COMPARISON_UNSCOPED_RAN === "1")).toBe(true);
  });

  it("runs the naming-shape gate for a package that is not enrolled", () => {
    const p = plan(["packages/website/lib/a.ts"], new Set(["thor"]));
    expect(labels(steps(p, false))).toEqual(["whole Ruby manifest", "naming-shape"]);
  });
});

describe("runSchedule", () => {
  const step = (label: string): Step => ({ label, cmd: "", args: [] });
  const schedule: Schedule = {
    first: [step("f1"), step("f2")],
    units: [[step("a"), step("a receipts")], [step("b")], [step("c")]],
    last: [step("l1"), step("l2")],
  };

  async function record(jobs: number, failing: string[] = []) {
    const log: string[] = [];
    let running = 0;
    let peak = 0;
    const failed = await runSchedule(schedule, jobs, async ({ label }) => {
      log.push(label);
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, label === "a" ? 20 : 5));
      running--;
      log.push(`/${label}`);
      return failing.includes(label) ? 1 : 0;
    });
    return { log, peak, failed: failed.map((s) => s.label) };
  }

  it("runs the first steps in turn, then the units in the pool, then the last steps in turn", async () => {
    const { log, peak } = await record(2);
    expect(log.slice(0, 4)).toEqual(["f1", "/f1", "f2", "/f2"]);
    expect(log.slice(4, 6)).toEqual(["a", "b"]);
    expect(log.indexOf("a receipts")).toBeGreaterThan(log.indexOf("/a"));
    expect(log.slice(-4)).toEqual(["l1", "/l1", "l2", "/l2"]);
    expect(peak).toBe(2);
  });

  it("ends a unit once, after the last of its own steps", async () => {
    const log: string[] = [];
    await runSchedule(
      schedule,
      3,
      async ({ label }) => {
        await new Promise((resolve) => setTimeout(resolve, label === "a" ? 20 : 5));
        log.push(label);
        return 0;
      },
      (unit) => log.push(`end ${unit[0].label}`),
    );
    expect(log.filter((l) => l.startsWith("end ")).sort()).toEqual(["end a", "end b", "end c"]);
    expect(log.indexOf("end a")).toBe(log.indexOf("a receipts") + 1);
    expect(log.indexOf("l1")).toBeGreaterThan(log.indexOf("end a"));
  });

  it("runs every step in turn with one job", async () => {
    const { log, peak } = await record(1);
    expect(peak).toBe(1);
    expect(log.filter((l) => !l.startsWith("/"))).toEqual(labels(schedule));
  });

  it("runs every step past a failure and answers the failed ones in schedule order", async () => {
    const { log, failed } = await record(3, ["l1", "a", "c", "f1"]);
    expect(failed).toEqual(["f1", "a", "c", "l1"]);
    expect(log).toHaveLength(2 * labels(schedule).length);
  });
});

describe("poolSize", () => {
  it("is a quarter of the cores unless --jobs, then PARITY_CHANGED_JOBS, says otherwise", () => {
    expect(poolSize([], undefined, 24)).toBe(6);
    expect(poolSize([], undefined, 2)).toBe(1);
    expect(poolSize([], "3", 24)).toBe(3);
    expect(poolSize(["--full", "--jobs=1"], "3", 24)).toBe(1);
  });

  it.each(["--jobs", "--jobs=", "--jobs=0", "--jobs=x"])("refuses %s", (flag) => {
    expect(() => poolSize([flag], undefined, 24)).toThrow("--jobs=<n> takes");
  });

  it("names PARITY_CHANGED_JOBS when its value is the bad one", () => {
    expect(() => poolSize([], "x", 24)).toThrow("PARITY_CHANGED_JOBS takes");
  });
});

describe("per-unit results", () => {
  const thor = plan(
    ["packages/thor/lib/a.ts", "packages/rake/lib/b.ts"],
    new Set(["rake", "thor"]),
  );
  const objects = (tree: Record<string, string>) => (_t: string, files: string[]) =>
    Object.fromEntries(files.map((f) => [f, tree[f] ?? ""]));

  it("reruns only the unit whose inputs changed, the repo-wide gates counting against it", () => {
    const schedule = steps(thor, false, new Set(["rake"]));
    expect(labels(schedule)).toEqual([
      "reasons",
      "legacy",
      "thor",
      "whole Ruby manifest",
      "naming-shape",
    ]);
    expect(schedule.first.map((s) => s.unit)).toEqual(["thor", "thor"]);
  });

  it("runs the reasons and legacy gates when every unit is skipped", () => {
    const schedule = steps(thor, false, new Set(["rake", "thor"]));
    expect(schedule.first.map((s) => s.unit)).toEqual([undefined, undefined]);
    expect(labels(schedule)).toEqual(["reasons", "legacy", "whole Ruby manifest", "naming-shape"]);
  });

  it("reads the unit's own folder, its mixin closure and the shared inputs", () => {
    const inputs = unitInputs("thor", ["rake"]);
    expect(inputs).toEqual(
      expect.arrayContaining([
        "packages/thor/lib",
        "packages/thor/parity",
        "packages/rake/lib",
        "packages/ruby-compat/lib",
        "packages/activesupport/lib",
        "packages/parity/lib",
        "parity.config.ts",
        "vendor/sources.lock.json",
        "scripts/ci/bg-gates.mjs",
      ]),
    );
  });

  it("invalidates an entry when a closure package changes", () => {
    const entry = {
      dirs: [],
      inputs: { "packages/thor/lib": "1", "packages/rake/lib": "2" },
      passed: true,
    };
    expect(
      isCurrent(entry, "t", objects({ "packages/thor/lib": "1", "packages/rake/lib": "2" })),
    ).toBe(true);
    expect(
      isCurrent(entry, "t", objects({ "packages/thor/lib": "1", "packages/rake/lib": "3" })),
    ).toBe(false);
  });

  it("invalidates an entry when packages/parity changes", () => {
    const entry = { dirs: [], inputs: { "packages/parity/lib": "p1" }, passed: true };
    expect(isCurrent(entry, "t", objects({ "packages/parity/lib": "p2" }))).toBe(false);
  });

  it("keeps a pass across a test-only edit to a shared tree, and voids it on a source edit", () => {
    const inputs = unitInputs("thor", []);
    for (const tree of ["ruby-compat", "activesupport", "parity"]) {
      expect(inputs).not.toContain(`packages/${tree}`);
      expect(inputs).not.toContain(`packages/${tree}/test`);
      const src = `packages/${tree}/lib`;
      const recorded = Object.fromEntries(inputs.map((f) => [f, "1"]));
      const entry = { dirs: [], inputs: recorded, passed: true };
      expect(isCurrent(entry, "t", objects({ ...recorded, [src]: "2" }))).toBe(false);
    }
  });

  it("skips only a unit whose recorded pass still holds, and none under --force", () => {
    const tree = { "packages/thor/lib": "1", "packages/rake/lib": "2" };
    const result = {
      failed: [],
      units: {
        thor: { dirs: [], inputs: { "packages/thor/lib": "1" }, passed: true },
        rake: { dirs: [], inputs: { "packages/rake/lib": "2" }, passed: false },
      },
    };
    expect([...passedUnits(thor, result, "t", false, objects(tree))]).toEqual(["thor"]);
    expect([...passedUnits(thor, result, "t", true, objects(tree))]).toEqual([]);
  });

  it("reads the unit's dependencies, package files and every package config", () => {
    expect(unitInputs("activerecord", [])).toEqual(
      expect.arrayContaining([
        "packages/arel/lib",
        "packages/activerecord/package.json",
        "packages/thor/parity.config.ts",
        "parity/conventions.ts",
        "tsconfig.json",
        "packages/activerecord/tsconfig.test.json",
        "vendor/mail/bump-ledger",
      ]),
    );
    expect(unitInputs("chat", [])).toEqual(
      expect.arrayContaining(["examples/chat/packages/surfguard/lib"]),
    );
  });

  it("records the object of a directory beside a path inside it", () => {
    const objects = objectsAt("HEAD", ["packages/activesupport", "packages/activesupport/lib"]);
    expect(objects["packages/activesupport"]).toMatch(/^[0-9a-f]{40}$/);
    expect(objects["packages/activesupport/lib"]).toMatch(/^[0-9a-f]{40}$/);
  });
});
