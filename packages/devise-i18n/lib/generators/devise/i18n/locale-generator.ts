import "../../../constants.devise-i18n-locale-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Trails } from "@blazetrails/trailties";
import { NamedBase } from "@blazetrails/trailties/generators";

export class LocaleGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", { value: "Devise::I18n::LocaleGenerator" });
    this.sourceRoot(File.expandPath("../../../rails/locales", import.meta.dirname));
    this.methodAdded("copyLocale");
  }

  async copyLocale(): Promise<void> {
    await this.copyFile(
      `${this.name}.ts`,
      Trails.root()!.join("config", "locales", `devise.views.${this.name}.ts`),
    );
  }
}
