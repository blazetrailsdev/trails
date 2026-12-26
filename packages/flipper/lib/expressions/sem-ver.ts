import { rbIntegerTypeP } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { SemVer as FlipperSemVer } from "../sem-ver.js";

export class SemVer {
  static call(value: unknown): FlipperSemVer | null {
    checkArity(arguments.length, 1, 1);
    if (value instanceof FlipperSemVer) {
      return value;
    } else if (rbIntegerTypeP(value) || typeof value === "string" || value instanceof Uint8Array) {
      return FlipperSemVer.parse(rbObjAsString(value));
    }
    return null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SemVer, null, "Flipper::Expressions::SemVer"]]);
