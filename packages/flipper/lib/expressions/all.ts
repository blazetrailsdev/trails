import { rtest } from "@blazetrails/ruby-compat/object";

export class All {
  static call(...args: unknown[]): boolean {
    return args.every((arg) => rtest(arg));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => All, null, "Flipper::Expressions::All"]]);
