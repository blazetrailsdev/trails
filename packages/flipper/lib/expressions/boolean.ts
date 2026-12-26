import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { Typecast } from "../typecast.js";

export class Boolean {
  static call(value: unknown): boolean {
    checkArity(arguments.length, 1, 1);
    return Typecast.toBoolean(value);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Boolean, null, "Flipper::Expressions::Boolean"]]);
