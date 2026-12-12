import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { Trails } from "../../lib/trails.js";

const RUNNER = process.env.ISOLATION_RUNNER;

class PlainNodeChildTest extends TestCase {}
include(PlainNodeChildTest, Isolation);
registerSpecType(/^PlainNodeChildTest$/, PlainNodeChildTest);

describe.skipIf(RUNNER === undefined)("PlainNodeChildTest", { timeout: 120_000 }, () => {
  it("runs the test file without Vitest's worker", () => {
    expect(process.argv[1]).toMatch(/isolation\/child\/runner\.mjs$/);
  });

  it("loads one copy of the framework", async () => {
    expect((await import("@blazetrails/trailties")).Trails).toBe(Trails);
  });

  it("evaluates a TypeScript file again for each query on its .js name", async () => {
    const dir = mkdtempSync(join(tmpdir(), "plain-node-child-"));
    onTestFinished(() => rmSync(dir, { recursive: true }));
    writeFileSync(join(dir, "seed.ts"), "export const seed: object = {};\n");
    const url = pathToFileURL(join(dir, "seed.js")).href;

    const first = await import(`${url}?1`);
    expect((await import(`${url}?1`)).seed).toBe(first.seed);
    expect((await import(`${url}?2`)).seed).not.toBe(first.seed);
  });
});

describe.skipIf(RUNNER === undefined)("PlainNodeRunner", () => {
  it("exits with an error when no test has the name", { timeout: 120_000 }, () => {
    const [command, ...args] = Shellwords.shellwords(RUNNER!);
    const { status } = spawnSync(command, [...args, import.meta.filename, "-t=^no such test$"]);
    expect(status).toBe(1);
  });
});
