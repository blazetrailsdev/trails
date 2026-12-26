import { rbObjDig } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

export class Property {
  static call(key: unknown, { context }: { context: { properties?: object } }): unknown {
    return rbObjDig(context, "properties", rbObjAsString(key));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Property, null, "Flipper::Expressions::Property"]]);
