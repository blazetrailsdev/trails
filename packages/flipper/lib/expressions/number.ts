import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Typecast } from "../typecast.js";

export class Number {
  static call(value: unknown): number | bigint | null {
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
