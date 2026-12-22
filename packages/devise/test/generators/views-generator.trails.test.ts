import { beforeAll, beforeEach, describe, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { ViewsGenerator } from "../../lib/generators/devise/views-generator.js";

class ViewsGeneratorTrailsTest extends TestCase {}
ViewsGeneratorTrailsTest.tests(ViewsGenerator);
ViewsGeneratorTrailsTest.destination(Dir.mktmpdir());
registerSpecType(/^ViewsGeneratorTrailsTest$/, ViewsGeneratorTrailsTest);
let t: TestCase;

beforeAll(async () => {
  await loadIseqEval(
    File.expandPath("../../lib/generators/devise/views-generator.ts", import.meta.dirname),
  );
});

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
});

describe("ViewsGeneratorTrailsTest", () => {
  it("copies a multi-word scope's views into its kebab-case directory", async () => {
    await t.runGenerator(["password_user"]);
    await t.assertFile(
      "app/views/password-users/sessions/new.html.tse",
      /password-users\/shared\/links/,
    );
    t.assertNoFile("app/views/password_users/sessions/new.html.tse");
  });
});
