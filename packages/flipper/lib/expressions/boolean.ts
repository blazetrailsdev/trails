import { Typecast } from "../typecast.js";

export class Boolean {
  static call(value: unknown): boolean {
    return Typecast.toBoolean(value);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Boolean, null, "Flipper::Expressions::Boolean"]]);
