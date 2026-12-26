import "../../../constants.inertia-tw-templates-controller-controller-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { ControllerTemplateBase } from "../../controller-template-base.js";

export class ControllerGenerator extends ControllerTemplateBase {
  static {
    Object.defineProperty(this, "name", {
      value: "InertiaTwTemplates::Generators::ControllerGenerator",
    });
    this.hideBang();
    this.sourceRoot(File.expandPath("./templates", import.meta.dirname));
  }
}
