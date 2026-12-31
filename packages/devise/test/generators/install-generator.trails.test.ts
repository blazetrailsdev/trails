import { beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { InstallGenerator } from "../../lib/generators/devise/install-generator.js";

class InstallGeneratorTrailsTest extends TestCase {}
InstallGeneratorTrailsTest.tests(InstallGenerator);
InstallGeneratorTrailsTest.destination(Dir.mktmpdir());
registerSpecType(/^InstallGeneratorTrailsTest$/, InstallGeneratorTrailsTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
});

describe("InstallGeneratorTrailsTest", () => {
  it("shows a layout snippet that awaits the flash", async () => {
    const output = await t.runGenerator(["--orm=active-record"]);

    expect(output).toContain('<p class="notice"><%= await notice %></p>');
    expect(output).toContain('<p class="alert"><%= await alert %></p>');
  });
});
