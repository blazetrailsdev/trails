import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { EnvHelpers } from "../support/env-helpers.js";
import { externalizeFrameworkPackages } from "../support/externalize-framework-packages.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";
import { PluginTestHelper } from "./plugin-test-helper.js";

interface PluginTestRunnerTest extends PluginTestHelper, EnvHelpers, PluginHelpers {}

class PluginTestRunnerTest {
  declare _destinationRoot: string;

  /** @internal */
  protected pluginPath(): string {
    return `${this._destinationRoot}/bukkits`;
  }

  /** @internal */
  runTestCommand(arguments_ = ""): Promise<string> {
    return Dir.chdir(this.pluginPath(), () => rbFBackquote(`bin/test ${arguments_}`));
  }
}
include(PluginTestRunnerTest, PluginTestHelper);
include(PluginTestRunnerTest, EnvHelpers);
include(PluginTestRunnerTest, PluginHelpers);

describe("PluginTestRunnerTest", () => {
  let t: PluginTestRunnerTest;

  beforeEach(async () => {
    t = new PluginTestRunnerTest();
    t._destinationRoot = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    await t.generatePlugin(`${t._destinationRoot}/bukkits`);
    await externalizeFrameworkPackages(`${t._destinationRoot}/bukkits/vitest.config.ts`);
    await t.pluginFile("test/dummy/db/schema.ts", "");
  }, 120_000);

  afterEach(async () => {
    await FileUtils.rmRfAsync(t._destinationRoot);
  });

  it("run default", async () => {
    expect(await t.runTestCommand()).toMatch("0 failures, 0 errors");
  }, 120_000);

  it("run single file", async () => {
    await t.createTestFile("foo");
    await t.createTestFile("bar");
    expect(await t.runTestCommand("test/foo.test.ts")).toMatch("1 runs, 1 assertions, 0 failures");
  }, 120_000);

  it("run multiple files", async () => {
    await t.createTestFile("foo");
    await t.createTestFile("bar");
    expect(await t.runTestCommand("test/foo.test.ts test/bar.test.ts")).toMatch(
      "2 runs, 2 assertions, 0 failures",
    );
  }, 120_000);

  it("mix files and line filters", async () => {
    await t.createTestFile("account");
    await t.pluginFile(
      "test/post.test.ts",
      `import "./test-helper.js";
import { describe, expect, it } from "vitest";

describe("PostTest", () => {
  it("post", () => {
    console.log("PostTest");
    expect(true).toBe(true);
  });

  it("line filter does not run this", () => {
    expect(true).toBe(true);
  });
});`,
    );

    const output = await t.runTestCommand("test/account.test.ts test/post.test.ts:5");
    expect(output).toMatch("AccountTest");
    expect(output).toMatch("PostTest");
    expect(output).toMatch("2 runs, 2 assertions");
  }, 120_000);

  it("multiple line filters", async () => {
    await t.createTestFile("account");
    await t.createTestFile("post");

    const output = await t.runTestCommand("test/account.test.ts:5 test/post.test.ts:5");
    expect(output).toMatch("AccountTest");
    expect(output).toMatch("PostTest");
  }, 120_000);

  it("output inline by default", async () => {
    await t.createTestFile("post", { pass: false });

    const output = await t.runTestCommand("test/post.test.ts");
    const expect_ = new RegExp(
      `Running:\n\nPostTest\nF\n\nFailure:\nPostTest#truth \\[.*?test/post\\.test\\.ts:7\\]:\nwups!\n\nbin/test (/private)?${t._destinationRoot}/bukkits/test/post\\.test\\.ts:5`,
    );
    expect(output).toMatch(expect_);
  }, 120_000);

  it("only inline failure output", async () => {
    await t.createTestFile("post", { pass: false });

    const output = await t.runTestCommand("test/post.test.ts");
    expect(output).toMatch(/Finished in.*\n1 runs, 1 assertions/);
  }, 120_000);

  it("fail fast", async () => {
    await t.createTestFile("post", { pass: false });

    expect(
      await capture("stderr", () => t.runTestCommand("test/post.test.ts --fail-fast")),
    ).toMatch(/Interrupt/);
  }, 120_000);

  it("raise error when specified file does not exist", async () => {
    const error = await capture("stderr", () => t.runTestCommand("test/not_exists.test.ts"));
    expect(error).toMatch(/Could not load test file.+test\/not_exists\.test\.ts/);
  }, 120_000);

  it("executed only once", async () => {
    await t.createTestFile("foo");
    const result = await t.runTestCommand("test/foo.test.ts");
    expect(result.match(/1 runs, 1 assertions, 0 failures/g)?.length).toBe(1);
  }, 120_000);

  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose": Ruby's parser warnings.
  it.skip("warnings option", () => {});
});
