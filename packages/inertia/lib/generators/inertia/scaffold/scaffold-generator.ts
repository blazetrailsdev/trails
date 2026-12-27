import "../../../constants.inertia-scaffold-scaffold-generator.generated.js";
import { ResourceGenerator } from "@blazetrails/trailties/generators";

export class ScaffoldGenerator extends ResourceGenerator {
  static {
    Object.defineProperty(this, "name", { value: "Inertia::Generators::ScaffoldGenerator" });
    this.removeHookFor("resourceController");
    this.removeClassOption("actions");

    this.classOption("resourceRoute", { type: "boolean" });

    this.hookFor("scaffoldController", { required: true });
  }
}
