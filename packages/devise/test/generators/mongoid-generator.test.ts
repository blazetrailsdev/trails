import { beforeEach, describe, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import "@blazetrails/trailties/generators";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { DEVISE_ORM } from "../trails-app/config/boot.js";
import { DeviseGenerator } from "../../lib/generators/mongoid/devise-generator.js";

class MongoidGeneratorTest extends TestCase {}
MongoidGeneratorTest.tests(DeviseGenerator);
MongoidGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^MongoidGeneratorTest$/, MongoidGeneratorTest);

let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
});

describe.runIf(DEVISE_ORM === "mongoid")("MongoidGeneratorTest", () => {
  it("all files are properly created", async () => {
    await t.runGenerator(["monster"]);
    await t.assertFile("app/models/monster.ts", /devise/);
  });

  it("all files are properly deleted", async () => {
    await t.runGenerator(["monster"]);
    await t.runGenerator(["monster"], { behavior: "revoke" });
    await t.assertNoFile("app/models/monster.ts");
  });
});
