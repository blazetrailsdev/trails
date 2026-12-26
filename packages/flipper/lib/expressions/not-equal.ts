import { Comparable } from "./comparable.js";

export class NotEqual extends Comparable {
  static override operator(): string {
    return "!=";
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => NotEqual, null, "Flipper::Expressions::NotEqual"]]);
