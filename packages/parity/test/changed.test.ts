import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { renderNamingFindings } from "../lib/api-compare/lint-call-args.js";
import { renderAutoTightened } from "../lib/api-compare/unreviewed-ratchet.js";
import { afterEach, describe, it, expect } from "vitest";
import {
  changedPackages,
  failingUnits,
  failuresOf,
  isCurrent,
  isFailingAgain,
  objectsAt,
  passedUnits,
  plan,
  scopedPlanFiles,
  poolSize,
  rerunCommand,
  runSchedule,
  sharing,
  steps,
  unitInputs,
  unitOutputDir,
  type Schedule,
  type Step,
} from "../lib/changed.js";
import {
  failingRows,
  gateFailure,
  gateFailures,
  renderSummary,
  type GateRun,
} from "../lib/changed-summary.js";

const flat = (s: Schedule): Step[] => [...s.again.flat(), ...s.first, ...s.units.flat(), ...s.last];
const LAST = ["whole Ruby manifest", "naming-shape"];
const COUNTS = [
  ...["parity:api:sends", "parity:types:casts", "parity:marks", "parity:import-cycles"],
  "parity:lint:counts",
];
const DEAD_PORTS = "dead-ports (unscoped)";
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
    const schedule = steps(plan(["packages/activemodel/lib/a.ts"], new Set(["activemodel"])), true);
    expect(schedule.first.map(rerunCommand)).toEqual([
      "pnpm exec parity api",
      "pnpm exec parity parity:api:reasons",
      "pnpm exec parity legacy-names",
    ]);
    expect(schedule.last.map((s) => s.label)).toEqual(LAST);
    expect(steps(p, false).units.map((unit) => unit.map((s) => s.label))).toEqual([
      ["activemodel"],
      ["ruby-compat"],
      ["thor"],
      COUNTS,
    ]);
    expect(labels(steps(p, false))[0]).toBe("reasons");
  });

  it("adds the CI checks a ruby-compat change can red under --full, and only then", () => {
    const units = [["activemodel"], ["ruby-compat"], ["thor"], COUNTS, [DEAD_PORTS]];
    const schedule = steps(p, true);
    expect(schedule.first.slice(0, 2).map(rerunCommand)).toEqual([
      "pnpm build",
      "pnpm exec parity api",
    ]);
    const added = schedule.units.slice(units.length);
    expect(added.map((list) => list.map(rerunCommand))).toEqual([
      ["pnpm exec parity parity:api:extra", "pnpm exec parity parity:api:extra:gate"],
      ["pnpm exec parity parity:promises"],
      [
        "pnpm tsx scripts/package-size/measure.ts",
        "pnpm tsx scripts/package-size/bundle-smoke.ts",
        "pnpm tsx scripts/package-size/consumer-types.ts",
      ],
      ["pnpm tsx scripts/boot-graph/measure.mts"],
    ]);
    const ran = new Set(schedule.first.map((s) => s.label));
    for (const { after } of added.flat()) if (after !== undefined) expect(ran).toContain(after);

    expect(steps(p, false).units).toHaveLength(units.length - 1);
    const other = plan(["packages/activesupport/lib/a.ts"], new Set(["activesupport"]));
    expect(labels(steps(other, true))).not.toContain("build");
    const alone = plan(["packages/ruby-compat/lib/b.ts"], new Set(["ruby-compat"]));
    expect(steps(alone, true, new Set(["ruby-compat"])).units).toHaveLength(added.length + 2);
  });

  it("gives each unit its own output directory, and leaves the repo-wide gates out of it", () => {
    const own = steps(p, false).units.slice(0, -1).flat();
    for (const step of own) {
      expect(step.env?.PARITY_OUTPUT_DIR).toBe(unitOutputDir(step.unit!));
      expect(step.args).toContain("--no-repo-wide");
    }
  });

  it("holds the ESLint counts to the merge base, as the lint job holds them to main", () => {
    const step = steps(p, false, new Set(), new Set(), "abc123").units.at(-1)!.at(-1)!;
    expect(rerunCommand(step)).toBe("pnpm exec parity lint:counts --base abc123");
  });

  it("judges the dead-port marks on the whole tree under --full, once the unscoped compare ran", () => {
    const schedule = steps(plan(["packages/thor/lib/c.ts"], new Set(["thor"])), true);
    const step = flat(schedule).find((s) => s.label === DEAD_PORTS)!;
    expect(rerunCommand(step)).toBe("pnpm exec parity parity:api:dead");
    expect(schedule.first.map((s) => s.label)).toContain(step.after);
    expect(labels(steps(p, false))).not.toContain(DEAD_PORTS);
  });

  it("puts the units a gate of their own failed last time before every other step", () => {
    const schedule = steps(p, false, new Set(["thor"]), new Set(["ruby-compat", "thor"]));
    expect(schedule.again.map((unit) => unit.map((s) => s.label))).toEqual([["ruby-compat"]]);
    expect(schedule.units.flat().map((s) => s.label)).toEqual(["activemodel", ...COUNTS]);
    expect(sharing(schedule, 4)).toMatchObject({ lists: 2, atOnce: 2 });
  });

  it("runs the count gates of CI's Preflight job, a failure named and held against a unit", () => {
    const counts = steps(p, false).units.at(-1)!;
    const reruns = ["api:sends", "types:casts", "marks", "import-cycles"].concat(
      "lint:counts --base origin/main",
    );
    expect(counts.map(rerunCommand)).toEqual(reruns.map((gate) => `pnpm exec parity ${gate}`));
    expect(new Set(counts.map((s) => s.unit))).toEqual(new Set(["activemodel"]));
    const output = "send-count gate: 1 file(s) GREW\n  thor/lib/a.ts: 0 → 1\n";
    const [{ unit, failures }] = failuresOf([counts[0]], () => output);
    expect(unit).toBe("repo-wide");
    const [{ gate, rerun }] = failures;
    expect([gate, rerun]).toEqual(["parity:api:sends", "pnpm exec parity api:sends"]);
  });

  it("runs the naming-shape gate after the whole Ruby manifest", () => {
    const step = steps(p, false).last.find((s) => s.label === "naming-shape")!;
    expect(step.after).toBe("whole Ruby manifest");
    expect(rerunCommand(step)).toBe("pnpm exec parity api:naming-shape");
  });

  it("runs the count gates when only a file outside every unit changed", () => {
    const outside = plan(["parity/promise-count-mark.json"], new Set(["thor"]));
    expect(labels(steps(outside, false))).toEqual(COUNTS);
  });

  it("gives the count gates no share of the cores, and streams a lone unit", () => {
    const one = steps(plan(["packages/thor/lib/c.ts"], new Set(["thor"])), false);
    const held = (at: ReturnType<typeof sharing>) => [...at.held].map((s) => s.label);
    expect(sharing(one, 4)).toMatchObject({ lists: 1, atOnce: 1 });
    expect(held(sharing(one, 4))).toEqual(COUNTS);
    const three = sharing(steps(p, false), 2);
    expect(three).toMatchObject({ lists: 3, atOnce: 2 });
    expect(held(three)).toEqual(["activemodel", "ruby-compat", "thor", ...COUNTS]);
    const none = steps(plan([], new Set()), false);
    expect(sharing(none, 4)).toEqual({ lists: 0, atOnce: 0, held: new Set() });
  });

  it("runs the count gates and the naming-shape gate for a package that is not enrolled", () => {
    const p = plan(["packages/website/lib/a.ts"], new Set(["thor"]));
    expect(labels(steps(p, false))).toEqual([...COUNTS, ...LAST]);
  });
});

describe("runSchedule", () => {
  const step = (label: string): Step => ({ label, cmd: "", args: [] });
  const schedule: Schedule = {
    again: [],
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

  describe("with units that failed last time", () => {
    const rerun: Schedule = { ...schedule, again: [[step("x")], [step("y")]] };

    async function ran(failing: string[], again: string[]) {
      const log: string[] = [];
      const failed = await runSchedule(
        rerun,
        1,
        async ({ label }) => {
          log.push(label);
          return failing.includes(label) ? 1 : 0;
        },
        undefined,
        ({ label }) => again.includes(label),
      );
      return { log, failed: failed.map((s) => s.label) };
    }

    it("ends after them when a gate that failed last time fails again", async () => {
      expect(await ran(["x"], ["x"])).toEqual({ log: ["x", "y"], failed: ["x"] });
    });

    it("runs each step once when they pass, or when another gate of theirs fails", async () => {
      expect(await ran([], ["x"])).toEqual({ log: labels(rerun), failed: [] });
      expect(await ran(["x", "a"], [])).toEqual({ log: labels(rerun), failed: ["x", "a"] });
    });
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
    expect(labels(schedule)).toEqual(["reasons", "legacy", "thor", ...COUNTS, ...LAST]);
    expect(schedule.first.map((s) => s.unit)).toEqual(["thor", "thor"]);
  });

  it("runs the reasons and legacy gates when every unit is skipped", () => {
    const schedule = steps(thor, false, new Set(["rake", "thor"]));
    expect(schedule.first.map((s) => s.unit)).toEqual([undefined, undefined]);
    expect(labels(schedule)).toEqual(["reasons", "legacy", ...COUNTS, ...LAST]);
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
      ]),
    );
  });

  it("invalidates an entry when a closure package changes", () => {
    const entry = {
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
    const entry = { inputs: { "packages/parity/lib": "p1" }, passed: true };
    expect(isCurrent(entry, "t", objects({ "packages/parity/lib": "p2" }))).toBe(false);
  });

  it("keeps a pass across a test-only edit to a shared tree, and voids it on a source edit", () => {
    const inputs = unitInputs("thor", []);
    for (const tree of ["ruby-compat", "activesupport", "parity"]) {
      expect(inputs).not.toContain(`packages/${tree}`);
      expect(inputs).not.toContain(`packages/${tree}/test`);
      const src = `packages/${tree}/lib`;
      const recorded = Object.fromEntries(inputs.map((f) => [f, "1"]));
      const entry = { inputs: recorded, passed: true };
      expect(isCurrent(entry, "t", objects({ ...recorded, [src]: "2" }))).toBe(false);
    }
  });

  it("skips only a unit whose recorded pass still holds, and none under --force", () => {
    const tree = { "packages/thor/lib": "1", "packages/rake/lib": "2" };
    const result = {
      units: {
        thor: { inputs: { "packages/thor/lib": "1" }, passed: true },
        rake: { inputs: { "packages/rake/lib": "2" }, passed: false },
      },
    };
    expect([...passedUnits(thor, result, "t", false, objects(tree))]).toEqual(["thor"]);
    expect([...passedUnits(thor, result, "t", true, objects(tree))]).toEqual([]);
  });

  it("reruns first only a unit with a failed gate of its own, and none under --force", () => {
    const failed = { inputs: {}, passed: false };
    const result = { units: { thor: { ...failed, failedGates: ["class-paths"] }, rake: failed } };
    expect([...failingUnits(["rake", "thor"], result, false)]).toEqual(["thor"]);
    expect([...failingUnits(["rake", "thor"], result, true)]).toEqual([]);
    expect(isFailingAgain(result, "thor", ["arity", "class-paths"])).toBe(true);
    expect(isFailingAgain(result, "thor", ["arity"])).toBe(false);
    expect(isFailingAgain(result, "rake", ["arity"])).toBe(false);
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

describe("failingRows", () => {
  it("reads the rows of each form a gate prints", () => {
    expect(failingRows("a ratchet: 1 NEW\nImplement it.\n\n  + thor  a.ts  b  c\n")).toEqual([
      "  + thor  a.ts  b  c",
    ]);
    expect(
      failingRows("log\nError: debt rose:\n  thor/a.ts invented: 0 → 1\n    at main (x.ts:1)\n"),
    ).toEqual(["Error: debt rose:", "  thor/a.ts invented: 0 → 1"]);
    expect(
      failingRows("/r/a.ts\n  1:2  warning  w  r\n  3:4  error  bad  rule\n\n✖ 2 problems\n"),
    ).toEqual(["/r/a.ts:3:4  error  bad  rule"]);
    expect(
      failingRows("parity:api:detached: lib/a.ts:3 — @internal\nparity:api:detached: 1 block\n"),
    ).toEqual(["parity:api:detached: lib/a.ts:3 — @internal"]);
    expect(failingRows("\nparity:changed: legacy\na\nb\n\nc\nd\ne\nf\n")).toEqual([
      "b",
      "c",
      "d",
      "e",
      "f",
    ]);
  });
});

describe("failingRows over a gate's own render", () => {
  it("keeps the rows nested under a counter, as the predicate gate prints them", () => {
    const output =
      "\npredicate-kind gate: 1 package(s) GREW past the committed mark.\nAnswer it.\n\n" +
      "  + thor: mark 0 → current 1\n      thor/base.rb blank? → blank\n\nnote\n    deeper note\n";
    expect(failingRows(output)).toEqual([
      "  + thor: mark 0 → current 1",
      "      thor/base.rb blank? → blank",
    ]);
  });

  it("reads the call-args naming findings from the first, beside the ratchet's own rows", () => {
    const findings = Array.from({ length: 7 }, (_, i) => ({
      package: "thor",
      tsFile: "base.ts",
      tsName: `m${i}`,
      call: "fetch",
      problem: "unreceipted" as const,
    }));
    const row = "  + thor  base.ts  run  call  (thor/base.json)";
    const failure = gateFailure("a", `${renderNamingFindings(findings)}\n${row}\n`, "r");
    expect(failure.rows[0]).toBe("unreceipted  thor  base.ts  m0  fetch");
    expect(failure).toMatchObject({ rows: { length: 5 }, more: 3 });
  });

  it("leaves out the shards a gate auto-tightened, which fail nothing", () => {
    const auto = renderAutoTightened([{ file: "thor/base.json", mark: 3, count: 2 }], "m");
    const row = "  - thor  base.ts  run  call";
    expect(failingRows(`${auto}\n\nr: 1 STALE\n${row}\n`)).toEqual([row]);
  });
});

describe("the ending of a failed run", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  type Gate = { code: number; skipped?: string; log?: string };
  function gates(run: Record<string, Gate>): GateRun {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "changed-summary-"));
    dirs.push(dir);
    fs.writeFileSync(
      path.join(dir, "spec.json"),
      JSON.stringify(Object.keys(run).map((id) => ({ id }))),
    );
    for (const [id, { log = "", ...status }] of Object.entries(run)) {
      fs.writeFileSync(path.join(dir, `${id}.status`), JSON.stringify(status));
      fs.writeFileSync(path.join(dir, `${id}.log`), log);
    }
    return gateFailures(dir, "thor");
  }

  const p = plan(["packages/activemodel/lib/a.ts"], new Set(["activemodel"]));
  const [scoped] = steps(p, false).units[0];
  const [manifest, naming] = steps(p, false).last;

  it("shows the cause in the last 15 lines", () => {
    const rows = Array.from({ length: 8 }, (_, i) => `  + thor  lib/a.ts  m${i}  call`);
    const run = gates({
      compare: { code: 0, log: "table\n".repeat(100) },
      "call-mismatches": { code: 1, log: `1 NEW\n${rows.join("\n")}\n` },
    });
    const failures = failuresOf(
      [{ ...scoped, unit: "thor", label: "thor" }],
      () => "",
      () => run,
    );
    const output = `${"noise\n".repeat(500)}${renderSummary(failures, "out/run.log")}\n`;
    const tail = output.trimEnd().split("\n").slice(-15).join("\n");
    expect(tail).toContain("thor: call-mismatches failed (3 more row(s) in the log)");
    for (const row of rows.slice(0, 5)) expect(tail).toContain(row.trim());
    expect(tail).not.toContain("m5");
    const whole = gateFailure("g", `${rows.join("\n")}${"x".repeat(250)}`, "", true);
    expect(whole.rows).toHaveLength(8);
    expect(whole.rows[7]).toBe(`${rows[7].trim()}${"x".repeat(250)}`);
    expect(tail).toContain(
      "rerun: pnpm exec parity comparison --package thor --only=call-mismatches",
    );
    expect(tail).toContain("full output in out/run.log");
    expect(tail.endsWith("parity:changed: FAILED for thor (call-mismatches)")).toBe(true);
  });

  it("counts the gates skipped by an earlier failure", () => {
    const run = gates({
      compare: { code: 1, log: "Error: no build\n" },
      params: { code: 1, skipped: "compare" },
      blocks: { code: 1, skipped: "compare" },
      receipts: { code: 1, skipped: "compare" },
    });
    const failures = failuresOf(
      [scoped],
      () => "",
      () => run,
    );
    expect(failures).toEqual([
      { unit: "activemodel", failures: [expect.objectContaining({ gate: "compare" })], skipped: 3 },
    ]);
    expect(renderSummary(failures, "l")).toContain("activemodel: 3 gate(s) skipped");
    expect(renderSummary(failures, "l")).not.toContain("params");
  });

  it("names the post-compare script that failed, with its own rows", () => {
    const log =
      "--- a.ts ---\n  - passed row\na.ts: passed in 0.1s\n" +
      "--- b.ts ---\n  + thor  novel\nb.ts: FAILED (exit 1) in 0.2s\npost-compare gates failed: b.ts\n";
    expect(gates({ "post-compare": { code: 1, log } }).failures).toEqual([
      {
        gate: "post-compare/b.ts",
        rows: ["+ thor  novel"],
        more: 0,
        rerun: "pnpm exec parity comparison --package thor --only=post-compare/b.ts",
      },
    ]);
  });

  it("falls back to the step's own output when no gate of the unit started", () => {
    const none = () => gateFailures(path.join(os.tmpdir(), "no-such-gate-run"), "activemodel");
    const [entry] = failuresOf([scoped], () => "::error::no lib", none);
    expect(entry.failures).toEqual([
      gateFailure(
        "activemodel",
        "::error::no lib",
        "pnpm exec parity comparison --package activemodel --no-repo-wide",
      ),
    ]);
  });

  it("reruns a repo-wide step as it ran", () => {
    expect(rerunCommand(naming)).toBe("pnpm exec parity api:naming-shape");
    expect(failuresOf([manifest, naming], () => "x")).toEqual([
      expect.objectContaining({ unit: "repo-wide", skipped: 1 }),
    ]);
  });
});
