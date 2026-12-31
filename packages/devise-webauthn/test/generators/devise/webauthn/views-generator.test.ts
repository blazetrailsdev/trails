import { beforeEach, describe, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { ViewsGenerator } from "../../../../lib/generators/devise/webauthn/views-generator.js";

class ViewsGeneratorTest extends TestCase {}
ViewsGeneratorTest.tests(ViewsGenerator);
const destinationRoot = Dir.mktmpdir();
ViewsGeneratorTest.destination(destinationRoot);
registerSpecType(/^Devise::Webauthn::ViewsGenerator$/, ViewsGeneratorTest);

describe("Devise::Webauthn::ViewsGenerator", () => {
  let t: TestCase;

  beforeEach((context) => {
    t = context.testCase as TestCase;
    t.prepareDestination();
  });

  describe("when using default scope", () => {
    it("copies the views to the correct location", async () => {
      await t.runGenerator();

      await t.assertFile("app/views/devise/sessions/new.html.tse");
      await t.assertFile("app/views/devise/passkeys/new.html.tse");
      await t.assertFile("app/views/devise/second-factor-webauthn-credentials/new.html.tse");
      await t.assertFile("app/views/devise/two-factor-authentications/new.html.tse");
    });
  });

  describe("when using a custom scope", () => {
    it("copies the views to the correct location", async () => {
      await t.runGenerator(["Admin"]);

      await t.assertFile("app/views/admins/sessions/new.html.tse");
      await t.assertFile("app/views/admins/passkeys/new.html.tse");
      await t.assertFile("app/views/admins/second-factor-webauthn-credentials/new.html.tse");
      await t.assertFile("app/views/admins/two-factor-authentications/new.html.tse");
    });
  });

  describe("when passing views option", () => {
    it("copies only the specified views", async () => {
      await t.runGenerator(["-v", "passkeys"]);

      await t.assertFile("app/views/devise/passkeys/new.html.tse");
      t.assertNoFile("app/views/devise/sessions/new.html.tse");
    });
  });
});
