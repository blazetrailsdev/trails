import { Comparable } from "./comparable.js";

export class GreaterThanOrEqualTo extends Comparable {
  static override operator(): string {
    return ">=";
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => GreaterThanOrEqualTo, null, "Flipper::Expressions::GreaterThanOrEqualTo"]]);
