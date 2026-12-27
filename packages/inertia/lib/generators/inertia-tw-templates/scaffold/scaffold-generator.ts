import "../../../constants.inertia-tw-templates-scaffold-scaffold-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { ScaffoldTemplateBase } from "../../scaffold-template-base.js";

export class ScaffoldGenerator extends ScaffoldTemplateBase {
  static {
    Object.defineProperty(this, "name", {
      value: "InertiaTwTemplates::Generators::ScaffoldGenerator",
    });
    this.hideBang();
    this.sourceRoot(File.expandPath("./templates", import.meta.dirname));
  }
}
