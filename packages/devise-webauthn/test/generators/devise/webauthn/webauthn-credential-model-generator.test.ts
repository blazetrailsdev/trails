import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { WebauthnCredentialModelGenerator } from "../../../../lib/generators/devise/webauthn/webauthn-credential-model/webauthn-credential-model-generator.js";

class WebauthnCredentialModelGeneratorTest extends TestCase {}
WebauthnCredentialModelGeneratorTest.tests(WebauthnCredentialModelGenerator);
const destinationRoot = Dir.mktmpdir();
WebauthnCredentialModelGeneratorTest.destination(destinationRoot);
registerSpecType(
  /^Devise::Webauthn::WebauthnCredentialModelGenerator$/,
  WebauthnCredentialModelGeneratorTest,
);

describe("Devise::Webauthn::WebauthnCredentialModelGenerator", () => {
  let t: TestCase;

  beforeEach((context) => {
    t = context.testCase as TestCase;
    t.prepareDestination();
    File.write(File.join(destinationRoot, "tsconfig.json"), "{}");
    FileUtils.mkdirP(File.join(destinationRoot, "app/models"));
    File.write(
      File.join(destinationRoot, "app/models/webauthn-credential.ts"),
      "class WebauthnCredential {\n}\n",
    );
  });

  type Generator = { invoke(...args: unknown[]): unknown; invokeAll(): Promise<unknown> };

  async function invoke(args: string[] = []): Promise<ReturnType<typeof vi.fn>> {
    const generator = t.generator([], args) as unknown as Generator;
    const stub = vi.fn();
    generator.invoke = stub;
    await capture("stdout", () => generator.invokeAll());
    return stub;
  }

  describe("when using default resource name", () => {
    let invoked: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      invoked = await invoke();
    });

    it("invokes the active_record:model generator with correct arguments", () => {
      expect(invoked).toHaveBeenCalledWith("active-record:model", ["webauthn_credential"], {
        migration: false,
      });
    });

    it("create migration for creating webauthn credentials", async () => {
      await t.assertMigration(
        "db/migrate/create_webauthn_credentials.ts",
        async (migration: string) => {
          await t.assertInstanceMethod("change", migration, (methodBody: string) => {
            expect(methodBody).toMatch(
              /t\.references\("user", { null: false, foreignKey: true }\)/,
            );
            expect(methodBody).toMatch(
              /t\.boolean\("discoverable", { null: false, default: false }\);$/m,
            );
            expect(methodBody).toMatch(
              /t\.boolean\("uv_initialized", { null: false, default: false }\);$/m,
            );
          });
        },
      );
    });

    it("injects validations into the Passkey model", async () => {
      await t.assertFile(
        "app/models/webauthn-credential.ts",
        /this\.validates\("external_id", "public_key", "name", "sign_count", { presence: true }\)/,
      );
      await t.assertFile(
        "app/models/webauthn-credential.ts",
        /this\.validates\("external_id", { uniqueness: true }\)/,
      );
    });
  });

  describe("when using a custom resource name", () => {
    let invoked: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      invoked = await invoke(["--resource-name=admin"]);
    });

    it("invokes the active_record:model generator with correct arguments", () => {
      expect(invoked).toHaveBeenCalledWith("active-record:model", ["webauthn_credential"], {
        migration: false,
      });
    });

    it("create migration for creating webauthn credentials with correct association", async () => {
      await t.assertMigration(
        "db/migrate/create_webauthn_credentials.ts",
        async (migration: string) => {
          await t.assertInstanceMethod("change", migration, (methodBody: string) => {
            expect(methodBody).toMatch(
              /t\.references\("admin", { null: false, foreignKey: true }\)/,
            );
          });
        },
      );
    });
  });
});
