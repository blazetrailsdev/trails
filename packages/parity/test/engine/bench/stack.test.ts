import { readFile } from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";

import {
  type Baseline,
  type RunSample,
  CI_FIRST_STEP,
  ciStack,
  compareTable,
  isStartStep,
  medians,
  parseSpec,
  total,
} from "../../../lib/engine/bench/stack.js";

const ROOT = path.join(import.meta.dirname, "../../../../..");

describe("parseSpec", () => {
  it("reads bg-gates.mjs spec lines", () => {
    expect(parseSpec("# note\n\na: pnpm x\nb after a,c: cd d && ruby e.rb\n")).toEqual([
      { id: "a", after: [], command: "pnpm x" },
      { id: "b", after: ["a", "c"], command: "cd d && ruby e.rb" },
    ]);
    expect(() => parseSpec("not a spec line")).toThrow(/unparseable/);
  });
});

describe("ciStack", () => {
  it("reads the comparison job out of ci.yml", async () => {
    const steps = ciStack(await readFile(path.join(ROOT, ".github/workflows/ci.yml"), "utf-8"));
    const names = steps.map((step) => step.name);

    expect(names[0]).toBe(CI_FIRST_STEP);
    expect(names).toContain("API comparison (calls)");
    expect(names).not.toContain("Dependency lint");
    expect(steps.filter(isStartStep)).toHaveLength(1);
    expect(parseSpec(steps.find(isStartStep)!.run.split("\n").slice(1, -1).join("\n"))[0].id).toBe(
      "ts-api",
    );
    expect(steps.some((step) => /git fetch/.test(step.run))).toBe(false);
    expect(steps.find((step) => step.name === "API comparison")!.env).toEqual({});
    expect(
      parseSpec(steps.find(isStartStep)!.run.split("\n").slice(1, -1).join("\n")).find(
        (task) => task.id === "class-paths",
      )!.command,
    ).toContain("class-paths.ts --check");
  });
});

describe("medians", () => {
  const run = (cache: "cold" | "warm", wallMs: number, peakRssKb: number): RunSample => ({
    scope: "thor",
    cache,
    loadAverage: 1,
    gates: [
      { id: "ts-api", wallMs, peakRssKb, exit: 0 },
      { id: "compare", wallMs: 10, peakRssKb: 5, exit: 0 },
    ],
  });
  const scopes = medians([run("cold", 300, 30), run("cold", 100, 20), run("cold", 200, 10)]);

  it("takes each gate's median per scope and cache", () => {
    expect(scopes).toEqual({
      thor: {
        cold: {
          "ts-api": { wallMs: 200, peakRssKb: 20, exit: 0 },
          compare: { wallMs: 10, peakRssKb: 5, exit: 0 },
        },
      },
    });
    expect(total(scopes.thor.cold!)).toEqual({ wallMs: 210, peakRssKb: 20 });
  });

  it("leaves a skipped rep out and keeps an earlier failure", () => {
    const gate = (wallMs: number, exit: number | null) => ({
      scope: "thor",
      cache: "warm" as const,
      loadAverage: 1,
      gates: [{ id: "lint", wallMs, peakRssKb: wallMs, exit }],
    });
    expect(medians([gate(40, 2), gate(0, null), gate(60, 0)]).thor.warm).toEqual({
      lint: { wallMs: 50, peakRssKb: 50, exit: 2 },
    });
    expect(medians([gate(0, null)]).thor.warm).toEqual({
      lint: { wallMs: 0, peakRssKb: 0, exit: null },
    });
  });

  it("prints old against new per gate", () => {
    const baseline = (cell: Baseline["scopes"]): Baseline => ({
      stack: "s",
      commit: "c",
      node: "v",
      machine: { cpu: "x", cores: 1, memoryGb: 1, os: "linux" },
      date: "2026-12-09",
      reps: 3,
      loadAverage: { min: 1, max: 1 },
      scopes: cell,
    });
    const current = medians([
      {
        scope: "thor",
        cache: "cold",
        loadAverage: 1,
        gates: [{ id: "ts-api", wallMs: 1500, peakRssKb: 2048, exit: 0 }],
      },
    ]);

    const lines = compareTable(baseline(scopes), baseline(current)).split("\n");

    expect(lines[0]).toBe("thor (cold)");
    expect(lines[2].split(/\s+/)).toEqual(["ts-api", "0.2s", "1.5s", "0M", "2M"]);
    expect(lines[3].split(/\s+/)).toEqual(["compare", "0.0s", "-", "0M", "-"]);
    expect(lines[4].split(/\s+/)).toEqual(["total", "0.2s", "1.5s", "0M", "2M"]);
  });
});
