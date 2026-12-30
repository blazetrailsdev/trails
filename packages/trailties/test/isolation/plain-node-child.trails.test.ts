import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

describe.skipIf(!FORKS)("TestFileProcess", { timeout: 120_000 }, () => {
  async function load(source: string) {
    const { TestFileProcess } = await import("../support/isolation/test-file-process.js");
    const dir = mkdtempSync(join(tmpdir(), "test-file-process-"));
    onTestFinished(() => rmSync(dir, { recursive: true }));
    const file = join(dir, "child.ts");
    const out = join(dir, "out");
    writeFileSync(
      file,
      `import { appendFileSync } from "node:fs";
import * as crypto from "node:crypto";
import { it } from "vitest";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
const report = (line: unknown) => appendFileSync(${JSON.stringify(out)}, String(line) + "\\n");
const collect = () => { for (let i = 0; i < 3e6; i++) garbage.push({ i }); garbage.length = 0; };
const garbage: object[] = [];
${source}`,
    );
    const parent = new TestFileProcess(file, "TestFileProcess");
    return {
      fork: (name: string) => parent.fork({}, `-t=^${name}$`),
      reported: () => (existsSync(out) ? readFileSync(out, "utf8").trimEnd().split("\n") : []),
    };
  }

  it("reports the status of a fork that throws outside its test", async () => {
    const { fork } = await load(
      `it("throws", () => new Promise(() => { collect(); setTimeout(() => { throw new Error("raised in a timer"); }); }));`,
    );
    expect((await fork("throws"))?.exitstatus()).toBe(1);
  });

  it("reports the status of a fork whose promise never settles", async () => {
    const { fork } = await load(
      `it("never settles", () => { collect(); return new Promise(() => {}); });`,
    );
    expect((await fork("never settles"))?.exitstatus()).toBe(13);
  });

  it("reports the status of a fork that throws before its test starts", async () => {
    const { fork } = await load(
      `Object.defineProperty(process, "pid", { value: process.pid, configurable: false, writable: false });
it("any", () => {});`,
    );
    expect((await fork("any"))?.exitstatus()).toBe(1);
  });

  it("keeps serving when a signal interrupts the parent", async () => {
    const { fork } = await load(
      `process.on("SIGUSR2", () => {});
it("signals", async () => {
  for (let i = 0; i < 20; i++) {
    process.kill(process.ppid, "SIGUSR2");
    await new Promise((resolve) => setTimeout(resolve, 7));
  }
});`,
    );
    expect((await fork("signals"))?.exitstatus()).toBe(0);
    expect((await fork("signals"))?.exitstatus()).toBe(0);
  });

  it("emits beforeExit in a fork with nothing left to wait for", async () => {
    const { fork } = await load(
      `it("resumes", () => new Promise((resolve) => {
  process.once("beforeExit", () => setTimeout(resolve, 10));
}));`,
    );
    expect((await fork("resumes"))?.exitstatus()).toBe(0);
  });

  it("emits beforeExit again after each time the work it started ends", async () => {
    const { fork } = await load(
      `import { readFile } from "node:fs";
it("reads", () => new Promise<void>((resolve) => {
  let reads = 0;
  process.on("beforeExit", async () => {
    await null;
    if (++reads === 3) resolve();
    else readFile("/etc/hosts", () => {});
  });
}));`,
    );
    expect((await fork("reads"))?.exitstatus()).toBe(0);
  });

  it("does not end a fork that waits on a timer", async () => {
    const { fork } = await load(
      `it("sleeps", () => new Promise((resolve) => { setTimeout(resolve, 1500); }));`,
    );
    expect((await fork("sleeps"))?.exitstatus()).toBe(0);
  });

  it("does not end a fork that waits on the thread pool", async () => {
    const { fork } = await load(
      `it("derives", () => new Promise((resolve) => {
  crypto.scrypt("a", "b", 64, { N: 2 ** 18, r: 8, p: 2, maxmem: 2 ** 30 }, resolve);
}));`,
    );
    expect((await fork("derives"))?.exitstatus()).toBe(0);
  });

  it("runs exit listeners before the fork ends", async () => {
    const { fork, reported } = await load(
      `const loader = process.pid;
process.on("exit", () => { if (process.pid !== loader) report("parent's"); });
it("exits", () => { process.on("exit", () => report("test's")); });`,
    );
    expect((await fork("exits"))?.exitstatus()).toBe(0);
    expect(reported()).toEqual(["parent's", "test's"]);
  });

  it("gives each fork its own random values", async () => {
    const { fork, reported } = await load(
      `const values = () => [crypto.randomUUID(), crypto.randomInt(2 ** 47), Math.random(), kernelRand()];
values();
it("draws", () => { values().forEach(report); });`,
    );
    await Promise.all([fork("draws"), fork("draws"), fork("draws")]);
    expect(new Set(reported()).size).toBe(12);
  });

  it("reports a crash, and does not run the test again, when the parent dies", async () => {
    const { fork, reported } = await load(
      `it("orphans", () => { report("ran"); process.kill(process.ppid, "SIGKILL"); });`,
    );
    expect((await fork("orphans"))?.isSignaled()).toBe(true);
    expect((await fork("orphans"))?.isSignaled()).toBe(true);
    expect(reported()).toEqual(["ran"]);
  });

  it("does not fork a file that fails to load", async () => {
    const { fork } = await load(`throw new Error("raised while loading");`);
    expect(await fork("any")).toBeUndefined();
  });

  it("does not fork a process with a thread that is not Node's own", async () => {
    const { fork } = await load(
      `import { Worker } from "node:worker_threads";
new Worker("setInterval(() => {}, 1000)", { eval: true }).unref();
it("any", () => {});`,
    );
    expect(await fork("any")).toBeUndefined();
  });
});
