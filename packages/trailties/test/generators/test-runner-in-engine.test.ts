import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { EnvHelpers } from "../support/env-helpers.js";
import { externalizeFrameworkPackages } from "../support/externalize-framework-packages.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";
import { PluginTestHelper } from "./plugin-test-helper.js";

interface TestRunnerInEngineTest extends PluginTestHelper, EnvHelpers, PluginHelpers {}

class TestRunnerInEngineTest {
  declare _destinationRoot: string;

  /** @internal */
  protected pluginPath(): string {
    return `${this._destinationRoot}/bukkits`;
  }

  /** @internal */
  runTestCommand(arguments_ = ""): Promise<string> {
    return Dir.chdir(this.pluginPath(), () => rbFBackquote(`bin/trails test ${arguments_}`));
  }
}
include(TestRunnerInEngineTest, PluginTestHelper);
include(TestRunnerInEngineTest, EnvHelpers);
include(TestRunnerInEngineTest, PluginHelpers);

describe("TestRunnerInEngineTest", () => {
  let t: TestRunnerInEngineTest;

  beforeEach(async () => {
    t = new TestRunnerInEngineTest();
    t._destinationRoot = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    await t.generatePlugin(`${t._destinationRoot}/bukkits`, "--full");
    await externalizeFrameworkPackages(`${t._destinationRoot}/bukkits/vitest.config.ts`);
    await t.pluginFile("test/dummy/db/schema.ts", "");
  }, 240_000);

  afterEach(async () => {
    await FileUtils.rmRfAsync(t._destinationRoot);
  });

  it("run default", async () => {
    expect(await t.runTestCommand()).toMatch("0 failures, 0 errors");
  }, 240_000);

  it("rerun snippet is relative path", async () => {
    await t.createTestFile("post", { pass: false });

    const output = await t.runTestCommand("test/post.test.ts");
    const expect_ =
      /Running:\n\nPostTest\nF\n\nFailure:\nPostTest#truth \[.*?test\/post\.test\.ts:7\]:\nwups!\n\nbin\/trails test test\/post\.test\.ts:5/;
    expect(output).toMatch(expect_);
  }, 240_000);
});
