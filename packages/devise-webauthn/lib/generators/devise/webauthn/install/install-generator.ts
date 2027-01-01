import "../../../../constants.devise-webauthn-install-install-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class InstallGenerator extends Base {
  /** @noRailsEquivalent PERMANENT */
  declare options: Base["options"] & { resourceName: string };

  static {
    Object.defineProperty(this, "name", { value: "Devise::Webauthn::InstallGenerator" });
    this.sourceRoot(File.expandPath("templates", __dir__));

    this.classOption("resourceName", {
      type: "string",
      default: "user",
      desc: "The resource name for Devise (default: user)",
    });
    this.methodAdded("install");
    this.methodAdded("generateWebauthnCredentialModel");
    this.methodAdded("generateWebauthnIdColumn");
    this.methodAdded("generateJavascriptConfiguration");
    this.methodAdded("finalMessage");
  }

  async install(): Promise<void> {
    this.say("Installing DeviseWebauthn configuration...", ":green");

    await this.template("webauthn.ts", `config/initializers/webauthn${this.ext()}`);
    this.say(`Created initializer: config/initializers/webauthn${this.ext()}`, ":green");
  }

  async generateWebauthnCredentialModel(): Promise<void> {
    await this.invoke("devise:webauthn:webauthn-credential-model", [], {
      resourceName: this.options.resourceName,
    });
  }

  async generateWebauthnIdColumn(): Promise<void> {
    await this.invoke("devise:webauthn:webauthn-id", [], {
      resourceName: this.options.resourceName,
    });
  }

  async generateJavascriptConfiguration(): Promise<void> {
    await this.invoke("devise:webauthn:javascript-configuration");
  }

  finalMessage(): void {
    this.say(
      `\nAlmost done! Now edit \`config/initializers/webauthn${this.ext()}\` and set the \`allowedOrigins\` for your app.`,
      ":yellow",
    );
  }
}

await InstallGenerator.desc("Install Devise::Webauthn configuration into your application");
