import { File, classModule, rbModMethodDefined } from "@blazetrails/ruby-compat";
import { ScaffoldControllerGenerator as TrailtiesScaffoldControllerGenerator } from "@blazetrails/trailties/generators";

const __dir__ = File.dirname(decodeURIComponent(new URL(import.meta.url).pathname));

interface ScaffoldControllerGeneratorHost {
  attributesNames(): string[];
}

export class ScaffoldControllerGenerator {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  permittedParams(this: ScaffoldControllerGeneratorHost): string {
    return this.attributesNames()
      .map((name) => `:${name}`)
      .join(", ");
  }
}

TrailtiesScaffoldControllerGenerator.sourcePaths().push(File.expandPath("templates", __dir__));

TrailtiesScaffoldControllerGenerator.hookFor("jbuilder", { type: "boolean", default: true });

if (!rbModMethodDefined(TrailtiesScaffoldControllerGenerator, "permittedParams")) {
  Object.assign(TrailtiesScaffoldControllerGenerator.prototype, {
    permittedParams: ScaffoldControllerGenerator.prototype.permittedParams,
  });
}
