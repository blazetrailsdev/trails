import "../../../constants.inertia-controller-controller-generator.generated.js";
import { include, type Included } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { ControllerGenerator as TrailsControllerGenerator } from "@blazetrails/trailties/generators";
import { Helper } from "../../helper.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ControllerGenerator extends Included<typeof Helper> {}

export class ControllerGenerator extends TrailsControllerGenerator {
  static {
    Object.defineProperty(this, "name", { value: "Inertia::Generators::ControllerGenerator" });
    include(this, Helper);

    this.sourceRoot(File.expandPath("./templates", import.meta.dirname));

    this.removeHookFor("templateEngine");

    this.hookFor("inertiaTemplates", { required: true, default: Helper.guessInertiaTemplate() });
  }
}
