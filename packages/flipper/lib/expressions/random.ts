import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { RangeError } from "@blazetrails/ruby-compat/range-error";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";

export class Random {
  static call(max: unknown = 0): number | bigint | null {
    checkArity(arguments.length, 0, 1);
    try {
      return kernelRand(max);
    } catch (e) {
      if (!(e instanceof TypeError || e instanceof RangeError)) throw e;
      return null;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Random, null, "Flipper::Expressions::Random"]]);
