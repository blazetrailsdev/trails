import { File } from "@blazetrails/ruby-compat/file";
import { Hash, update } from "@blazetrails/ruby-compat/hash";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbModMethodDefined, TopLevel } from "@blazetrails/ruby-compat/object";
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

  /** @internal */
  statusUnprocessableContent(): string | null {
    try {
      return update(new Hash<string, number>(), TopLevel.Rack!.Utils.SYMBOL_TO_STATUS_CODE).key(
        422,
      );
    } catch {
      return "unprocessable_content";
    }
  }
}

TrailtiesScaffoldControllerGenerator.sourcePaths().push(File.expandPath("templates", __dir__));

TrailtiesScaffoldControllerGenerator.hookFor("jbuilder", { type: "boolean", default: true });

if (!rbModMethodDefined(TrailtiesScaffoldControllerGenerator, "permittedParams")) {
  Object.assign(TrailtiesScaffoldControllerGenerator.prototype, {
    permittedParams: ScaffoldControllerGenerator.prototype.permittedParams,
  });
}

Object.assign(TrailtiesScaffoldControllerGenerator.prototype, {
  statusUnprocessableContent: ScaffoldControllerGenerator.prototype.statusUnprocessableContent,
});
