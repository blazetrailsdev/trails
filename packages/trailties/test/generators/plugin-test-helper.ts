import { camelize } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";

interface PluginTestHelperHost {
  pluginPath(): string;
}

export interface PluginTestHelper {
  createTestFile(name: string, options?: { pass?: boolean }): Promise<void>;
  pluginFile(path: string, contents: string, options?: { mode?: string }): Promise<void>;
}

export const PluginTestHelper = {
  createTestFile(
    this: PluginTestHelperHost & PluginTestHelper,
    name: string,
    { pass = true } = {},
  ): Promise<void> {
    return this.pluginFile(
      `test/${name}.test.ts`,
      `import "./test_helper.js";
import { describe, expect, it } from "vitest";

describe("${camelize(name)}Test", () => {
  it("truth", () => {
    console.log("${camelize(name)}Test");
    expect(${pass}, "wups!").toBe(true);
  });
});`,
    );
  },

  async pluginFile(
    this: PluginTestHelperHost,
    path: string,
    contents: string,
    { mode = "w" }: { mode?: string } = {},
  ): Promise<void> {
    await FileUtils.mkdirPAsync(File.dirname(`${this.pluginPath()}/${path}`));
    await File.writeAsync(`${this.pluginPath()}/${path}`, `${contents}\n`, { mode });
  },
};
