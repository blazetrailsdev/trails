import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  gate,
  NO_REGEN_FLAG,
  REGEN_SKIP_ENV,
  shouldRegenerate,
} from "../../lib/test-compare/lint-assertion-mismatches.js";

let dir: string;
let paths: { artifact: string; base: string };

function artifactJson(counts: Record<string, [number, number, number]>): string {
  return JSON.stringify({
    results: Object.entries(counts).map(([pkg, [count, kind, value]]) => ({
      package: pkg,
      totalAssertionMismatch: count,
      totalKindMismatch: kind,
      totalValueMismatch: value,
    })),
  });
}

async function writeFixtures(
  artifact: Record<string, [number, number, number]>,
  base: Record<string, [number, number, number]>,
): Promise<void> {
  await fs.writeFile(paths.artifact, artifactJson(artifact));
  await fs.writeFile(paths.base, artifactJson(base));
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "assertion-ratchet-"));
  await fs.mkdir(path.join(dir, "base"));
  paths = {
    artifact: path.join(dir, "convention-comparison.json"),
    base: path.join(dir, "base", "convention-comparison.json"),
  };
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

describe("main", () => {
  it("passes when every counter sits at or under its base count", async () => {
    await writeFixtures({ activerecord: [9, 20, 3] }, { activerecord: [10, 20, 3] });
    expect(await gate(paths)).toBe(0);
  });

  it("fails when a counter grew past its base count", async () => {
    await writeFixtures({ activerecord: [10, 23, 3] }, { activerecord: [10, 20, 3] });
    expect(await gate(paths)).toBe(1);
    expect(vi.mocked(console.error).mock.calls.join("\n")).toContain(
      "assertion-kind-mismatch: 23 (base 20, +3)",
    );
  });

  it("admits a package the base does not carry when it has no debt", async () => {
    await writeFixtures({ activerecord: [1, 1, 1], arel: [0, 0, 0] }, { activerecord: [1, 1, 1] });
    expect(await gate(paths)).toBe(0);
  });

  it("fails when the artifact carries a package the base does not", async () => {
    await writeFixtures({ activerecord: [1, 1, 1], arel: [0, 1, 0] }, { activerecord: [1, 1, 1] });
    expect(await gate(paths)).toBe(1);
    expect(vi.mocked(console.error).mock.calls.join("\n")).toContain("absent from");
  });

  it("refuses a partial-scope run rather than reading a base package as converged", async () => {
    await writeFixtures({ activerecord: [1, 1, 1] }, { activerecord: [1, 1, 1], arel: [0, 0, 0] });
    expect(await gate(paths)).toBe(1);
    expect(vi.mocked(console.error).mock.calls.join("\n")).toContain("partial-scope");
  });

  it("skips a base package no vendored source declares any more", async () => {
    await writeFixtures(
      { activerecord: [1, 1, 1], "email-validator": [0, 0, 0] },
      { activerecord: [1, 1, 1], "a-renamed-package": [2, 0, 0] },
    );
    expect(await gate(paths)).toBe(0);
    expect(vi.mocked(console.log).mock.calls.join("\n")).toContain("skipped: a-renamed-package");
  });

  it("refuses the debt of a renamed package under its new name", async () => {
    await writeFixtures(
      { activerecord: [1, 1, 1], "email-validator": [2, 0, 0] },
      { activerecord: [1, 1, 1], "a-renamed-package": [2, 0, 0] },
    );
    expect(await gate(paths)).toBe(1);
    expect(vi.mocked(console.error).mock.calls.join("\n")).toContain("email-validator");
  });

  it("gates a scoped run against the scope's own base counts", async () => {
    await writeFixtures({ thor: [2, 0, 0] }, { activerecord: [9, 9, 9], thor: [2, 0, 0] });
    expect(await gate(paths, "thor")).toBe(0);
  });

  it("names the missing artifact rather than surfacing a bare ENOENT", async () => {
    await writeFixtures({}, {});
    await fs.rm(paths.artifact);
    await expect(gate(paths)).rejects.toThrow(/pnpm parity:test --json/);
  });
});

describe("main under PARITY_OUTPUT_DIR", () => {
  afterEach(() => {
    vi.doUnmock("../../lib/main-artifact.js");
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("compares the moved artifact with the base's own", async () => {
    const base = path.join(dir, "checkout");
    paths = {
      artifact: path.join(dir, "out/test-compare/convention-comparison.json"),
      base: path.join(base, "packages/parity/lib/test-compare/output/convention-comparison.json"),
    };
    for (const file of Object.values(paths)) {
      await fs.mkdir(path.dirname(file), { recursive: true });
    }
    await writeFixtures({ thor: [3, 0, 0] }, { thor: [2, 0, 0] });
    vi.stubEnv("PARITY_OUTPUT_DIR", path.join(dir, "out"));
    vi.resetModules();
    vi.doMock("../../lib/main-artifact.js", () => ({
      baseOutputs: async () => ({ sha: "abc", dir: base, dispose: async () => {} }),
    }));
    const { main } = await import("../../lib/test-compare/lint-assertion-mismatches.js");
    expect(await main([NO_REGEN_FLAG, "--package", "thor"])).toBe(1);
    expect(vi.mocked(console.error).mock.calls.join("\n")).toContain("3 (base 2, +1)");
  });
});

describe("shouldRegenerate", () => {
  it("regenerates the artifact for a plain local run", () => {
    expect(shouldRegenerate([], {})).toBe(true);
  });

  it("does not regenerate under CI, which writes the artifact in its own step", () => {
    expect(shouldRegenerate([], { CI: "true" })).toBe(false);
  });

  it("does not regenerate under --no-regen or the skip env", () => {
    expect(shouldRegenerate([NO_REGEN_FLAG], {})).toBe(false);
    expect(shouldRegenerate([], { [REGEN_SKIP_ENV]: "1" })).toBe(false);
  });
});
