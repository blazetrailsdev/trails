import { beforeEach, describe, expect, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { RequiredArgumentMissingError, Error as ThorError } from "@blazetrails/thor/error";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { ControllersGenerator } from "../../../../lib/generators/devise/webauthn/controllers-generator.js";

class ControllersGeneratorTest extends TestCase {}
ControllersGeneratorTest.tests(ControllersGenerator);
const destinationRoot = Dir.mktmpdir();
ControllersGeneratorTest.destination(destinationRoot);
registerSpecType(/^Devise::Webauthn::ControllersGenerator$/, ControllersGeneratorTest);

describe("Devise::Webauthn::ControllersGenerator", () => {
  let t: TestCase;

  beforeEach((context) => {
    t = context.testCase as TestCase;
    t.prepareDestination();
    File.write(File.join(destinationRoot, "tsconfig.json"), "{}");
  });

  const invoke = (args: string[], options: object = {}): Promise<unknown> =>
    t.generator(args, options).invokeAll();

  describe("when no scope is passed", () => {
    it("does not create anything", async () => {
      await expect(async () => invoke([])).rejects.toThrow(
        new RequiredArgumentMissingError("No value provided for required arguments 'scope'"),
      );
      t.assertNoFile("app/controllers/passkeys-controller.ts");
      t.assertNoFile("app/controllers/second-factor-webauthn-credentials-controller.ts");
      t.assertNoFile("app/controllers/two-factor-authentications-controller.ts");
      t.assertNoFile("app/controllers/passkey-authentication-options-controller.ts");
      t.assertNoFile("app/controllers/passkey-registration-options-controller.ts");
      t.assertNoFile("app/controllers/security-key-authentication-options-controller.ts");
      t.assertNoFile("app/controllers/security-key-registration-options-controller.ts");
    });
  });

  describe("when using a custom scope", () => {
    it("create controllers properly scoped with scope param", async () => {
      await invoke(["users"]);

      await t.assertFile(
        "app/controllers/users/passkeys-controller.ts",
        /Users::PasskeysController/,
      );
      await t.assertFile(
        "app/controllers/users/second-factor-webauthn-credentials-controller.ts",
        /Users::SecondFactorWebauthnCredentialsController/,
      );
      await t.assertFile(
        "app/controllers/users/two-factor-authentications-controller.ts",
        /Users::TwoFactorAuthenticationsController/,
      );
      await t.assertFile(
        "app/controllers/users/passkey-authentication-options-controller.ts",
        /Users::PasskeyAuthenticationOptionsController/,
      );
      await t.assertFile(
        "app/controllers/users/passkey-registration-options-controller.ts",
        /Users::PasskeyRegistrationOptionsController/,
      );
      await t.assertFile(
        "app/controllers/users/security-key-authentication-options-controller.ts",
        /Users::SecurityKeyAuthenticationOptionsController/,
      );
      await t.assertFile(
        "app/controllers/users/security-key-registration-options-controller.ts",
        /Users::SecurityKeyRegistrationOptionsController/,
      );
    });
  });

  describe("when using -c to select specific controllers", () => {
    it("generates only the selected controllers", async () => {
      await invoke(["users"], { controllers: ["passkeys", "two-factor-authentications"] });

      await t.assertFile(
        "app/controllers/users/passkeys-controller.ts",
        /Users::PasskeysController/,
      );
      await t.assertFile(
        "app/controllers/users/two-factor-authentications-controller.ts",
        /Users::TwoFactorAuthenticationsController/,
      );

      t.assertNoFile("app/controllers/users/second-factor-webauthn-credentials-controller.ts");
    });
  });

  describe("when -c includes an unknown controller", () => {
    it("raises an error", async () => {
      await expect(async () =>
        invoke(["users"], { controllers: ["passkeys", "not-a-real-controller"] }),
      ).rejects.toThrow(ThorError);
    });
  });
});
