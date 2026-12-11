import { beforeEach, describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { RELEASE } from "@blazetrails/rack";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { InstallGenerator } from "../../lib/generators/devise/install-generator.js";

class InstallGeneratorTest extends TestCase {}
InstallGeneratorTest.tests(InstallGenerator);
InstallGeneratorTest.destination(File.expandPath("../../tmp", import.meta.dirname));
registerSpecType(/^InstallGeneratorTest$/, InstallGeneratorTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
});

describe("InstallGeneratorTest", () => {
  it("assert all files are properly created", async () => {
    await t.runGenerator(["--orm=active-record"]);
    await t.assertFile("config/initializers/devise.ts", /devise\/orm\/active-record/);
    await t.assertFile("config/locales/devise.en.ts");
  });

  it("fails if no ORM is specified", async () => {
    const stderr = await capture("stderr", () => t.runGenerator());

    expect(stderr).toMatch(/An ORM must be set to install Devise/);

    t.assertNoFile("config/initializers/devise.ts");
    t.assertNoFile("config/locales/devise.en.ts");
  });

  it("responder error_status based on rack version", async () => {
    await t.runGenerator(["--orm=active-record"]);

    const errorStatus = RELEASE >= "3.1" ? ":unprocessable_content" : ":unprocessable_entity";

    await t.assertFile(
      "config/initializers/devise.ts",
      new RegExp(`config\\.responder\\.errorStatus = ${JSON.stringify(errorStatus)}`),
    );
  });
});
