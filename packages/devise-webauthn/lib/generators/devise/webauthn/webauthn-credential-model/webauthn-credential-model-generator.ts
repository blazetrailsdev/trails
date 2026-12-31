import "../../../../constants.devise-webauthn-webauthn-credential-model-webauthn-credential-model-generator.generated.js";
import { stripHeredoc, underscore } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { extend, include, type Included } from "@blazetrails/ruby-compat/include";
import { Base, ClassMethods, Migration } from "@blazetrails/trailties/generators";
import { Base as ActiveRecordGeneratorsBase } from "@blazetrails/trailties/generators/active-record";

const __dir__ = import.meta.dirname;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface WebauthnCredentialModelGenerator extends Included<typeof Migration> {}

export class WebauthnCredentialModelGenerator extends Base {
  /** @noRailsEquivalent PERMANENT */
  declare options: Base["options"] & { resourceName: string };

  static {
    Object.defineProperty(this, "name", {
      value: "Devise::Webauthn::WebauthnCredentialModelGenerator",
    });
    include(this, Migration);
    extend(this, ClassMethods);

    this.hideBang();
    this.namespace("devise:webauthn:webauthn-credential-model");

    this.sourceRoot(File.expandPath("templates", __dir__));

    this.classOption("resourceName", {
      type: "string",
      default: "user",
      desc: "The resource name for Devise (default: user)",
    });
    this.methodAdded("generateModel");
    this.methodAdded("generateMigration");
    this.methodAdded("injectWebauthnCredentialContent");
    this.methodAdded("showInstructions");
  }

  static nextMigrationNumber(dirname: string): string {
    return ActiveRecordGeneratorsBase.nextMigrationNumber(dirname);
  }

  async generateModel(): Promise<void> {
    await this.invoke("active-record:model", ["webauthn_credential"], { migration: false });
  }

  async generateMigration(): Promise<void> {
    await this.migrationTemplate(
      "webauthn_credential_migration.ts",
      `db/migrate/create_webauthn_credentials${this.ext()}`,
    );
  }

  async injectWebauthnCredentialContent(): Promise<void> {
    await this.injectIntoFile(
      `app/models/webauthn-credential${this.ext()}`,
      `  static {
    this.validates("external_id", "public_key", "name", "sign_count", { presence: true });
    this.validates("external_id", { uniqueness: true });

    this.enum("authentication_factor", { first_factor: 0, second_factor: 1 });

    this.scope("passkey", function () {
      return this.firstFactor();
    });
  }
`,
      { before: /^\}\s*$/m },
    );
  }

  /** @missingRailsArgs say — PERMANENT */
  showInstructions(): void {
    this.say(
      stripHeredoc(`
        WebauthnCredential model has been generated! Next steps:

        1. Run the migration:
           trails db:migrate

        2. Make sure your User model includes "passkeyAuthenticatable" in the devise line:
           this.devise("databaseAuthenticatable", "passkeyAuthenticatable", ...)
      `).trimStart(),
    );
  }

  /** @internal */
  private userModelName(): string {
    return underscore(this.options.resourceName);
  }
}

await WebauthnCredentialModelGenerator.desc(
  "Generate a WebauthnCredential model with the required fields for WebAuthn",
);
