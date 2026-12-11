import { beforeAll, beforeEach, describe, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/active-record";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { DeviseGenerator } from "../../lib/generators/devise/devise-generator.js";

class DeviseGeneratorApp extends Application {}
class DeviseGeneratorTest extends TestCase {}
DeviseGeneratorTest.tests(DeviseGenerator);
DeviseGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^DeviseGeneratorTest$/, DeviseGeneratorTest);
let t: TestCase;

beforeAll(async () => {
  await loadIseqEval(
    File.expandPath("../../lib/generators/devise/devise-generator.ts", import.meta.dirname),
  );
  await loadIseqEval(
    File.expandPath("../../lib/generators/active-record/devise-generator.ts", import.meta.dirname),
  );
});

beforeEach(async (context) => {
  t = context.testCase as TestCase;
  Trails.application = DeviseGeneratorApp.instance();
  t.prepareDestination();
  await copyRoutes();
});

describe("DeviseGeneratorTest", () => {
  it("route generation for simple model names", async () => {
    await t.runGenerator(["monster", "name:string"]);
    await t.assertFile("config/routes.ts", /this\.deviseFor\("monsters"\)/);
  });

  it("route generation for namespaced model names", async () => {
    await t.runGenerator(["monster/goblin", "name:string"]);
    const match = /this\.deviseFor\("goblins", \{ className: "Monster::Goblin" \}\)/;
    await t.assertFile("config/routes.ts", match);
  });

  it("route generation with skip routes", async () => {
    await t.runGenerator(["monster", "name:string", "--skip-routes"]);
    const match = /this\.deviseFor\("monsters", \{ skip: "all" \}\)/;
    await t.assertFile("config/routes.ts", match);
  });
});

async function copyRoutes(): Promise<void> {
  const routes = File.expandPath("../trails-app/config/routes.ts", import.meta.dirname);
  const destination = File.join(t.destinationRoot, "config");

  FileUtils.mkdirP(destination);
  await FileUtils.cpAsync(routes, destination);
}
