import { mkdtemp, rm, utimes, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { railsOutputFresh } from "../../lib/test-compare/orchestrate.js";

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
