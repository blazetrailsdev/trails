import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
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

  it("travels in time", async () => {
    await travelTo(Time.utc(2023, 10, 20, 10, 20, 30), {}, () => {
      expect(Time.now().toI()).toBe(Time.utc(2023, 10, 20, 10, 20, 30).toI());
    });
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

describe.skipIf(RUNNER === undefined)("PlainNodeRunner", { timeout: 120_000 }, () => {
  function run(source: string, testOpts: string) {
    const dir = mkdtempSync(join(tmpdir(), "plain-node-child-"));
    onTestFinished(() => rmSync(dir, { recursive: true }));
    const file = join(dir, "child.ts");
    writeFileSync(
      file,
      `import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";\n${source}`,
    );
    const [command, ...args] = Shellwords.shellwords(RUNNER!);
    return spawnSync(command, [...args, file, testOpts], { encoding: "utf8" });
  }

  it("exits with an error when no test has the name", () => {
    const { status, stderr } = run(`it("runs", () => {});`, "-t=^no such test$");
    expect(status).toBe(1);
    expect(stderr).toMatch(/No test in .*child\.ts matches -t=\^no such test\$/);
  });

  it("exits cleanly when the test and its hooks pass", () => {
    expect(run(`afterEach(() => {}); it("runs", () => {});`, "-t=^runs$").status).toBe(0);
  });

  it.each(["beforeAll", "beforeEach", "afterEach", "afterAll"])(
    "exits with an error and prints it when %s raises",
    (hook) => {
      const { status, stderr } = run(
        `${hook}(() => { throw new Error("raised in ${hook}"); }); it("runs", () => {});`,
        "-t=^runs$",
      );
      expect(status).toBe(1);
      expect(stderr).toContain(`raised in ${hook}`);
    },
  );

  it.each(["expect.assertions(1)", "expect.hasAssertions()"])(
    "exits with an error when %s is not met",
    (call) => {
      const { status, stderr } = run(`it("runs", () => { ${call}; });`, "-t=^runs$");
      expect(status).toBe(1);
      expect(stderr).toMatch(/expected (number of assertions to be 1|any number of assertion)/);
    },
  );

  it("exits cleanly when the expected number of assertions ran", () => {
    const source = `it("runs", () => { expect.assertions(1); expect(1).toBe(1); });`;
    expect(run(source, "-t=^runs$").status).toBe(0);
  });
});
