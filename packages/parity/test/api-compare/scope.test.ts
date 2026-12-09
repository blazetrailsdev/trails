import { execFileSync } from "child_process";
import { readFile } from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { GATE_ENFORCED_PACKAGES } from "../../lib/test-compare/compare.js";
import { RULES as DEP_RULES } from "../../lib/api-compare/lint-deps.js";
import { GATED_PACKAGES as PARAM_NAME_GATED } from "../../lib/api-compare/param-name-mark.js";
import { inScope, scopeMismatch, scopeOf, scopedMarks } from "../../lib/api-compare/scope.js";

describe("scopeOf", () => {
  it("is null without --package, and the named package with it", () => {
    expect(scopeOf(["--no-regen"])).toBeNull();
    expect(scopeOf(["--no-regen", "--package", "thor"])).toBe("thor");
  });

  it("rejects a missing or unknown package", () => {
    expect(() => scopeOf(["--package"])).toThrow(/got nothing/);
    expect(() => scopeOf(["--package", "thorough"])).toThrow(/got thorough/);
  });

  it("refuses to combine with a flag that rewrites the committed marks", () => {
    expect(() => scopeOf(["--package", "thor", "--write"])).toThrow(/--write rewrites marks/);
    expect(() => scopeOf(["--tighten", "--package", "thor"])).toThrow(/--tighten rewrites marks/);
  });
});

describe("inScope", () => {
  const rows = [{ package: "thor" }, { package: "arel" }, { package: "thor" }];

  it("keeps only the scope's rows, so another package's never read as stale", () => {
    expect(inScope(rows, "thor")).toEqual([{ package: "thor" }, { package: "thor" }]);
  });

  it("keeps every row unscoped", () => {
    expect(inScope(rows, null)).toEqual(rows);
  });
});

describe("scopeMismatch", () => {
  it("accepts an artifact that compared exactly the scope", () => {
    expect(scopeMismatch("gate", ["thor"], "thor")).toBeNull();
    expect(scopeMismatch("gate", ["thor", "thor"], "thor")).toBeNull();
  });

  it("refuses a narrower, wider or different population", () => {
    expect(scopeMismatch("gate", undefined, "thor")).toMatch(/compared no package/);
    expect(scopeMismatch("gate", ["arel", "thor"], "thor")).toMatch(/compared arel, thor/);
    expect(scopeMismatch("gate", ["arel"], "thor")).toMatch(/scoped to thor/);
  });
});

describe("scopedMarks", () => {
  it("holds only the scope's mark against a scoped measurement", () => {
    expect(scopedMarks({ actiondispatch: 1, thor: 2 }, "thor")).toEqual({ thor: 2 });
    expect(scopedMarks({ actiondispatch: 1, thor: 0 }, "thor")).toEqual({ thor: 0 });
    expect(scopedMarks({ actiondispatch: 1 }, "thor")).toEqual({});
    expect(scopedMarks({ actiondispatch: 1 }, null)).toEqual({ actiondispatch: 1 });
  });
});

describe("the gates scripts/ci/scoped-comparison.sh skips", () => {
  it("judge populations every scoped package is outside of", () => {
    const full = execFileSync(
      "bash",
      [
        path.join(__dirname, "../../../../scripts/ci/pr-scope.sh"),
        "--print-comparison-full-packages",
      ],
      { encoding: "utf8" },
    )
      .trim()
      .split(" ");
    for (const pkg of ["thor", "actioncable"]) expect(full).not.toContain(pkg);
    for (const pkg of [...GATE_ENFORCED_PACKAGES, ...DEP_RULES.map((rule) => rule.package)]) {
      expect(full).toContain(pkg);
    }
    expect(PARAM_NAME_GATED).not.toContain("thor");
  });

  it("runs the param-name gate for actioncable, which it gates", async () => {
    expect(PARAM_NAME_GATED).toContain("actioncable");
    const driver = await readFile(
      path.join(__dirname, "../../../../scripts/ci/scoped-comparison.sh"),
      "utf8",
    );
    expect(driver).toContain("lint-param-names.ts --package $pkg");
  });

  it("passes a package rails-private-jsdoc.config.mjs does not lint", async () => {
    const driver = await readFile(
      path.join(__dirname, "../../../../scripts/ci/scoped-comparison.sh"),
      "utf8",
    );
    expect(driver).toMatch(
      /rails-private after privates-manifest: pnpm exec eslint [^\n]*--no-error-on-unmatched-pattern/,
    );
    expect(driver).toMatch(
      /if \[ ! -d "\$src" \]; then\n\s*echo "::error::\$src does not exist"\n\s*exit 1/,
    );
  });

  it("passes a package the extra-surface ratchet does not gate", async () => {
    const ratchet = await readFile(
      path.join(__dirname, "../../lib/api-compare/lint-extra-surface-ratchet.ts"),
      "utf8",
    );
    expect(ratchet).toMatch(/is not a gated package; nothing to gate\.`\);\n\s*return 0;/);
  });
});
