import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { constDefined, constGet, include, TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "../../lib/trails.js";
import type { Generation, Rack } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
interface ZeitwerkIntegrationTrailsTest extends Generation, Rack {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class ZeitwerkIntegrationTrailsTest extends TestCase {}
include(ZeitwerkIntegrationTrailsTest, Isolation);
registerSpecType(/^ZeitwerkIntegrationTrailsTest$/, ZeitwerkIntegrationTrailsTest);

const evaluated = (): string[] =>
  ((TopLevel as unknown as { evaluated?: string[] }).evaluated ??= []);

const recording = (name: string): string =>
  `import { TopLevel } from "@blazetrails/ruby-compat";
export class ${name} {}
((TopLevel as unknown as { evaluated?: string[] }).evaluated ??= []).push("${name}");`;

describe("ZeitwerkIntegrationTrailsTest", { timeout: 120_000 }, () => {
  let t: ZeitwerkIntegrationTrailsTest;

  beforeEach(async () => {
    t = new ZeitwerkIntegrationTrailsTest("test");
    await t.buildApp();
  });

  afterEach(async () => {
    await t.teardownApp();
  });

  it("autoload_lib loads lib and never evaluates what it ignores", async () => {
    await t.appFile("lib/price.ts", recording("Price"));
    await t.appFile("lib/tasks/chore.ts", recording("Chore"));
    await t.appFile("lib/assets/logo.ts", recording("Logo"));

    await t.app("development");

    expect(constDefined(TopLevel, "Price")).toBe(true);
    expect(constDefined(TopLevel, "Tasks")).toBe(false);
    expect(evaluated()).toEqual(["Price"]);
  });

  it("an ignored file is never evaluated, on boot or on reload", async () => {
    await t.appFile("app/models/kept.ts", recording("Kept"));
    await t.appFile("app/models/left_out.ts", recording("LeftOut"));
    await t.addToConfig(
      "await Trails.autoloaders.main.ignore(`${Trails.root()}/app/models/left_out.ts`);",
    );

    await t.app("development");
    await Trails.application!.reloader.reloadBang();

    expect(constDefined(TopLevel, "LeftOut")).toBe(false);
    expect(evaluated()).toEqual(["Kept", "Kept"]);
  });

  it("a custom inflection names the constant a file defines", async () => {
    await t.appFile("app/models/html-page.ts", recording("HTMLPage"));
    await t.addToConfig(`Trails.autoloaders.main.inflector.inflect({ html_page: "HTMLPage" });`);

    await t.app("development");

    expect(constDefined(TopLevel, "HTMLPage")).toBe(true);
  });

  it("collapse leaves a directory out of the constant's path", async () => {
    await t.appFile("app/models/shapes/circle.ts", recording("Circle"));
    await t.addToConfig(
      "await Trails.autoloaders.main.collapse(`${Trails.root()}/app/models/shapes`);",
    );

    await t.app("development");

    expect(constDefined(TopLevel, "Circle")).toBe(true);
    expect(constDefined(TopLevel, "Shapes")).toBe(false);
  });

  it("do_not_eager_load keeps a file unevaluated until it is loaded", async () => {
    await t.appFile("app/models/rare.ts", recording("Rare"));
    await t.addToConfig(
      "await Trails.autoloaders.main.doNotEagerLoad(`${Trails.root()}/app/models/rare.ts`);",
    );

    await t.app("development");

    expect(evaluated()).toEqual([]);
    await Trails.autoloaders.main.loadFile(`${Trails.root()}/app/models/rare.ts`);
    expect(evaluated()).toEqual(["Rare"]);
    expect(constGet(TopLevel, "Rare")).toBeTruthy();
  });

  it("a reload loads a file added since boot, and leaves autoload_once_paths alone", async () => {
    await t.appFile("extras/settled.ts", recording("Settled"));
    await t.addToConfig("this.config.autoloadOncePaths.push(`${Trails.root()}/extras`);");
    await t.addToConfig("this.config.eagerLoadPaths.push(`${Trails.root()}/extras`);");
    await t.app("development");
    const settled = constGet(TopLevel, "Settled");

    await t.appFile("app/models/added.ts", recording("Added"));
    await Trails.application!.reloader.reloadBang();

    expect(constDefined(TopLevel, "Added")).toBe(true);
    expect(constGet(TopLevel, "Settled")).toBe(settled);
    expect(evaluated()).toEqual(["Settled", "Added"]);
  });
});
