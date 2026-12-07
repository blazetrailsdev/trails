import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { EnvHelpers } from "../support/env-helpers.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";
import { PluginTestHelper } from "./plugin-test-helper.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
interface PluginTestRunnerTest extends PluginTestHelper, EnvHelpers, PluginHelpers {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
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
    await t.pluginFile("test/dummy/db/schema.ts", "");
  }, 120_000);

  afterEach(async () => {
    await FileUtils.rmRfAsync(t._destinationRoot);
  });

  it("run single file", async () => {
    await t.createTestFile("foo");
    await t.createTestFile("bar");
    expect(await t.runTestCommand("test/foo.test.ts")).toMatch("1 runs, 0 failures");
  }, 120_000);
});
