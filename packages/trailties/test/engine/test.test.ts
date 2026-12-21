import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";

interface TestTest extends PluginHelpers {
  _destinationRoot: string;
}
class TestTest {
  /** @internal */
  pluginPath(): string {
    return `${this._destinationRoot}/bukkits`;
  }
}
include(TestTest, PluginHelpers);

describe("Trails::Engine::TestTest", { timeout: 600_000 }, () => {
  let t: TestTest;

  beforeEach(async () => {
    t = new TestTest();
    t._destinationRoot = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    await t.generatePlugin(`${t._destinationRoot}/bukkits`, "--mountable");
  }, 300_000);

  afterEach(async () => {
    await FileUtils.rmRfAsync(t._destinationRoot);
  });

  it("automatically synchronize test schema", async () => {
    await t.inPluginContext(t.pluginPath(), async () => {
      await rbFBackquote(`bin/trails generate model user name:string;
       bin/trails generate model todo name:string;
       TRAILS_ENV=development bin/trails db:migrate`);

      const output = await rbFBackquote("bin/trails test test/models/bukkits/user.test.ts");
      expect(output).toContain("0 runs, 0 assertions, 0 failures, 0 errors, 0 skips");
    });
  });
});
