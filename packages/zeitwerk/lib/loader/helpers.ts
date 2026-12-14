import { NameError as RubyNameError } from "@blazetrails/ruby-compat/name-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { NameError } from "../error.js";
import type { Loader } from "../loader.js";

const CNAME_VALIDATOR = { name: "" };

export const Helpers = {
  /**
   * @internal
   * @inventedArm replaceAll — PERMANENT
   */
  cnameFor(this: Loader, basename: string, abspath: string): string {
    basename = basename.replaceAll("-", "_");
    const cname: unknown = this.inflector.camelize(basename, abspath);
    const inflectorClass = rbObjClassname(this.inflector);

    if (typeof cname !== "string") {
      throw new TypeError(
        `${inflectorClass}#camelize must return a String, received ${rbInspect(cname)}`,
      );
    }

    if (cname.includes("::")) {
      throw new NameError(
        `wrong constant name ${cname} inferred by ${inflectorClass} from

  ${abspath}

${inflectorClass}#camelize should return a simple constant name without "::"
`,
        cname,
      );
    }

    try {
      constDefined(CNAME_VALIDATOR, cname, false);
    } catch (error) {
      if (!(error instanceof RubyNameError)) throw error;
      const pathType = this._fs.isJsExtension(abspath) ? "file" : "directory";

      throw new NameError(
        `${error.message} inferred by ${inflectorClass} from ${pathType}

  ${abspath}

Possible ways to address this:

  * Tell Zeitwerk to ignore this particular ${pathType}.
  * Tell Zeitwerk to ignore one of its parent directories.
  * Rename the ${pathType} to comply with the naming conventions.
  * Modify the inflector to handle this case.
`,
        error.constantName,
      );
    }

    return cname;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Helpers, null, "Zeitwerk::Loader::Helpers"]]);
