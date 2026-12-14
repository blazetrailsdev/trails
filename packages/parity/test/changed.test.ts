import { describe, it, expect } from "vitest";
import { changedPackages, plan, steps } from "../lib/changed.js";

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

  it("runs the naming-shape gate for a package the scoped driver cannot compare", () => {
    const p = plan(["packages/actionpack/lib/a.ts"], new Set(["thor"]));
    expect(steps(p, false).map((s) => s.label)).toEqual(["whole Ruby manifest", "naming-shape"]);
  });
});
