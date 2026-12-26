import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { Typecast } from "../typecast.js";

export class Number {
  static call(value: unknown): number | bigint | null {
    checkArity(arguments.length, 1, 1);
    try {
      return Typecast.toNumber(value);
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      return null;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Number, null, "Flipper::Expressions::Number"]]);
