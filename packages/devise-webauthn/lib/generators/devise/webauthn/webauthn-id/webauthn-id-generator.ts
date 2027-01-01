import "../../../../constants.devise-webauthn-webauthn-id-webauthn-id-generator.generated.js";
import { pluralize, stripHeredoc, underscore } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/trailties/generators";

export class WebauthnIdGenerator extends Base {
  /** @noRailsEquivalent PERMANENT */
  declare options: Base["options"] & { resourceName: string };

  static {
    Object.defineProperty(this, "name", { value: "Devise::Webauthn::WebauthnIdGenerator" });
    this.hideBang();
    this.namespace("devise:webauthn:webauthn-id");

    this.classOption("resourceName", {
      type: "string",
      default: "user",
      desc: "The resource name for Devise (default: user)",
    });
    this.methodAdded("generateMigration");
    this.methodAdded("showInstructions");
  }

  async generateMigration(): Promise<void> {
    await this.invoke("active-record:migration", [
      `add_webauthn_id_to_${this.userTableName()}`,
      "webauthn_id:string:uniq",
    ]);
  }

  /** @missingRailsArgs say — PERMANENT */
  showInstructions(): void {
    this.say(
      stripHeredoc(`
        WebAuthn ID field has been added! Next steps:

        1. Run the migration:
           trails db:migrate

        2. Make sure your User model includes "passkeyAuthenticatable" in the devise line:
           this.devise("databaseAuthenticatable", "passkeyAuthenticatable", ...)
      `).trimStart(),
    );
  }

  /** @internal */
  private userTableName(): string {
    return underscore(pluralize(this.options.resourceName));
  }
}

await WebauthnIdGenerator.desc("Add webauthn_id field to User model");
