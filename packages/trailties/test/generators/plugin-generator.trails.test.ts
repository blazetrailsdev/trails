import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PluginGenerator } from "../../lib/generators/trails/plugin/plugin-generator.js";
import { TestCase } from "../../lib/generators/test-case.js";
import { Application } from "../../lib/application.js";
import { Trails } from "../../lib/trails.js";

class PluginGeneratorApp extends Application {}
const tmpRoot = Dir.mktmpdir();
const destinationRoot = File.join(tmpRoot, "bukkits");

class PluginGeneratorTest extends TestCase {}
PluginGeneratorTest.destination(destinationRoot);
PluginGeneratorTest.tests(PluginGenerator);
PluginGeneratorTest.arguments([destinationRoot]);
registerSpecType(/^PluginGenerator(Test)?$/, PluginGeneratorTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  Trails.application = PluginGeneratorApp.instance();
});

afterEach(() => {
  Trails.application = null;
});

afterAll(async () => {
  await FileUtils.rmRfAsync(tmpRoot);
});

describe("PluginGeneratorTest", () => {
  it("edge option depends on the gemspec packages through github", () => {
    const generator = new PluginGenerator([t.destinationRoot], { edge: true });
    const names = generator.packageEntries().map((entry) => entry.name);
    expect(names).toContain("@blazetrails/activerecord");
    expect(names).toContain("@blazetrails/trailties");
    expect(names).not.toContain("@blazetrails/solid-queue");
    const github = generator
      .packageEntries()
      .filter((entry) => entry.name.startsWith("@blazetrails/"))
      .map((entry) => entry.options.github);
    expect(new Set(github)).toEqual(new Set(["blazetrailsdev/trails"]));
  });
});
