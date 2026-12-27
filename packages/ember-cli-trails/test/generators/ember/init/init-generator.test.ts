import "../../../trails-helper.js";
import { beforeEach, describe, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Trails } from "@blazetrails/trailties";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { InitGenerator } from "../../../../lib/generators/ember/init/init-generator.js";

class InitGeneratorTest extends TestCase {}
InitGeneratorTest.tests(InitGenerator);
InitGeneratorTest.destination(Trails.root()!.join("tmp", "init_generator_test_output").toString());
registerSpecType(/^EmberCli::InitGenerator$/, InitGeneratorTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
});

describe("EmberCli::InitGenerator", () => {
  it("generates an initializer that configures an application", async () => {
    t.prepareDestination();

    await t.runGenerator();

    await t.assertFile(
      "config/initializers/ember.ts",
      /EmberCli\.configure/,
      /c\.app\("frontend"\)/,
    );
  });
});
