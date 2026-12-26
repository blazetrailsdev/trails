import { Comparable } from "./comparable.js";

export class Equal extends Comparable {
  static override operator(): string {
    return "==";
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Equal, null, "Flipper::Expressions::Equal"]]);
