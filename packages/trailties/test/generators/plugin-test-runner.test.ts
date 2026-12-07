import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { camelize } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { PluginHelpers } from "../support/plugin-helpers.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";

class PluginTestRunnerTest extends PluginHelpers {
  declare _destinationRoot: string;

  pluginPath(): string {
    return `${this._destinationRoot}/bukkits`;
  }

  createTestFile(name: string, { pass = true } = {}): Promise<void> {
    return this.pluginFile(
      `test/${name}.test.ts`,
      `import "./test_helper.js";
import { describe, expect, it } from "vitest";

describe("${camelize(name)}Test", () => {
  it("truth", () => {
    console.log("${camelize(name)}Test");
    expect(${pass}, "wups!").toBe(true);
  });
});
`,
    );
  }

  async pluginFile(path: string, contents: string): Promise<void> {
    await FileUtils.mkdirPAsync(File.dirname(`${this.pluginPath()}/${path}`));
    await File.writeAsync(`${this.pluginPath()}/${path}`, `${contents}\n`);
  }

  runTestCommand(arguments_ = ""): Promise<string> {
    return this.inPluginContext(this.pluginPath(), () =>
      rbFBackquote(`bin/test ${arguments_} 2>&1`),
    );
  }
}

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
