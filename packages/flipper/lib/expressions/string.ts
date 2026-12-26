import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { checkArity } from "@blazetrails/ruby-compat/string/support";

export class String {
  static call(value: unknown): string {
    checkArity(arguments.length, 1, 1);
    return rbObjAsString(value);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => String, null, "Flipper::Expressions::String"]]);
