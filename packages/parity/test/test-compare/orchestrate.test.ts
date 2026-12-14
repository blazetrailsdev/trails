import { mkdtemp, rm, utimes, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testPathsManifest } from "../../../../vendor/sources.js";
import type { TestLedgerRow } from "../../lib/api-compare/bump-ledger.js";
import { main, railsOutputFresh } from "../../lib/test-compare/orchestrate.js";

const ledger: TestLedgerRow[] = [
  {
    package: "pkg",
    rubyFile: "held_test.rb",
    path: "T > held",
    kind: "changed",
    from: "1.0.0",
    to: "1.1.0",
    story: "converge-held",
  },
];
const runCompare = vi.hoisted(() => vi.fn());

vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof import("node:fs/promises")>();
  const isOutput = (file: unknown) => /[\\/]test-compare[\\/]output[\\/]/.test(String(file));
  const wholeManifest = () => JSON.stringify({ packages: testPathsManifest() });
  return {
    ...fs,
    access: (file: string) => (isOutput(file) ? Promise.resolve() : fs.access(file)),
    readFile: (file: string, ...rest: [BufferEncoding]) =>
      isOutput(file) ? Promise.resolve(wholeManifest()) : fs.readFile(file, ...rest),
  };
});
vi.mock("@blazetrails/parity/shared-cache", async (original) => ({
  ...(await original<object>()),
  pruneSharedCache: () =>
    Promise.resolve({ removedEntries: 0, removedFragments: 0, removedVersionDirs: 0 }),
}));
vi.mock("../../lib/test-compare/compare.js", () => ({ main: runCompare }));
vi.mock("../../lib/api-compare/bump-ledger.js", () => ({
  loadTestLedger: () => Promise.resolve(ledger),
}));

describe("railsOutputFresh", () => {
  let dir: string;
  let input: string;
  let output: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "rails-tests-"));
    input = path.join(dir, "sources.ts");
    output = path.join(dir, "rails-tests.json");
    await writeFile(input, "");
    await utimes(input, 1, 1);
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const write = (...packages: string[]): Promise<void> =>
    writeFile(
      output,
      JSON.stringify({ packages: Object.fromEntries(packages.map((p) => [p, {}])) }),
    );

  it("reuses a manifest of every package that is newer than its inputs", async () => {
    await write("arel", "rack");
    expect(await railsOutputFresh(output, [input], ["arel", "rack"])).toBe(true);
  });

  it("does not reuse a scoped manifest, however new", async () => {
    await write("rack");
    expect(await railsOutputFresh(output, [input], ["arel", "rack"])).toBe(false);
  });

  it("does not reuse a manifest older than an input", async () => {
    await write("arel");
    await utimes(output, 0, 0);
    expect(await railsOutputFresh(output, [input], ["arel"])).toBe(false);
  });
});

describe("parity:test orchestrator", () => {
  beforeEach(() => runCompare.mockClear());

  it("hands the comparer the test bump ledger", async () => {
    await main(["--cached", "--missing"]);
    expect(runCompare).toHaveBeenCalledTimes(1);
    const [args, , testLedger] = runCompare.mock.calls[0] as [string[], string, TestLedgerRow[]];
    expect(args).toEqual(["--missing"]);
    expect(testLedger).toBe(ledger);
  });
});
