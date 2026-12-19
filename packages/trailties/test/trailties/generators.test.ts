import { describe, it } from "vitest";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { TestCase } from "../../lib/generators/test-case.js";
import "../support/isolation/abstract-unit.js";

interface GeneratorTest {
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
}
include(GeneratorTest, Isolation);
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

  // BLOCKED: trailties-test-railties-generators-engine-namespacing
  it.skip("controllers are correctly namespaced when engine is mountable", () => {});

  // BLOCKED: trailties-test-railties-generators-engine-namespacing
  it.skip("models are correctly namespaced when engine is mountable", () => {});

  // BLOCKED: trailties-test-railties-generators-engine-namespacing
  it.skip("table name prefix is correctly namespaced when engine is mountable", () => {});

  // BLOCKED: trailties-test-railties-generators-engine-namespacing
  it.skip("helpers are correctly namespaced when engine is mountable", () => {});

  // BLOCKED: trailties-test-railties-generators-engine-namespacing
  it.skip("controllers are not namespaced when engine is not mountable", () => {});

  // BLOCKED: trailties-test-railties-generators-engine-namespacing
  it.skip("models are not namespaced when engine is not mountable", () => {});

  // BLOCKED: trailties-test-railties-generators-engine-namespacing
  it.skip("helpers are not namespaced when engine is not mountable", () => {});
});
