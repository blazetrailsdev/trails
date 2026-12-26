import { Comparable } from "./comparable.js";

export class GreaterThan extends Comparable {
  static override operator(): string {
    return ">";
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => GreaterThan, null, "Flipper::Expressions::GreaterThan"]]);
