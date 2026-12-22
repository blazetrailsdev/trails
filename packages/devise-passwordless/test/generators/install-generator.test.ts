import { beforeEach, describe, expect, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { InstallGenerator } from "../../lib/generators/devise/passwordless/install-generator.js";

class InstallGeneratorTest extends TestCase {}
InstallGeneratorTest.tests(InstallGenerator);
const destinationRoot = Dir.mktmpdir();
InstallGeneratorTest.destination(destinationRoot);
registerSpecType(/^Devise::Passwordless::Generators::InstallGenerator$/, InstallGeneratorTest);

describe("Devise::Passwordless::Generators::InstallGenerator", () => {
  let t: TestCase;

  beforeEach((context) => {
    t = context.testCase as TestCase;
    t.prepareDestination();
  });

  describe("Devise installed", () => {
    const defaultDeviseInitializer = File.expandPath(
      "../templates/default/devise.ts",
      import.meta.filename,
    );
    const defaultDeviseYml = File.expandPath(
      "../templates/default/devise.en.ts",
      import.meta.filename,
    );

    const expectedDeviseInitializer = File.expandPath(
      "../templates/expected/devise.ts",
      import.meta.filename,
    );
    const expectedDeviseYml = File.expandPath(
      "../templates/expected/devise.en.ts",
      import.meta.filename,
    );
    const expectedMailerView = File.expandPath(
      "../templates/expected/magic-link.html.tse",
      import.meta.filename,
    );

    beforeEach(async () => {
      await FileUtils.mkdirPAsync(File.join(destinationRoot, "config/initializers"));
      await FileUtils.mkdirPAsync(File.join(destinationRoot, "config/locales"));
      await FileUtils.cpAsync(
        defaultDeviseInitializer,
        File.join(destinationRoot, "config/initializers/devise.ts"),
      );
      await FileUtils.cpAsync(
        defaultDeviseYml,
        File.join(destinationRoot, "config/locales/devise.en.ts"),
      );
      await t.runGenerator();
    });

    it("updates the Devise initializer with passwordless config", async () => {
      const expected = await File.readAsync(expectedDeviseInitializer);
      expect(
        await File.readAsync(File.join(destinationRoot, "config/initializers/devise.ts")),
      ).toBe(expected);
    });

    it("updates the Devise en.yml with passwordless config", async () => {
      const expected = await File.readAsync(expectedDeviseYml);
      expect(await File.readAsync(File.join(destinationRoot, "config/locales/devise.en.ts"))).toBe(
        expected,
      );
    });

    it("creates the passwordless mailer view", async () => {
      const expected = await File.readAsync(expectedMailerView);
      expect(
        await File.readAsync(
          File.join(destinationRoot, "app/views/devise/mailer/magic-link.html.tse"),
        ),
      ).toBe(expected);
    });
  });
});
