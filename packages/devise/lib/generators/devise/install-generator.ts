import "../../constants.devise-install-generator.generated.js";
import { stripHeredoc } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/trailties/generators";
import { Error as ThorError } from "@blazetrails/thor/error";
import { File } from "@blazetrails/ruby-compat/file";
import "@blazetrails/ruby-compat/secure-random";

const __dir__ = import.meta.dirname;

export class MissingORMError extends ThorError {}

export class InstallGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Devise::Generators::InstallGenerator" });
    this.sourceRoot(File.expandPath("../templates", __dir__));
    this.classOption("orm", { required: true });
    this.methodAdded("copyInitializer");
    this.methodAdded("copyLocale");
    this.methodAdded("showReadme");
  }

  async copyInitializer(): Promise<void> {
    if (!(this.options as { orm?: string }).orm) {
      throw new MissingORMError(
        stripHeredoc(`          An ORM must be set to install Devise in your application.

          Be sure to have an ORM like Active Record or Mongoid loaded in your
          app or configure your own at \`config/application.ts\`.

            config.generators do |g|
              g.orm :your_orm_gem
            end
`),
      );
    }

    await this.template("devise.ts", "config/initializers/devise.ts");
  }

  /** @missingRailsArgs copy_file — PERMANENT */
  async copyLocale(): Promise<void> {
    await this.copyFile("../../config/locales/en.ts", "config/locales/devise.en.ts");
  }

  async showReadme(): Promise<void> {
    if (this.behavior === "invoke") await this.readme("README");
  }
}

await InstallGenerator.desc(
  "Creates a Devise initializer and copy locale files to your application.",
);

Object.defineProperty(MissingORMError, "name", { value: "Devise::Generators::MissingORMError" });
