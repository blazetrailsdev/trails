import { describe, expect, it } from "vitest";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { TestCase } from "../../lib/generators/test-case.js";
import { assertInstanceMethod } from "../../lib/generators/testing/assertions.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";
import "../support/isolation/abstract-unit.js";

interface GeneratorTest extends PluginHelpers {
  appPath(...args: string[]): Promise<string>;
}
class GeneratorTest extends TestCase {
  declare _tmpPath: string | undefined;

  get destinationRoot(): string {
    return this.tmpPath("foo_bar");
  }

  tmpPath(...args: string[]): string {
    this._tmpPath ??= File.realpath(Dir.mktmpdir());
    return File.join(this._tmpPath, ...args);
  }

  enginePath(): string {
    return this.tmpPath("foo_bar");
  }

  bundledTrails(cmd: string): Promise<string> {
    return rbFBackquote(`bin/trails ${cmd}`);
  }

  trails(cmd: string): Promise<string> {
    return rbFBackquote(`node ${TRAILS_FRAMEWORK_ROOT}/packages/trailties/bin/trails.js ${cmd}`);
  }

  async buildEngine(isMountable = false): Promise<void> {
    await FileUtils.rmRfAsync(this.enginePath());
    await FileUtils.mkdirPAsync(this.enginePath());

    const mountable = isMountable ? "--mountable" : "";

    await this.trails(`plugin new ${this.enginePath()} --full ${mountable}`);

    await this.preparePlugin(this.enginePath());
  }

  buildMountableEngine(): Promise<void> {
    return this.buildEngine(true);
  }
}
include(GeneratorTest, Isolation);
include(GeneratorTest, PluginHelpers);
registerSpecType(/^RailtiesTests::GeneratorTest$/, GeneratorTest);

describe("RailtiesTests::GeneratorTest", { timeout: 120_000 }, () => {
  it("assert file with special characters", async ({ testCase }) => {
    const t = testCase as GeneratorTest;
    const path = `${await t.appPath()}/tmp`;
    const fileName = `${path}/v0.1.4~alpha+nightly`;
    FileUtils.mkdirP(path);
    FileUtils.touch(fileName);
    await t.assertFile(fileName);
  });

  it("controllers are correctly namespaced when engine is mountable", async ({ testCase }) => {
    const t = testCase as GeneratorTest;
    await t.buildMountableEngine();
    await Dir.chdir(t.enginePath(), async () => {
      await t.bundledTrails("g controller topics");
      await t.assertFile(
        "app/controllers/foo_bar/topics-controller.ts",
        /export class TopicsController/,
      );
      t.assertNoFile("app/controllers/topics-controller.ts");
    });
  });

  it("models are correctly namespaced when engine is mountable", async ({ testCase }) => {
    const t = testCase as GeneratorTest;
    await t.buildMountableEngine();
    await Dir.chdir(t.enginePath(), async () => {
      await t.bundledTrails("g model topic");
      await t.assertFile("app/models/foo_bar/topic.ts", /export class Topic/);
      t.assertNoFile("app/models/topic.ts");
    });
  });

  it("table name prefix is correctly namespaced when engine is mountable", async ({ testCase }) => {
    const t = testCase as GeneratorTest;
    await t.buildMountableEngine();
    await Dir.chdir(t.enginePath(), async () => {
      await t.bundledTrails("g model namespaced/topic");
      await t.assertFile(
        "app/models/foo_bar/namespaced.ts",
        /export const Namespaced/,
        async (content) => {
          await assertInstanceMethod("get tableNamePrefix", content, (methodContent) => {
            expect(methodContent).toMatch(/"foo_bar_namespaced_"/);
          });
        },
      );
    });
  });

  it("helpers are correctly namespaced when engine is mountable", async ({ testCase }) => {
    const t = testCase as GeneratorTest;
    await t.buildMountableEngine();
    await Dir.chdir(t.enginePath(), async () => {
      await t.bundledTrails("g helper topics");
      await t.assertFile("app/helpers/foo_bar/topics-helper.ts", /export const TopicsHelper/);
      t.assertNoFile("app/helpers/topics-helper.ts");
    });
  });

  it("controllers are not namespaced when engine is not mountable", async ({ testCase }) => {
    const t = testCase as GeneratorTest;
    await t.buildEngine();
    await Dir.chdir(t.enginePath(), async () => {
      await t.bundledTrails("g controller topics");
      await t.assertFile("app/controllers/topics-controller.ts", /export class TopicsController/);
      t.assertNoFile("app/controllers/foo_bar/topics-controller.ts");
    });
  });

  it("models are not namespaced when engine is not mountable", async ({ testCase }) => {
    const t = testCase as GeneratorTest;
    await t.buildEngine();
    await Dir.chdir(t.enginePath(), async () => {
      await t.bundledTrails("g model topic");
      await t.assertFile("app/models/topic.ts", /export class Topic/);
      t.assertNoFile("app/models/foo_bar/topic.ts");
    });
  });

  it("helpers are not namespaced when engine is not mountable", async ({ testCase }) => {
    const t = testCase as GeneratorTest;
    await t.buildEngine();
    await Dir.chdir(t.enginePath(), async () => {
      await t.bundledTrails("g helper topics");
      await t.assertFile("app/helpers/topics-helper.ts", /export const TopicsHelper/);
      t.assertNoFile("app/helpers/foo_bar/topics-helper.ts");
    });
  });
});
