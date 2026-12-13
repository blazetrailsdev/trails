import { File } from "@blazetrails/ruby-compat/file";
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

  /**
   * @internal
   * @missingRailsCall key — PERMANENT
   */
  statusUnprocessableContent(): string | null {
    try {
      const symbols = TopLevel.Rack!.Utils.SYMBOL_TO_STATUS_CODE;
      return Object.keys(symbols).find((k) => symbols[k] === 422) ?? null;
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
