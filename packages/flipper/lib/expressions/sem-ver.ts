import { rbIntegerTypeP } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { SemVer as FlipperSemVer } from "../sem-ver.js";

export class SemVer {
  static call(value: unknown): FlipperSemVer | null {
    if (value instanceof FlipperSemVer) {
      return value;
    } else if (rbIntegerTypeP(value) || typeof value === "string" || value instanceof Uint8Array) {
      return FlipperSemVer.parse(value instanceof Uint8Array ? value : rbObjAsString(value));
    }
    return null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SemVer, null, "Flipper::Expressions::SemVer"]]);
