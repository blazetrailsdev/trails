import { rbObjAsString } from "@blazetrails/ruby-compat/object";

export class String {
  static call(value: unknown): string {
    return rbObjAsString(value);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => String, null, "Flipper::Expressions::String"]]);
