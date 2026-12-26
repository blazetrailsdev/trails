import { Type } from "../type.js";
import { Typecast } from "../typecast.js";

export class Boolean extends Type<boolean> {
  constructor(value: unknown = null) {
    super();
    this._value = value == null ? true : Typecast.toBoolean(value);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Boolean, null, "Flipper::Types::Boolean"]]);
