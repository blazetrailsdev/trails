import { Comparable } from "./comparable.js";

export class LessThan extends Comparable {
  static override operator(): string {
    return "<";
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LessThan, null, "Flipper::Expressions::LessThan"]]);
