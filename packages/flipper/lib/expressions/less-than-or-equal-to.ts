import { Comparable } from "./comparable.js";

export class LessThanOrEqualTo extends Comparable {
  static override operator(): string {
    return "<=";
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LessThanOrEqualTo, null, "Flipper::Expressions::LessThanOrEqualTo"]]);
