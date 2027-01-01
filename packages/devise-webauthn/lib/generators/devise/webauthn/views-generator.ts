import "../../../constants.devise-webauthn-views-generator.generated.js";
import { dasherize, pluralize, presence, underscore } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class ViewsGenerator extends Base {
  /** @noRailsEquivalent PERMANENT */
  declare scope: string | null;

  static {
    Object.defineProperty(this, "name", { value: "Devise::Webauthn::ViewsGenerator" });
    this.sourceRoot(File.expandPath("../../../../app/views/devise", __dir__));

    this.argument("scope", { required: false, default: null, desc: "The scope to copy views to" });

    this.classOption("views", {
      aliases: "-v",
      type: "array",
      desc: "Select specific view directories to generate (sessions, passkeys)",
    });
    this.methodAdded("copyViews");
  }

  async copyViews(): Promise<void> {
    const views = (this.options as { views?: string[] }).views;
    if (views) {
      for (const directory of views) {
        await this.viewDirectory(directory);
      }
    } else {
      await this.viewDirectory("passkeys");
      await this.viewDirectory("second-factor-webauthn-credentials");
      await this.viewDirectory("sessions");
      await this.viewDirectory("two-factor-authentications");
    }
  }

  /** @internal */
  private async viewDirectory(name: string): Promise<void> {
    await this.directory(name, `${this.targetPath()}/${name}`);
  }

  /** @internal */
  private targetPath(): string {
    return `app/views/${this.pluralScope() ?? "devise"}`;
  }

  /** @internal */
  private pluralScope(): string | null {
    const scope = presence(this.scope);
    return scope != null ? pluralize(dasherize(underscore(scope))) : null;
  }
}

await ViewsGenerator.desc("Copies Devise::Webauthn views to your application.");
