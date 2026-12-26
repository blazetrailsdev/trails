import { rtest } from "@blazetrails/ruby-compat/object";

export class Any {
  static call(...args: unknown[]): boolean {
    return args.some((arg) => rtest(arg));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Any, null, "Flipper::Expressions::Any"]]);
