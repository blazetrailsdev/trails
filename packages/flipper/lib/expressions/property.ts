import { rbObjDig } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { checkArity } from "@blazetrails/ruby-compat/string/support";

export class Property {
  static call(key: unknown, kwargs: { context: { properties?: object } }): unknown;
  static call(key: unknown, { context }: { context?: { properties?: object } } = {}): unknown {
    checkArity(arguments.length - 1, 1, 1);
    return rbObjDig(context, "properties", rbObjAsString(key));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Property, null, "Flipper::Expressions::Property"]]);
