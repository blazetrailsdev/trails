import { describe, expect, it } from "vitest";
import { classifyCompareStep } from "../../lib/sync-stats/classify-compare-step.js";
import { parseJobLog } from "../../lib/sync-stats/parse-job-log.js";

describe("classifyCompareStep", () => {
  it("separates the three api-compare runs", () => {
    expect(
      classifyCompareStep(
        "pnpm exec tsx packages/parity/lib/api-compare/extract-ts-api.ts && pnpm exec tsx packages/parity/lib/api-compare/compare.ts",
      ),
    ).toBe("api_compare");
    expect(
      classifyCompareStep("pnpm exec tsx packages/parity/lib/api-compare/compare.ts --privates"),
    ).toBe("api_compare_privates");
    expect(
      classifyCompareStep("pnpm exec tsx packages/parity/lib/api-compare/compare.ts --calls"),
    ).toBe("api_calls");
  });

  // The calls run was `--wide-calls` before the rename. Its logs are still
  // reparsed, and classifying them as api_compare overwrites the public-API
  // step with full-surface numbers.
  it("understands the pre-rename --wide-calls flag", () => {
    expect(
      classifyCompareStep("pnpm exec tsx packages/parity/lib/api-compare/compare.ts --wide-calls"),
    ).toBe("api_calls");
  });

  it("classifies no --package run as a full-run step", () => {
    for (const command of [
      "pnpm exec tsx packages/parity/lib/api-compare/compare.ts --calls --package devise",
      "pnpm exec tsx packages/parity/lib/api-compare/compare.ts --package=devise",
      "pnpm exec tsx packages/parity/lib/test-compare/compare.ts --package devise --gates",
    ]) {
      expect(classifyCompareStep(command)).toBeNull();
    }
  });

  it("maps the current and historic test-compare entry points", () => {
    for (const cmd of [
      "pnpm exec tsx packages/parity/lib/test-compare/compare.ts --gates",
      "pnpm exec tsx packages/parity/lib/test-compare/test-compare.ts --gates",
      "pnpm exec tsx packages/parity/lib/test-compare/convention-compare.ts",
      "node scripts/ci/bg-gates.mjs wait test-compare",
    ]) {
      expect(classifyCompareStep(cmd)).toBe("test_compare");
    }
  });

  it("ignores steps the sync does not parse", () => {
    for (const cmd of [
      "pnpm install --frozen-lockfile",
      "pnpm exec tsx scripts/schema-compare/compare.ts",
      "pnpm exec tsx scripts/fixtures-compare/compare.ts --models",
      "pnpm exec tsx packages/parity/lib/api-compare/lint-call-mismatches.ts",
      "node scripts/ci/bg-gates.mjs wait test-names-manifest test-names",
      "node scripts/ci/bg-gates.mjs wait assertions",
    ]) {
      expect(classifyCompareStep(cmd)).toBeNull();
    }
  });
});

describe("post-compare gates step", () => {
  it("classifies the runner and splits its log into one entry per gate", () => {
    const command = "pnpm exec tsx packages/parity/lib/api-compare/post-compare-gates.ts";
    expect(classifyCompareStep(command)).toBe("post_compare_gates");
    const log = [
      `##[group]Run ${command}`,
      "--- extra-surface.ts ---",
      "extra surface report",
      "extra-surface.ts: passed in 3.2s",
      "--- lint-unexported.ts ---",
      "exports gate: 1 package(s) GREW past the committed mark.",
      "lint-unexported.ts: FAILED (exit 1) in 0.4s",
      "##[endgroup]",
    ].join("\n");
    const { stepLogs } = parseJobLog(log);
    expect([...stepLogs.keys()]).toEqual([
      "post_compare_gates",
      "post_compare:extra-surface.ts",
      "post_compare:lint-unexported.ts",
    ]);
    expect(stepLogs.get("post_compare:lint-unexported.ts")).toBe(
      "exports gate: 1 package(s) GREW past the committed mark.\nlint-unexported.ts: FAILED in 0.4s",
    );
  });
});
