import "../../constants.devise-security-install-generator.generated.js";
import { Base } from "@blazetrails/trailties/generators";
import { File } from "@blazetrails/ruby-compat/file";

const __dir__ = import.meta.dirname;

export class InstallGenerator extends Base {
  static readonly LOCALES = Object.freeze([
    "by",
    "cs",
    "de",
    "en",
    "es",
    "fa",
    "fr",
    "hi",
    "it",
    "ja",
    "nl",
    "pt",
    "ru",
    "tr",
    "uk",
    "zh-CN",
    "zh-TW",
  ]);

  static {
    Object.defineProperty(this, "name", { value: "DeviseSecurity::Generators::InstallGenerator" });
    this.sourceRoot(File.expandPath("../templates", __dir__));
    this.methodAdded("copyInitializer");
    this.methodAdded("copyLocales");
  }

  /** @missingRailsArgs template — PERMANENT */
  async copyInitializer(): Promise<void> {
    await this.template("devise-security.ts", "config/initializers/devise-security.ts");
  }

  async copyLocales(): Promise<void> {
    for (const locale of InstallGenerator.LOCALES) {
      await this.copyFile(
        `../../config/locales/${locale}.ts`,
        `config/locales/devise.security-extension.${locale}.ts`,
      );
    }
  }
}

await InstallGenerator.desc("Install the devise security extension");
