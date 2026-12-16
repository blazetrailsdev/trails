import { describe, it, expect } from "vitest";
import {
  changedPackages,
  isCurrent,
  objectsAt,
  passedUnits,
  plan,
  steps,
  unitInputs,
} from "../lib/changed.js";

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
  it("runs the forced unscoped compare before any scoped run overwrites the manifest", () => {
    const p = plan(
      ["packages/ruby-compat/lib/a.ts", "packages/thor/lib/b.ts"],
      new Set(["ruby-compat", "thor"]),
    );
    expect(steps(p, true).map((s) => [s.cmd, ...s.args].join(" "))).toEqual([
      "env API_COMPARE_FORCE=1 pnpm parity:api",
      "bash scripts/ci/scoped-comparison.sh ruby-compat",
      "env COMPARISON_UNSCOPED_RAN=1 bash scripts/ci/scoped-comparison.sh thor",
      "pnpm exec parity api:ruby-extract",
      "pnpm exec parity api:naming-shape",
    ]);
    expect(steps(p, false).map((s) => s.label)).toEqual([
      "ruby-compat",
      "thor",
      "whole Ruby manifest",
      "naming-shape",
    ]);
  });

  it("audits receipts on the manifest the scoped run of an audited package wrote", () => {
    const p = plan(
      ["packages/activemodel/lib/a.ts", "packages/thor/lib/b.ts"],
      new Set(["activemodel", "thor"]),
    );
    expect(
      steps(p, false)
        .slice(0, 3)
        .map((s) => s.label),
    ).toEqual(["activemodel", "activemodel receipts", "thor"]);
  });

  it("runs the naming-shape gate for a package that is not enrolled", () => {
    const p = plan(["packages/website/lib/a.ts"], new Set(["thor"]));
    expect(steps(p, false).map((s) => s.label)).toEqual(["whole Ruby manifest", "naming-shape"]);
  });
});

describe("per-unit results", () => {
  const thor = plan(
    ["packages/thor/lib/a.ts", "packages/rake/lib/b.ts"],
    new Set(["rake", "thor"]),
  );
  const objects = (tree: Record<string, string>) => (_t: string, files: string[]) =>
    Object.fromEntries(files.map((f) => [f, tree[f] ?? ""]));

  it("reruns only the unit whose inputs changed, the first one still running the repo-wide gates", () => {
    expect(steps(thor, false, new Set(["rake"])).map((s) => [s.cmd, ...s.args].join(" "))).toEqual([
      "bash scripts/ci/scoped-comparison.sh thor",
      "pnpm exec parity api:ruby-extract",
      "pnpm exec parity api:naming-shape",
    ]);
  });

  it("runs the reasons and legacy gates when every unit is skipped", () => {
    expect(steps(thor, false, new Set(["rake", "thor"])).map((s) => s.label)).toEqual([
      "reasons",
      "legacy",
      "whole Ruby manifest",
      "naming-shape",
    ]);
  });

  it("reads the unit's own folder, its mixin closure and the shared inputs", () => {
    const inputs = unitInputs("thor", ["rake"]);
    expect(inputs).toEqual(
      expect.arrayContaining([
        "packages/thor/lib",
        "packages/thor/parity",
        "packages/rake/lib",
        "packages/ruby-compat",
        "packages/activesupport",
        "packages/parity",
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
    const entry = { dirs: [], inputs: { "packages/parity": "p1" }, passed: true };
    expect(isCurrent(entry, "t", objects({ "packages/parity": "p2" }))).toBe(false);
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
