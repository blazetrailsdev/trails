import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { Process } from "@blazetrails/ruby-compat/process";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";
import { EnvHelpers } from "../support/env-helpers.js";

interface RunnerTest extends Generation, EnvHelpers {}
class RunnerTest extends TestCase {}
include(RunnerTest, Isolation);
include(RunnerTest, EnvHelpers);

describe("RunnerTest", { timeout: 120_000 }, () => {
  let t: RunnerTest;

  beforeEach(async () => {
    t = new RunnerTest("test");
    await t.buildApp();

    await t.appFile(
      "app/models/user.ts",
      `export class User {
  static count() {
    return 42;
  }
}
`,
    );
  });

  afterEach(() => t.teardownApp());

  it("should include runner in shebang line in help without option", async () => {
    expect(await t.trails("runner", { allowFailure: true })).toContain("/trails runner");
  });

  it("should include runner in shebang line in help", async () => {
    expect(await t.trails("runner", "--help")).toContain("/trails runner");
  });

  it("should run ruby statement", async () => {
    expect(await t.trails("runner", "console.log(User.count())")).toContain("42");
  });

  it("should set argv when running code", async () => {
    const output = await t.trails(
      "runner",
      `import("@blazetrails/ruby-compat/process-adapter").then((m) => console.log(m.rbArgv().join(",")))`,
      "--foo",
      "a1",
      "-b",
      "a2",
      "a3",
      "--moo",
    );
    expect(output.trimEnd()).toBe("--foo,a1,-b,a2,a3,--moo");
  });

  it("should run file", async () => {
    await t.appFile(
      "bin/count-users.ts",
      `import { User } from "../app/models/user.ts";
console.log(User.count());
`,
    );

    expect(await t.trails("runner", "bin/count-users.ts")).toContain("42");
  });

  it("no minitest loaded in production mode", async () => {
    await t.appFile(
      "bin/print-features.ts",
      `import { LOADED_FEATURES } from "@blazetrails/ruby-compat/loaded-features";
console.log(JSON.stringify(LOADED_FEATURES.filter((f) => /minitest/.test(f))));
`,
    );
    expect(
      await rbFBackquote(
        `cd ${await t.appPath()}; TRAILS_ENV=production bin/trails runner "bin/print-features.ts"`,
      ),
    ).toContain("[]");
  });

  it("should set dollar 0 to file", async () => {
    await t.appFile(
      "bin/dollar0.ts",
      `import { argv } from "@blazetrails/ruby-compat/process-adapter";
console.log(argv[1]);
`,
    );

    expect(await t.trails("runner", "bin/dollar0.ts")).toContain("bin/dollar0.ts");
  });

  it("should set dollar program name to file", async () => {
    await t.appFile(
      "bin/program-name.ts",
      `import { argv } from "@blazetrails/ruby-compat/process-adapter";
console.log(argv[1]);
`,
    );

    expect(await t.trails("runner", "bin/program-name.ts")).toContain("bin/program-name.ts");
  });

  it("passes extra args to file", async () => {
    await t.appFile(
      "bin/program-name.ts",
      `import { rbArgv } from "@blazetrails/ruby-compat/process-adapter";
console.log(JSON.stringify(rbArgv()));
`,
    );

    expect(await t.trails("runner", "bin/program-name.ts", "a", "b")).toContain(
      JSON.stringify(["a", "b"]),
    );
  });

  it("should run stdin", async () => {
    await t.appFile("bin/count-users.ts", "console.log(User.count());\n");

    expect(
      await rbFBackquote(`cd ${await t.appPath()}; cat bin/count-users.ts | bin/trails runner -`),
    ).toContain("42");
  });

  it("with hook", async () => {
    await t.addToConfig(`
    this.runner((app) => {
      (app.config as unknown as { ran: boolean }).ran = true;
    });
`);

    expect(await t.trails("runner", "console.log(Trails.application.config.ran)")).toContain(
      "true",
    );
  });

  it("default environment", async () => {
    expect(await t.trails("runner", "console.log(Trails.env.toString())")).toContain("development");
  });

  it("environment option", async () => {
    expect(
      await t.trails("runner", "-e", "production", "console.log(Trails.env.toString())"),
    ).toContain("production");
  });

  it("environment option is properly expanded", async () => {
    expect(await t.trails("runner", "-e", "prod", "console.log(Trails.env.toString())")).toContain(
      "production",
    );
  });

  it("runner detects syntax errors", async () => {
    const output = await t.trails("runner", "console.log('hello world", { allowFailure: true });
    expect(Process.lastStatus!.isSuccess()).toBe(false);
    expect(output).toContain("Invalid or unexpected token");
  });

  it("runner detects bad script name", async () => {
    const output = await t.trails("runner", "iuiqwiourowe", { allowFailure: true });
    expect(Process.lastStatus!.isSuccess()).toBe(false);
    expect(output).toMatch(/iuiqwiourowe is not defined/);
  });

  it("environment with rails env", async () => {
    await t.withTrailsEnv("production", async () => {
      expect(await t.trails("runner", "console.log(Trails.env.toString())")).toContain(
        "production",
      );
    });
  });

  it("environment with rack env", async () => {
    await t.withRackEnv("production", async () => {
      expect(await t.trails("runner", "console.log(Trails.env.toString())")).toContain(
        "production",
      );
    });
  });

  it("can call same name class as defined in thor", async () => {
    await t.appFile(
      "app/models/task.ts",
      `export class Task {
  static count() {
    return 42;
  }
}
`,
    );

    expect(await t.trails("runner", "console.log(Task.count())")).toContain("42");
  });

  it.skipIf(ENV.ARCONN !== "postgresql")("works with database url", async () => {
    const dbName = await t.usePostgresql();
    const previousUrl = ENV["DATABASE_URL"];
    try {
      setEnv("DATABASE_URL", `postgres://localhost/${dbName}`);
      expect(await t.trails("runner", "process.stdout.write('1')")).toBe("1");
    } finally {
      setEnv("DATABASE_URL", previousUrl);
    }
  });
});
