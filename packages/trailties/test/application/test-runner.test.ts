import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import { Process } from "@blazetrails/ruby-compat/process";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { File } from "@blazetrails/ruby-compat/file";
import { Minitest } from "@blazetrails/activesupport/testing/assertions";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { camelize } from "@blazetrails/activesupport";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";
import { EnvHelpers } from "../support/env-helpers.js";

type Host = Generation & EnvHelpers & TestRunnerTest;

class TestRunnerTest extends TestCase {
  runTestCommand(
    this: Host,
    arguments_ = "test/unit/test.test.ts",
    opts: { allowFailure?: boolean; stderr?: boolean } = {},
  ): Promise<string> {
    return this.trails("t", ...Shellwords.shellwords(arguments_), { allowFailure: true, ...opts });
  }

  createSchema(this: Host): Promise<string> {
    return this.appFile("db/schema.ts", "");
  }

  async createModelWithFixture(this: Host): Promise<void> {
    await this.trails("generate", "model", "user", "name:string");

    await this.appFile(
      "test/fixtures/users.yml",
      `vampire:
  id: 1
  name: Koyomi Araragi
crab:
  id: 2
  name: Senjougahara Hitagi
cat:
  id: 3
  name: Tsubasa Hanekawa
`,
    );

    await this.runMigration();
  }

  createFixtureTest(this: Host, path = "unit", name = "test"): Promise<string> {
    return this.appFile(
      `test/${path}/${name}.test.ts`,
      `import "${"../".repeat(path.split("/").length)}test-helper.ts";
import { describe, it } from "vitest";
import { User } from "../../app/models/user.ts";

describe("${camelize(name)}Test", () => {
  it("test_fixture", async () => {
    console.log(\`\${await User.count()} users (\${import.meta.filename})\`);
  });
});
`,
    );
  }

  createController(this: Host): Promise<string> {
    return this.trails("generate", "controller", "admin/dashboard", "index");
  }

  runMigration(this: Host): Promise<string> {
    return this.trails("db:migrate");
  }

  createTestFile(
    this: Host,
    path = "unit",
    name = "test",
    { pass = true, print = true }: { pass?: boolean; print?: boolean } = {},
  ): Promise<string> {
    return this.appFile(
      `test/${path}/${name.replaceAll("_", "-")}.test.ts`,
      `import "${"../".repeat(path.split("/").length)}test-helper.ts"; import { describe, it, expect } from "vitest";

describe("${camelize(name)}Test", () => {
  it("truth", () => {
    ${print ? `console.log("${camelize(name)}Test");` : ""}
    expect(${pass}, "wups!").toBe(true);
  });
});
`,
    );
  }
}
include(TestRunnerTest, Isolation);
include(TestRunnerTest, EnvHelpers);
registerSpecType(/^TestRunnerTest$/, TestRunnerTest);

const lineFilterFiles = {
  mix: `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("test_post", () => {
    console.log("PostTest");
    expect(true).toBe(true);
  });

  it("test_line_filter_does_not_run_this", () => {
    expect(true).toBe(true);
  });
});
`,
  macro: `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("first filter", () => {
    console.log("PostTest:FirstFilter");
    expect(true).toBe(true);
  });

  it("line filter does not run this", () => {
    expect(true).toBe(true);
  });

  it("second filter", () => {
    console.log("PostTest:SecondFilter");
    expect(true).toBe(true);
  });
});
`,
  range: `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("first", () => {
    console.log("PostTest:FirstFilter");
    expect(true).toBe(true);
  });

  it("second", () => {
    console.log("PostTest:Second");
    expect(true).toBe(true);
  });

  it("third", () => {
    console.log("PostTest:Third");
    expect(true).toBe(true);
  });

  it("fourth", () => {
    console.log("PostTest:Fourth");
    expect(true).toBe(true);
  });
});
`,
  method: `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("test_first_filter", () => {
    console.log("PostTest:FirstFilter");
    expect(true).toBe(true);
  });

  it("test_second_filter", () => {
    console.log("PostTest:SecondFilter");
    expect(true).toBe(true);
  });

  it("test_line_filter_does_not_run_this", () => {
    expect(true).toBe(true);
  });
});
`,
  account: `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("AccountTest", () => {
  it("first filter", () => {
    console.log("AccountTest:FirstFilter");
    expect(true).toBe(true);
  });

  it("second filter", () => {
    console.log("AccountTest:SecondFilter");
    expect(true).toBe(true);
  });

  it("line filter does not run this", () => {
    expect(true).toBe(true);
  });
});
`,
  post: `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("first filter", () => {
    console.log("PostTest:FirstFilter");
    expect(true).toBe(true);
  });

  it("second filter", () => {
    console.log("PostTest:SecondFilter");
    expect(true).toBe(true);
  });

  it("line filter does not run this", () => {
    expect(true).toBe(true);
  });
});
`,
  minitest: `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("test_by_line", () => {
    console.log("by line");
    expect(true).toBe(true);
  });

  it("test_by_name", () => {
    console.log("by name");
    expect(true).toBe(true);
  });
});
`,
  same: `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("AccountTest", () => {
  it("first", () => { console.log("first"); }); it("test_second", () => { console.log("second"); });
  it("third", () => {
    console.log("third");
    expect(false).toBe(true);
  });
});
`,
  runnable: `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("truth", () => {
    expect(true).toBe(true);
  });
});

describe("SecondPostTest", () => {
  it("truth", () => {
    expect(false, "ran second runnable").toBe(true);
  });
});
`,
};

const chu2Koi = `import "../test-helper.ts";
import { describe, it } from "vitest";

describe("Chu2KoiTest", () => {
  it("test_rikka", () => {
    console.log("Rikka");
  });

  it("test_sanae", () => {
    console.log("Sanae");
  });
});
`;

async function createScaffold(t: Host): Promise<void> {
  await t.trails("generate", "scaffold", "user", "name:string");
  expect(await File.isExistAsync(`${await t.appPath()}/app/models/user.ts`)).toBeTruthy();
  await t.runMigration();
}

const applicationSystemTestCase = `import "./test-helper.ts";
import { SystemTestCase, vite } from "@blazetrails/actionpack/system-testing";

vite.vitest = await import("vitest");
vite.createServer = (await import("vite")).createServer;
vite.playwright = await import("playwright");
await SystemTestCase.startApplication();

export class ApplicationSystemTestCase extends SystemTestCase {
  static {
    this.drivenBy("playwright", { screenSize: [1400, 1400] });
  }
}
`;

function generateApplicationSystemTestCaseFile(t: Host): Promise<string> {
  return t.appFile("test/application-system-test-case.ts", applicationSystemTestCase);
}

function createParallelBlankTestFile(t: Host): Promise<string> {
  return t.appFile(
    "test/unit/parallel.test.ts",
    `import "../test-helper.ts";
import { describe, it } from "vitest";

describe("ParallelTest", () => {
  it("verify test order", () => {});
});
`,
  );
}

async function createParallelProcessesTestFile(t: Host): Promise<string[]> {
  const preamble = `import "../test-helper.ts";
import { describe, it, expect, vi } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";

const read = (path) =>
  vi.waitFor(
    async () => {
      const content = await File.readAsync(path);
      if (content === "") throw new Error(path + " is empty");
      return content;
    },
    { timeout: 60_000 },
  );
`;
  return [
    await t.appFile(
      "test/models/parallel-one.test.ts",
      `${preamble}
describe("ParallelTest", () => {
  it("one", { timeout: 90_000 }, async () => {
    expect(await read("tmp/pipe1")).toBe("x");

    await File.writeAsync("tmp/pipe2", "y");
  });
});
`,
    ),
    await t.appFile(
      "test/models/parallel-two.test.ts",
      `${preamble}
describe("ParallelTest", () => {
  it("two", { timeout: 90_000 }, async () => {
    await File.writeAsync("tmp/pipe1", "x");

    expect(await read("tmp/pipe2")).toBe("y");
  });
});
`,
    ),
  ];
}

async function createParallelThreadsTestFile(t: Host): Promise<string[]> {
  const preamble = `import "../test-helper.ts";
import { describe, it, expect } from "vitest";

const q1 = new BroadcastChannel("Q1");
const q2 = new BroadcastChannel("Q2");
const pop = (queue) =>
  new Promise((resolve) => {
    queue.onmessage = (event) => resolve(event.data);
  });
`;
  return [
    await t.appFile(
      "test/models/parallel-one.test.ts",
      `${preamble}
describe("ParallelTest", () => {
  it("one", { timeout: 90_000 }, async () => {
    expect(await pop(q1)).toBe("x");

    q2.postMessage("y");
  });
});
`,
    ),
    await t.appFile(
      "test/models/parallel-two.test.ts",
      `${preamble}
describe("ParallelTest", () => {
  it("two", { timeout: 90_000 }, async () => {
    const push = setInterval(() => q1.postMessage("x"), 10);

    expect(await pop(q2)).toBe("y");
    clearInterval(push);
  });
});
`,
    ),
  ];
}

async function exerciseParallelizationRegardlessOfMachineCoreCount(
  t: Host,
  {
    with: parallelizeWith,
    threshold = 0,
    transactionalFixtures = true,
  }: { with: "processes" | "threads"; threshold?: number; transactionalFixtures?: boolean },
): Promise<void> {
  const path = `${await t.appPath()}/vite.config.ts`;
  const config = await File.readAsync(path);
  if (!config.includes("testTimeout: 0,")) {
    throw new RuntimeError(`${path} does not set \`testTimeout\``);
  }
  const pool = parallelizeWith === "threads" ? "threads" : "forks";
  await File.writeAsync(
    path,
    config.replace("testTimeout: 0,", `testTimeout: 0,\n    maxWorkers: 2,\n    pool: "${pool}",`),
  );
  await t.addToEnvConfig(
    "test",
    `this.config.activeSupport.testParallelizationThreshold = ${threshold};`,
  );
  await t.appFile(
    "test/test-helper.ts",
    `TestCase.useTransactionalTests = ${transactionalFixtures};\n`,
    "a",
  );
}

async function runWithParallelWorkers(
  t: Host,
  parallelWorkers: string,
  fileName: string,
): Promise<string> {
  const output = await rbFBackquote(
    `cd ${await t.appPath()}; PARALLEL_WORKERS=${parallelWorkers} bin/trails t ${fileName} 2>&1`,
  );
  if (!Process.lastStatus!.isSuccess()) throw new RuntimeError(output);
  return output;
}

function createEnvTest(t: Host): Promise<string> {
  return t.appFile(
    "test/unit/env.test.ts",
    `import "../test-helper.ts";
import { describe, it } from "vitest";
import { Trails } from "@blazetrails/trailties";

describe("EnvTest", () => {
  it("test_env", () => {
    console.log(\`Current Environment: \${Trails.env}\`);
  });
});
`,
  );
}

function it(name: string, block: (t: Host) => Promise<void>): void {
  test(name, async () => {
    const t = new TestRunnerTest(name) as Host;
    await t.buildApp();
    await t.createSchema();
    try {
      await block(t);
    } finally {
      await t.teardownApp();
    }
  });
}

it.skip = (name: string, _block: (t: Host) => Promise<void>): void => {
  test.skip(name, () => {});
};

it.skipIf = (condition: boolean) => (condition ? it.skip : it);

describe.concurrent("TestRunnerTest", { timeout: 600_000 }, () => {
  let trailsEnv: string | undefined;

  beforeAll(() => {
    trailsEnv = ENV["TRAILS_ENV"];
  });

  afterAll(() => {
    setEnv("TRAILS_ENV", trailsEnv);
  });

  it("run via backwards compatibility", async () => {
    await import("../../lib/minitest/trails-plugin.js");

    expect(() => {
      Minitest.runVia["ruby"] = true;
    }).not.toThrow();

    expect(Minitest.runVia["ruby"]).toBeTruthy();
  });

  it("run file with syntax error", async (t) => {
    await t.appFile(
      "test/models/error.test.ts",
      `import "../test-helper.ts";
        function; {}
`,
    );

    const error = await capture(":stderr", () =>
      t.runTestCommand("test/models/error.test.ts", { stderr: true }),
    );
    expect(error).toMatch("syntax error");
  });

  it("load fixtures when running test suites", async (t) => {
    await t.createModelWithFixture();
    const suites = ["models", "helpers", "controllers", "mailers", "integration"];

    for (const suite of suites) {
      const directory = suite;
      await t.createFixtureTest(directory);
      expect(await t.runTestCommand(`test/${suite}`)).toMatch("3 users");
      await t.removeFile(`test/${directory}`);
    }
  });

  it("generated scaffold works with trails test", async (t) => {
    await createScaffold(t);
    expect(await t.runTestCommand("")).toMatch("0 failures, 0 errors, 0 skips");
  });

  it("generated controller works with trails test", async (t) => {
    await t.createController();
    expect(await t.runTestCommand("")).toMatch("0 failures, 0 errors, 0 skips");
  });

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "`TestUnitReporter` has no `Minitest::StatisticsReporter` superclass (`test_unit/reporter.rb:6`)" — a test file runs only under Vitest, so `node test/models/post.test.ts` has no runner to autorun it.
  it.skip("run with ruby command", async (t) => {
    await t.appFile(
      "test/models/post.test.ts",
      `import "../test-helper.ts";
import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("declarative syntax works", () => {
    console.log("PostTest");
    expect(true).toBe(true);
  });
});
`,
    );

    const output = await rbFBackquote(`cd ${await t.appPath()}; node test/models/post.test.ts`);
    expect(output).toMatch("PostTest");
    expect(output).not.toMatch("is already defined in");
  });

  it("run single file", async (t) => {
    await t.createTestFile("models", "foo");
    await t.createTestFile("models", "bar");
    expect(await t.runTestCommand("test/models/foo.test.ts")).toMatch(
      "1 runs, 1 assertions, 0 failures",
    );
  });
  it("run single file with absolute path", async (t) => {
    await t.createTestFile("models", "foo");
    await t.createTestFile("models", "bar");
    expect(await t.runTestCommand(`${await t.appPath()}/test/models/foo.test.ts`)).toMatch(
      "1 runs, 1 assertions, 0 failures",
    );
  });

  it("run multiple files", async (t) => {
    await t.createTestFile("models", "foo");
    await t.createTestFile("models", "bar");
    expect(await t.runTestCommand("test/models/foo.test.ts test/models/bar.test.ts")).toMatch(
      "2 runs, 2 assertions, 0 failures",
    );
  });

  it("run multiple files with absolute paths", async (t) => {
    await t.createTestFile("models", "foo");
    await t.createTestFile("controllers", "foobar_controller");
    await t.createTestFile("models", "bar");

    const appPath = await t.appPath();
    expect(
      await t.runTestCommand(
        `${appPath}/test/models/foo.test.ts ${appPath}/test/controllers/foobar-controller.test.ts`,
      ),
    ).toMatch("2 runs, 2 assertions, 0 failures");
  });

  it("run models", async (t) => {
    await t.createTestFile("models", "foo");
    await t.createTestFile("models", "bar");
    await t.createTestFile("controllers", "foobar_controller");
    const output = await t.runTestCommand("test/models");
    expect(output).toMatch("FooTest");
    expect(output).toMatch("BarTest");
    expect(output).toMatch("2 runs, 2 assertions, 0 failures");
  });

  it("run helpers", async (t) => {
    await t.createTestFile("helpers", "foo_helper");
    await t.createTestFile("helpers", "bar_helper");
    await t.createTestFile("controllers", "foobar_controller");
    const output = await t.runTestCommand("test/helpers");
    expect(output).toMatch("FooHelperTest");
    expect(output).toMatch("BarHelperTest");
    expect(output).toMatch("2 runs, 2 assertions, 0 failures");
  });

  it("run controllers", async (t) => {
    await t.createTestFile("controllers", "foo_controller");
    await t.createTestFile("controllers", "bar_controller");
    await t.createTestFile("models", "foo");
    const output = await t.runTestCommand("test/controllers");
    expect(output).toMatch("FooControllerTest");
    expect(output).toMatch("BarControllerTest");
    expect(output).toMatch("2 runs, 2 assertions, 0 failures");
  });

  it("run mailers", async (t) => {
    await t.createTestFile("mailers", "foo_mailer");
    await t.createTestFile("mailers", "bar_mailer");
    await t.createTestFile("models", "foo");
    const output = await t.runTestCommand("test/mailers");
    expect(output).toMatch("FooMailerTest");
    expect(output).toMatch("BarMailerTest");
    expect(output).toMatch("2 runs, 2 assertions, 0 failures");
  });

  it("run jobs", async (t) => {
    await t.createTestFile("jobs", "foo_job");
    await t.createTestFile("jobs", "bar_job");
    await t.createTestFile("models", "foo");
    const output = await t.runTestCommand("test/jobs");
    expect(output).toMatch("FooJobTest");
    expect(output).toMatch("BarJobTest");
    expect(output).toMatch("2 runs, 2 assertions, 0 failures");
  });

  it("run integration", async (t) => {
    await t.createTestFile("integration", "foo_integration");
    await t.createTestFile("models", "foo");
    const output = await t.runTestCommand("test/integration");
    expect(output).toMatch("FooIntegration");
    expect(output).toMatch("1 runs, 1 assertions, 0 failures");
  });

  it("run all suites", async (t) => {
    const suites = [
      "models",
      "helpers",
      "unit",
      "channels",
      "controllers",
      "mailers",
      "functional",
      "integration",
      "jobs",
      "mailboxes",
    ];
    for (const suite of suites) await t.createTestFile(suite, `foo_${suite}`);
    const output = await t.runTestCommand("");
    for (const suite of suites) expect(output).toMatch(`Foo${camelize(suite)}Test`);
    expect(output).toMatch("10 runs, 10 assertions, 0 failures");
  });

  it("run units", async (t) => {
    await t.createTestFile("models", "foo");
    await t.createTestFile("helpers", "bar_helper");
    await t.createTestFile("unit", "baz_unit");
    await t.createTestFile("controllers", "foobar_controller");

    const output = await t.trails("test:units", { allowFailure: true });
    expect(output).toMatch("FooTest");
    expect(output).toMatch("BarHelperTest");
    expect(output).toMatch("BazUnitTest");
    expect(output).toMatch("3 runs, 3 assertions, 0 failures");
  });

  it("run all takes options", async (t) => {
    await t.createTestFile("system", "foo");
    expect(await t.trails("test:all", "--verbose", { allowFailure: true })).toMatch("FooTest");
  });

  it("run system takes options", async (t) => {
    await t.createTestFile("system", "foo");
    expect(await t.trails("test:system", "--verbose", { allowFailure: true })).toMatch("FooTest");
  });

  it("run generators takes options", async (t) => {
    await t.createTestFile("lib/generators", "foo");
    expect(await t.trails("test:generators", "--verbose", { allowFailure: true })).toMatch(
      "FooTest",
    );
  });

  it("run channels", async (t) => {
    await t.createTestFile("channels", "foo_channel");
    await t.createTestFile("channels", "bar_channel");

    const output = await t.trails("test:channels", { allowFailure: true });
    expect(output).toMatch("FooChannelTest");
    expect(output).toMatch("BarChannelTest");
    expect(output).toMatch("2 runs, 2 assertions, 0 failures");
  });

  it("run mailboxes", async (t) => {
    await t.createTestFile("mailboxes", "foo_mailbox");
    await t.createTestFile("mailboxes", "bar_mailbox");
    await t.createTestFile("models", "foo");

    const output = await t.trails("test:mailboxes", { allowFailure: true });
    expect(output).toMatch("FooMailboxTest");
    expect(output).toMatch("BarMailboxTest");
    expect(output).toMatch("2 runs, 2 assertions, 0 failures");
  });

  it("run functionals", async (t) => {
    await t.createTestFile("mailers", "foo_mailer");
    await t.createTestFile("controllers", "bar_controller");
    await t.createTestFile("functional", "baz_functional");
    await t.createTestFile("models", "foo");

    const output = await t.trails("test:functionals", { allowFailure: true });
    expect(output).toMatch("FooMailerTest");
    expect(output).toMatch("BarControllerTest");
    expect(output).toMatch("BazFunctionalTest");
    expect(output).toMatch("3 runs, 3 assertions, 0 failures");
  });

  it("run named test", async (t) => {
    await t.appFile("test/unit/chu-2-koi.test.ts", chu2Koi);

    const output = await t.runTestCommand("-n test_rikka test/unit/chu-2-koi.test.ts");
    expect(output).toMatch("Rikka");
    expect(output).not.toMatch("Sanae");
  });

  it("run test at root", async (t) => {
    await t.appFile(
      "my.test.ts",
      `import "./test/test-helper.ts";
import { describe, it } from "vitest";

describe("MyTest", () => {
  it("rikka", () => {
    console.log("Rikka");
  });
});
`,
    );
    expect(await t.runTestCommand("my.test.ts")).toMatch("Rikka");
  });

  it("run test having a slash in its name", async (t) => {
    await t.appFile(
      "my.test.ts",
      `import "./test/test-helper.ts";
import { describe, it } from "vitest";

describe("MyTest", () => {
  it("foo/foo", () => {
    console.log("Rikka");
  });
});
`,
    );
    expect(await t.runTestCommand("my.test.ts -n foo/foo")).toMatch("Rikka");
  });

  it("run test with flags unordered", async (t) => {
    await t.appFile(
      "my.test.ts",
      `import "./test/test-helper.ts";
import { describe, it } from "vitest";

describe("MyTest", () => {
  it("foo/foo", () => {
    console.log("Rikka");
  });
});
`,
    );
    expect(await t.runTestCommand("--seed 344 my.test.ts --fail-fast -n foo/foo")).toMatch("Rikka");
  });

  it("run test after a flag without argument", async (t) => {
    await t.appFile(
      "my.test.ts",
      `import "./test/test-helper.ts";
import { describe, it } from "vitest";

describe("MyTest", () => {
  it("foo/foo", () => {
    console.log("Rikka");
  });
});
`,
    );
    expect(await t.runTestCommand("--fail-fast my.test.ts -n foo/foo")).toMatch("Rikka");
  });

  it("run matched test", async (t) => {
    await t.appFile("test/unit/chu-2-koi.test.ts", chu2Koi);

    const output = await t.runTestCommand("-n /rikka/ test/unit/chu-2-koi.test.ts");
    expect(output).toMatch("Rikka");
    expect(output).not.toMatch("Sanae");
  });

  it("declarative style string filter", async (t) => {
    await t.appFile(
      "test/models/post.test.ts",
      `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("foo", () => {
    console.log("hello foo");
    expect(true).toBe(true);
  });

  it("foo +  + again", () => {
    console.log("hello again");
    expect(true).toBe(true);
  });

  it("foo no more", () => {
    expect(false).toBe(true);
  });
});
`,
    );

    let output = await t.runTestCommand("test/models/post.test.ts -n 'foo'");
    expect(output).toMatch("hello foo");
    expect(output).toMatch("1 runs, 1 assertions, 0 failures");

    output = await t.runTestCommand("test/models/post.test.ts -n 'foo +  + again'");
    expect(output).toMatch("hello again");
    expect(output).toMatch("1 runs, 1 assertions, 0 failures");
  });

  it("declarative style regexp filter", async (t) => {
    await t.appFile(
      "test/models/post.test.ts",
      `import "../test-helper.ts"; import { describe, expect, test } from "vitest";

describe("PostTest", () => {
  test("greets foo", () => {
    console.log("hello foo");
    expect(true).toBe(true);
  });

  test("greets foo again", () => {
    console.log("hello again foo");
    expect(true).toBe(true);
  });

  test("greets +  + bar", () => {
    console.log("hello bar");
    expect(true).toBe(true);
  });

  test("greets no one", () => {
    expect(false).toBe(true);
  });
});
`,
    );

    const output = await t.runTestCommand(
      "test/models/post.test.ts -n '/greets foo|greets .  .\\ bar/'",
    );
    expect(output).toMatch("hello foo");
    expect(output).toMatch("hello again foo");
    expect(output).toMatch("hello bar");
    expect(output).toMatch("3 runs, 3 assertions, 0 failures");
  });

  it("declarative style regexp filter with minitest spec", async (t) => {
    await t.appFile(
      "test/models/post.test.ts",
      `import "../test-helper.ts"; import { describe, it, expect } from "vitest";

describe("PostTest", () => {
  it("greets foo", () => {
    console.log("hello foo");
    expect(true).toBe(true);
  });

  it("greets foo again", () => {
    console.log("hello again foo");
    expect(true).toBe(true);
  });

  it("greets +  + bar", () => {
    console.log("hello bar");
    expect(true).toBe(true);
  });

  it("greets no one", () => {
    expect(false).toBe(true);
  });
});
`,
    );

    const output = await t.runTestCommand(
      "test/models/post.test.ts -n '/greets foo|greets .  .\\ bar/'",
    );
    expect(output).toMatch("hello foo");
    expect(output).toMatch("hello again foo");
    expect(output).toMatch("hello bar");
    expect(output).toMatch("3 runs, 3 assertions, 0 failures");
  });

  it("output inline by default", async (t) => {
    await t.createTestFile("models", "post", { pass: false, print: false });
    const output = await t.runTestCommand("test/models/post.test.ts");
    expect(output).toMatch(/Failure.*PostTest#truth.*wups!/s);
  });

  it("only inline failure output", async (t) => {
    await t.createTestFile("models", "post", { pass: false });

    const output = await t.runTestCommand("test/models/post.test.ts");
    expect(output).toMatch(/Finished in.*1 runs, 1 assertions/s);
  });

  it("fail fast", async (t) => {
    await t.createTestFile("models", "post", { pass: false });
    expect(
      await capture(":stderr", () =>
        t.runTestCommand("test/models/post.test.ts --fail-fast", { stderr: true }),
      ),
    ).toMatch(/Interrupt/);
  });

  it("fail fast in parallel with processes", async (t) => {
    await exerciseParallelizationRegardlessOfMachineCoreCount(t, { with: "processes" });

    await t.appFile(
      "test/unit/parallel-one.test.ts",
      `import "../test-helper.ts";
import { describe, it, expect } from "vitest";

describe("ParallelTest", () => {
  it("verify fail fast", () => {
    expect(false).toBe(true);
  });
});
`,
    );
    await t.appFile(
      "test/unit/parallel-two.test.ts",
      `import "../test-helper.ts";
import { describe, it, expect } from "vitest";

describe("ParallelTest", () => {
  for (let n = 0; n < 4; n++) {
    it(\`verify fail fast \${n}\`, async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(true).toBe(true);
    });
  }
});
`,
    );

    let testOutput = "";
    const errorOutput = await capture(":stderr", async () => {
      testOutput = await t.runTestCommand(
        "test/unit/parallel-one.test.ts test/unit/parallel-two.test.ts --fail-fast --seed 31992",
        { stderr: true },
      );
    });

    const matches = testOutput.match(/(\d+) runs, (\d+) assertions, (\d+) failures/)!;

    expect(errorOutput).toMatch(/Interrupt/);
    expect(Number(matches[3])).toBe(1);
    expect(Number(matches[1])).toBeLessThan(11);
  });

  it("run in parallel with processes", async (t) => {
    await exerciseParallelizationRegardlessOfMachineCoreCount(t, { with: "processes" });

    const fileName = await createParallelProcessesTestFile(t);

    await t.appFile(
      "db/schema.ts",
      `import { Schema } from "@blazetrails/activerecord";

await Schema.define({ version: 1 }, async (ctx) => {
  await ctx.createTable("users", (t) => {
    t.string("name");
  });
});
`,
    );

    const output = await t.runTestCommand(fileName.join(" "), { allowFailure: false });

    expect(output).toMatch(/Finished in.*2 runs, 2 assertions, 0 failures, 0 errors, 0 skips/s);
    expect(output).toMatch(/Running \d+ tests in parallel using \d+ processes/);
    expect(output).not.toMatch("create_table(:users)");
  });

  it.skipIf(ENV["ARCONN"] !== "mysql2")(
    "parallel testing when schema is not up to date",
    async (t) => {
      await t.useMysql2();
      try {
        await exerciseParallelizationRegardlessOfMachineCoreCount(t, { with: "processes" });

        await t.trails("generate", "scaffold", "User", "name:string");
        await t.trails("db:create");
        await t.trails("db:migrate");

        const output = await t.trails("test");

        expect(output).toMatch(
          /Finished in.*7 runs, 11 assertions, 0 failures, 0 errors, 0 skips/s,
        );
        expect(output).toMatch(/Running \d+ tests in parallel using \d+ processes/);
      } finally {
        await t.trails("db:drop").catch(() => null);
      }
    },
  );

  it("parallelization is disabled when number of tests is below threshold", async (t) => {
    await exerciseParallelizationRegardlessOfMachineCoreCount(t, {
      with: "processes",
      threshold: 100,
    });

    const fileName = await createParallelBlankTestFile(t);
    const output = await t.runTestCommand(fileName, { allowFailure: false });

    expect(output).toMatch(/Running \d+ tests in a single process/);
    expect(output).not.toMatch(/Running \d+ tests in parallel using \d+ processes/);
  });

  it("parallel is enabled when PARALLEL WORKERS is set", async (t) => {
    await exerciseParallelizationRegardlessOfMachineCoreCount(t, {
      with: "processes",
      threshold: 100,
    });

    const fileName = await createParallelBlankTestFile(t);
    const output = await runWithParallelWorkers(t, "5", fileName);

    expect(output).toMatch(/Running \d+ tests in parallel using 5 processes/);
  });

  it("parallel is disabled when PARALLEL WORKERS is set to 1", async (t) => {
    await exerciseParallelizationRegardlessOfMachineCoreCount(t, {
      with: "processes",
      threshold: 100,
    });

    const fileName = await createParallelBlankTestFile(t);
    const output = await runWithParallelWorkers(t, "1", fileName);

    expect(output).not.toMatch(/Running \d+ tests in a single process/);
    expect(output).not.toMatch(/Running \d+ tests in parallel using \d+ processes/);
  });

  it("run in parallel with process worker crash", async (t) => {
    await exerciseParallelizationRegardlessOfMachineCoreCount(t, { with: "processes" });

    const fileName = await t.appFile(
      "test/models/parallel.test.ts",
      `import "../test-helper.ts";
import { describe, it } from "vitest";
import { Process } from "@blazetrails/ruby-compat/process";

describe("ParallelTest", () => {
  it("crash", () => {
    Process.kill("KILL", Process.pid);
  });
});
`,
    );

    const output = await t.runTestCommand(fileName);

    expect(output).toMatch(/RuntimeError: result not reported/);
  });

  it("run in parallel with threads", async (t) => {
    await exerciseParallelizationRegardlessOfMachineCoreCount(t, {
      with: "threads",
      transactionalFixtures: false,
    });

    const fileName = await createParallelThreadsTestFile(t);

    await t.appFile(
      "db/schema.ts",
      `import { Schema } from "@blazetrails/activerecord";

await Schema.define({ version: 1 }, async (ctx) => {
  await ctx.createTable("users", (t) => {
    t.string("name");
  });
});
`,
    );

    const output = await t.runTestCommand(fileName.join(" "), { allowFailure: false });

    expect(output).toMatch(/Finished in.*2 runs, 2 assertions, 0 failures, 0 errors, 0 skips/s);
    expect(output).not.toMatch("create_table(:users)");
  });

  it("run in parallel with unmarshalable exception", async (t) => {
    await exerciseParallelizationRegardlessOfMachineCoreCount(t, { with: "processes" });

    const file = await t.appFile(
      "test/fail.test.ts",
      `import "./test-helper.ts";
import { describe, it, expect } from "vitest";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

class BadError extends StandardError {
  constructor() {
    super();
    this.proc = () => {};
  }
}
TopLevel.BadError = BadError;

describe("FailTest", () => {
  it("fail", () => {
    throw new BadError();
    expect(true).toBe(true);
  });
});
`,
    );

    const output = await t.runTestCommand(file);

    expect(output).toMatch(
      /RuntimeError: (Wrapped undumpable exception|result not reported|Neutered Exception)/,
    );
    expect(output).toMatch("1 runs, 0 assertions, 0 failures, 1 errors");
  });

  it("run in parallel with unknown object", async (t) => {
    await exerciseParallelizationRegardlessOfMachineCoreCount(t, { with: "processes" });

    await createScaffold(t);

    await t.appFile(
      "config/environments/test.ts",
      `import { Trails } from "@blazetrails/trailties";

Trails.application.configure(function () {
  this.config.actionController.allowForgeryProtection = true;
  this.config.actionDispatch.showExceptions = "none";
});
`,
    );

    const output = await t.trails("t", "-n", "should create user", { allowFailure: true });

    expect(output).toMatch("ActionController::InvalidAuthenticityToken");
  });

  it("run in test environment by default", async (t) => {
    await createEnvTest(t);

    expect(await t.runTestCommand("test/unit/env.test.ts")).toMatch("Current Environment: test");
  });

  it("run different environment", async (t) => {
    await createEnvTest(t);

    expect(await t.runTestCommand("-e development test/unit/env.test.ts")).toMatch(
      "Current Environment: development",
    );
  });

  it("run multiple folders", async (t) => {
    await t.createTestFile("models", "account");
    await t.createTestFile("controllers", "accounts_controller");

    const output = await t.runTestCommand("test/models test/controllers");
    expect(output).toMatch("AccountTest");
    expect(output).toMatch("AccountsControllerTest");
    expect(output).toMatch("2 runs, 2 assertions, 0 failures, 0 errors, 0 skips");
  });

  it("run multiple folders with absolute paths", async (t) => {
    await t.createTestFile("models", "account");
    await t.createTestFile("controllers", "accounts_controller");
    await t.createTestFile("helpers", "foo_helper");

    const appPath = await t.appPath();
    const output = await t.runTestCommand(`${appPath}/test/models ${appPath}/test/controllers`);
    expect(output).toMatch("AccountTest");
    expect(output).toMatch("AccountsControllerTest");
    expect(output).toMatch("2 runs, 2 assertions, 0 failures, 0 errors, 0 skips");
  });

  it("run relative path with trailing slash", async (t) => {
    await t.createTestFile("models", "account");
    await t.createTestFile("controllers", "accounts_controller");

    const output = await t.runTestCommand("test/models/");
    expect(output).toMatch("AccountTest");
    expect(output).toMatch("1 runs, 1 assertions, 0 failures, 0 errors, 0 skips");
  });

  it("run relative path with leading dot slash", async (t) => {
    await t.createTestFile("models", "account");
    await t.createTestFile("models", "post");

    const output = await t.runTestCommand("./test/models/account.test.ts");
    expect(output).toMatch("AccountTest");
    expect(output).toMatch("1 runs, 1 assertions, 0 failures, 0 errors, 0 skips");
  });

  it("run windows style path", async (t) => {
    await t.createTestFile("models", "account");
    await t.createTestFile("controllers", "accounts_controller");

    const output = await t.runTestCommand("test\\\\models");
    expect(output).toMatch("AccountTest");
    expect(output).toMatch("1 runs, 1 assertions, 0 failures, 0 errors, 0 skips");
  });

  it("mix files and line filters", async (t) => {
    await t.createTestFile("models", "account");
    await t.appFile("test/models/post.test.ts", lineFilterFiles.mix);

    const output = await t.runTestCommand("test/models/account.test.ts test/models/post.test.ts:4");
    expect(output).toMatch("AccountTest");
    expect(output).toMatch("PostTest");
    expect(output).toMatch("2 runs");
  });

  it("more than one line filter macro syntax", async (t) => {
    await t.appFile("test/models/post.test.ts", lineFilterFiles.macro);

    const posCases = {
      "first line of each test": "test/models/post.test.ts:4:13",
      "interior of tests": "test/models/post.test.ts:5:14",
      "last line of each test": "test/models/post.test.ts:7:16",
    };

    for (const [name, cmd] of Object.entries(posCases)) {
      const output = await t.runTestCommand(cmd);
      expect(output, `for ${cmd} (${name})`).toMatch("PostTest:FirstFilter");
      expect(output, `for ${cmd} (${name})`).toMatch("PostTest:SecondFilter");
      expect(output, `for ${cmd} (${name})`).toMatch("2 runs");
    }

    expect(await t.runTestCommand("test/models/post.test.ts:8:17")).toMatch("0 runs");
  });

  it("line range filter syntax", async (t) => {
    await t.appFile("test/models/post.test.ts", lineFilterFiles.range);

    let output = await t.runTestCommand("test/models/post.test.ts:4-14");
    expect(output).toMatch("PostTest:First");
    expect(output).toMatch("PostTest:Second");
    expect(output).toMatch("PostTest:Third");
    expect(output).toMatch("3 runs");

    output = await t.runTestCommand("test/models/post.test.ts:4-9:19");
    expect(output).toMatch("PostTest:First");
    expect(output).toMatch("PostTest:Second");
    expect(output).toMatch("PostTest:Fourth");
    expect(output).toMatch("3 runs");

    output = await t.runTestCommand("test/models/post.test.ts:4-9:14-19");
    expect(output).toMatch("PostTest:First");
    expect(output).toMatch("PostTest:Second");
    expect(output).toMatch("PostTest:Third");
    expect(output).toMatch("PostTest:Fourth");
    expect(output).toMatch("4 runs");
  });

  it("more than one line filter test method syntax", async (t) => {
    await t.appFile("test/models/post.test.ts", lineFilterFiles.method);

    const posCases = {
      "first line of each test": "test/models/post.test.ts:4:9",
      "interior of tests": "test/models/post.test.ts:5:10",
      "last line of each test": "test/models/post.test.ts:7:12",
    };

    for (const [name, cmd] of Object.entries(posCases)) {
      const output = await t.runTestCommand(cmd);
      expect(output, `for ${cmd} (${name})`).toMatch("PostTest:FirstFilter");
      expect(output, `for ${cmd} (${name})`).toMatch("PostTest:SecondFilter");
      expect(output, `for ${cmd} (${name})`).toMatch("2 runs");
    }

    expect(await t.runTestCommand("test/models/post.test.ts:8:13")).toMatch("0 runs");
  });

  it("multiple tests on same line", async (t) => {
    await t.appFile("test/models/account.test.ts", lineFilterFiles.same);

    const output = await t.runTestCommand("test/models/account.test.ts:4");
    expect(output).toMatch("first");
    expect(output).toMatch("second");
    expect(output).not.toMatch("third");
    expect(output).toMatch("2 runs, 0 assertions, 0 failures");
  });

  it("more than one line filter with multiple files", async (t) => {
    await t.appFile("test/models/account.test.ts", lineFilterFiles.account);
    await t.appFile("test/models/post.test.ts", lineFilterFiles.post);

    const output = await t.runTestCommand(
      "test/models/account.test.ts:4:9 test/models/post.test.ts:4:9",
    );
    expect(output).toMatch("AccountTest:FirstFilter");
    expect(output).toMatch("AccountTest:SecondFilter");
    expect(output).toMatch("PostTest:FirstFilter");
    expect(output).toMatch("PostTest:SecondFilter");
    expect(output).toMatch("4 runs");
  });

  it("multiple line filters", async (t) => {
    await t.createTestFile("models", "account");
    await t.createTestFile("models", "post");

    const output = await t.runTestCommand(
      "test/models/account.test.ts:4 test/models/post.test.ts:4",
    );
    expect(output).toMatch("AccountTest");
    expect(output).toMatch("PostTest");
  });

  it("line filters trigger only one runnable", async (t) => {
    await t.appFile("test/models/post.test.ts", lineFilterFiles.runnable);

    const output = await t.runTestCommand("test/models/post.test.ts:4 --seed 30410");
    expect(output).not.toMatch("ran second runnable");
    expect(output).toMatch("1 runs");
  });

  it("line filter with minitest string filter", async (t) => {
    await t.appFile("test/models/post.test.ts", lineFilterFiles.minitest);

    const output = await t.runTestCommand("test/models/post.test.ts:4 -n test_by_name");
    expect(output).toMatch("by line");
    expect(output).toMatch("by name");
    expect(output).toMatch("2 runs");
  });

  it("raise error when specified file does not exist", async (t) => {
    const error = await capture(":stderr", () =>
      t.runTestCommand("test/not-exists.test.ts", { stderr: true }),
    );
    expect(error).toMatch(/cannot load such file.+test\/not-exists\.test\.ts/);
  });

  it("did you mean when specified file name is close", async (t) => {
    await t.createTestFile("models", "account");
    const output = await t.runTestCommand("test/models/accnt.test.ts");
    const expected = `bin/trails: Could not load test file: test/models/accnt.test.ts. (Trails::TestUnit::InvalidTestError)

Did you mean?  test/models/account.test.ts
`;
    expect(output).toBe(expected);
    expect(Process.lastStatus!.isSuccess()).toBeFalsy();
  });

  it("unrelated load error", async (t) => {
    await t.appFile(
      "test/models/account.test.ts",
      `import "../test-helper.ts";
import "does-not-exist";
import { describe, it, expect } from "vitest";

describe("AccountsTest", () => {
  it("truth", () => {
    expect(true).toBe(true);
  });
});
`,
    );

    const output = await t.runTestCommand("test/models/account.test.ts");
    expect(output).toMatch("cannot load such file -- does-not-exist");
    expect(Process.lastStatus!.isSuccess()).toBeFalsy();
  });

  it("trails db create all restores db connection", async (t) => {
    await t.createTestFile("models", "account");
    await t.trails("db:create:all", "db:migrate");
    const output = await rbFBackquote(
      `cd ${await t.appPath()}; echo ".tables" | bin/trails dbconsole`,
    );
    expect(output, "tables should be dumped").toMatch("ar_internal_metadata");
  });

  it("trails db create all restores db connection after drop", async (t) => {
    await t.createTestFile("models", "account");
    await t.trails("db:create:all");
    await t.trails("db:drop:all", "db:create:all", "db:migrate");
    const output = await rbFBackquote(
      `cd ${await t.appPath()}; echo ".tables" | bin/trails dbconsole`,
    );
    expect(output, "tables should be dumped").toMatch("ar_internal_metadata");
  });

  it("reset sessions before rollback on system tests", async (t) => {
    await generateApplicationSystemTestCaseFile(t);

    await t.appFile(
      "test/system/reset-session-before-rollback.test.ts",
      `import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { beforeEach, describe, it } from "vitest";
import { vite } from "@blazetrails/actionpack/system-testing";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";

class ResetSessionBeforeRollbackTest extends ApplicationSystemTestCase {
  teardownFixtures() {
    console.log("rollback");
    return super.teardownFixtures();
  }
}
beforeEach(() => {
  vite.contexts.add({
    async close() {
      console.log("reset sessions");
    },
  });
});
registerSpecType(/^ResetSessionBeforeRollbackTest$/, ResetSessionBeforeRollbackTest);

describe("ResetSessionBeforeRollbackTest", () => {
  it("dummy", () => {});
});
`,
    );

    const output = await t.runTestCommand("test/system/reset-session-before-rollback.test.ts");
    expect(output).toMatch("reset sessions\nrollback");
    expect(output).toMatch("1 runs, 0 assertions, 0 failures, 0 errors, 0 skips");
  });

  it("reset sessions on failed system test screenshot", async (t) => {
    await generateApplicationSystemTestCaseFile(t);

    await t.appFile(
      "test/system/reset-sessions-on-failed-system-test-screenshot.test.ts",
      `import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { beforeEach, describe, it } from "vitest";
import { vite } from "@blazetrails/actionpack/system-testing";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";

class ResetSessionsOnFailedSystemTestScreenshotTest extends ApplicationSystemTestCase {
  takeFailedScreenshot() {
    throw new Error("screenshot failed");
  }
}
beforeEach(() => {
  vite.contexts.add({
    async close() {
      console.log("reset sessions called");
    },
  });
});
registerSpecType(
  /^ResetSessionsOnFailedSystemTestScreenshotTest$/,
  ResetSessionsOnFailedSystemTestScreenshotTest,
);

describe("ResetSessionsOnFailedSystemTestScreenshotTest", () => {
  it("dummy", () => {});
});
`,
    );

    const output = await t.runTestCommand(
      "test/system/reset-sessions-on-failed-system-test-screenshot.test.ts",
    );
    expect(output).toMatch("reset sessions called");
  });

  it("failed system test screenshot should be taken before other teardown", async (t) => {
    await generateApplicationSystemTestCaseFile(t);

    await t.appFile(
      "test/system/failed-system-test-screenshot-should-be-taken-before-other-teardown.test.ts",
      `import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { describe, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";

class FailedSystemTestScreenshotShouldBeTakenBeforeOtherTeardownTest extends ApplicationSystemTestCase {
  takeFailedScreenshot() {
    console.log("take_failed_screenshot called");
    return super.takeFailedScreenshot();
  }

  teardown() {
    console.log("test teardown called");
    return super.teardown();
  }
}
registerSpecType(
  /^FailedSystemTestScreenshotShouldBeTakenBeforeOtherTeardownTest$/,
  FailedSystemTestScreenshotShouldBeTakenBeforeOtherTeardownTest,
);

describe("FailedSystemTestScreenshotShouldBeTakenBeforeOtherTeardownTest", () => {
  it("dummy", () => {});
});
`,
    );
    const output = await t.runTestCommand(
      "test/system/failed-system-test-screenshot-should-be-taken-before-other-teardown.test.ts",
    );
    expect(output).toMatch(/take_failed_screenshot called\n.*test teardown called/);
  });

  it("system tests are not run with the default test command", async (t) => {
    await t.appFile(
      "test/system/dummy.test.ts",
      `
        import "../application-system-test-case.ts";
        import { describe, it, expect } from "vitest";

        describe("DummyTest", () => {
          it("something", () => {
            expect(true).toBe(true);
          });
        });
`,
    );

    const output = await t.runTestCommand("");
    expect(output).toMatch("0 runs, 0 assertions, 0 failures, 0 errors, 0 skips");
  });

  it("run does not load file from the fixture folder", async (t) => {
    await t.createTestFile("fixtures", "smoke_foo");

    expect(await t.runTestCommand("")).toMatch(
      "0 runs, 0 assertions, 0 failures, 0 errors, 0 skips",
    );
  });

  it("can exclude files from being tested via default trails command by setting DEFAULT TEST EXCLUDE env var", async (t) => {
    await t.createTestFile("smoke", "smoke_foo");

    await t.switchEnv("DEFAULT_TEST_EXCLUDE", "test/smoke/**/*.test.ts", async () => {
      expect(await t.runTestCommand("")).toMatch(
        "0 runs, 0 assertions, 0 failures, 0 errors, 0 skips",
      );
    });
  });

  it("run app without trails loaded", async (t) => {
    await t.appFile("config/boot.ts", "// Set up anything that must run before trails loads.\n");

    expect(await t.runTestCommand("")).toMatch(
      "0 runs, 0 assertions, 0 failures, 0 errors, 0 skips",
    );
  });

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("pass TEST env on rake test", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("pass rake options", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("rake passes TESTOPTS to minitest", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("rake passes multiple TESTOPTS to minitest", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("rake runs multiple test tasks", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("rake db and test tasks parses args correctly", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("rake runs tests before other tasks when specified", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("rake exits on failure", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("system tests are not run through rake test", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("system tests are run through rake test when given in TEST", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("can exclude files from being tested via rake task by setting DEFAULT TEST EXCLUDE env var", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("running with ruby gets test env by default", async () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter"
  it.skip("running with ruby can set env via cmdline", async () => {});

  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose": Ruby's parser warnings.
  it.skip("warnings option", async () => {});
});
