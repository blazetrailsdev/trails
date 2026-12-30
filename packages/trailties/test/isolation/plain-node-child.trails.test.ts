import { execFile, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it, onTestFinished } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
import { include } from "@blazetrails/ruby-compat/include";
import { Trails } from "../../lib/trails.js";

const PLAIN_NODE = process.env.ISOLATION_DIST === "1";
const FORKS = PLAIN_NODE && process.platform === "linux" && process.env.NO_FORK == null;
const loadedBy = process.pid;
let ran = 0;

class PlainNodeChildTest extends TestCase {}
include(PlainNodeChildTest, Isolation);
registerSpecType(/^PlainNodeChildTest$/, PlainNodeChildTest);

describe.skipIf(!PLAIN_NODE)("PlainNodeChildTest", { timeout: 120_000 }, () => {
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

  it.runIf(FORKS)("forks the process that loaded the test file", () => {
    expect(process.ppid).toBe(loadedBy);
    expect(process.pid).not.toBe(loadedBy);
    expect(++ran).toBe(1);
  });

  it.runIf(FORKS)("does not see what another fork changed", () => {
    expect(++ran).toBe(1);
  });

  it.runIf(FORKS)("runs timers, the thread pool and child processes in a fork", async () => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    expect(await readFile("/proc/self/stat", "utf8")).toMatch(new RegExp(`^${process.pid} `));
    const { stdout } = await promisify(execFile)(process.execPath, ["-p", "process.ppid"]);
    expect(Number(stdout)).toBe(process.pid);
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

describe.skipIf(!PLAIN_NODE)("PlainNodeRunner", { timeout: 120_000 }, () => {
  async function run(source: string, testOpts: string) {
    const { RUNNER } = await import("../support/isolation/plain-node-subprocess.js");
    const dir = mkdtempSync(join(tmpdir(), "plain-node-child-"));
    onTestFinished(() => rmSync(dir, { recursive: true }));
    const file = join(dir, "child.ts");
    writeFileSync(
      file,
      `import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";\n${source}`,
    );
    const [command, ...args] = RUNNER;
    return spawnSync(command, [...args, file, testOpts], { encoding: "utf8" });
  }

  it("exits with an error when no test has the name", async () => {
    const { status, stderr } = await run(`it("runs", () => {});`, "-t=^no such test$");
    expect(status).toBe(1);
    expect(stderr).toMatch(/No test in .*child\.ts matches -t=\^no such test\$/);
  });

  it("exits cleanly when the test and its hooks pass", async () => {
    expect((await run(`afterEach(() => {}); it("runs", () => {});`, "-t=^runs$")).status).toBe(0);
  });

  it.each(["beforeAll", "beforeEach", "afterEach", "afterAll"])(
    "exits with an error and prints it when %s raises",
    async (hook) => {
      const { status, stderr } = await run(
        `${hook}(() => { throw new Error("raised in ${hook}"); }); it("runs", () => {});`,
        "-t=^runs$",
      );
      expect(status).toBe(1);
      expect(stderr).toContain(`raised in ${hook}`);
    },
  );

  it.each(["expect.assertions(1)", "expect.hasAssertions()"])(
    "exits with an error when %s is not met",
    async (call) => {
      const { status, stderr } = await run(`it("runs", () => { ${call}; });`, "-t=^runs$");
      expect(status).toBe(1);
      expect(stderr).toMatch(/expected (number of assertions to be 1|any number of assertion)/);
    },
  );

  it("exits cleanly when the expected number of assertions ran", async () => {
    const source = `it("runs", () => { expect.assertions(1); expect(1).toBe(1); });`;
    expect((await run(source, "-t=^runs$")).status).toBe(0);
  });
});
