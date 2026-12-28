import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { clamp, type Comparable } from "@blazetrails/ruby-compat/comparable";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { Typecast } from "../typecast.js";

export class Percentage {
  static call(value: unknown): number | null {
    checkArity(arguments.length, 1, 1);
    try {
      return clamp.call(Typecast.toFloat(value) as unknown as Comparable, 0, 100) as number;
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      return null;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Percentage, null, "Flipper::Expressions::Percentage"]]);
