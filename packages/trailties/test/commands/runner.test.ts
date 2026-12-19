import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface RunnerTest extends Generation {}
class RunnerTest extends TestCase {
  /** @internal */
  runRunnerCommand(...args: (string | { allowFailure?: boolean })[]): Promise<string> {
    const last = args.at(-1);
    const { allowFailure = false } =
      typeof last === "object" ? (args.pop() as { allowFailure?: boolean }) : {};
    return this.trails("runner", ...(args as string[]), { allowFailure });
  }
}
include(RunnerTest, Isolation);

describe("Trails::RunnerTest", { timeout: 120_000 }, () => {
  let t: RunnerTest;

  beforeEach(async () => {
    t = new RunnerTest("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it("rails runner with stdin", async () => {
    const commandOutput = await rbFBackquote(
      `echo "console.log('Hello world')" | ${await t.appPath()}/bin/trails runner -`,
    );

    expect(commandOutput).toBe("Hello world\n");
  });

  it("rails runner with file", async () => {
    await t.appFile("lib/foo.ts", "// Lib file\nexport class Foo {}\n");

    await t.appFile("foo.ts", `    console.log("Hello world");\n`);

    expect(await t.runRunnerCommand("foo.ts")).toBe("Hello world\n");
  });

  it("rails runner with file path that does not exist", async () => {
    const commandOutput = await t.runRunnerCommand("no-file-here.ts", { allowFailure: true });

    expect(commandOutput).toMatch(/The file no-file-here.ts could not be found/);
    expect(Process.lastStatus!.exitstatus()).toBe(1);
  });

  it("rails runner with ruby code", async () => {
    expect(await t.runRunnerCommand('console.log("Hello world")')).toBe("Hello world\n");
  });

  it("rails runner with conditional executor", async () => {
    expect(
      await t.runRunnerCommand("console.log(Trails.application.executor.active())", {
        allowFailure: true,
      }),
    ).toBe("true\n");

    expect(
      await t.runRunnerCommand(
        "--skip-executor",
        "console.log(Trails.application.executor.active())",
        { allowFailure: true },
      ),
    ).toBe("false\n");
  });

  it("rails runner with syntax error in ruby code", async () => {
    const commandOutput = await t.runRunnerCommand("This is not ruby code", {
      allowFailure: true,
    });

    expect(commandOutput).toMatch(/Please specify a valid ruby command/);
    expect(Process.lastStatus!.exitstatus()).toBe(1);
  });

  it("rails runner with name error in ruby code", async () => {
    expect(() => constGet(TopLevel, "IDoNotExist" as never)).toThrow(NameError);

    const commandOutput = await t.runRunnerCommand("new IDoNotExist()", { allowFailure: true });

    expect(commandOutput).toMatch(/Please specify a valid ruby command/);
    expect(Process.lastStatus!.exitstatus()).toBe(1);
  });
});
