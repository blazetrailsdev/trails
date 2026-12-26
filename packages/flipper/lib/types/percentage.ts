import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Type } from "../type.js";
import { Typecast } from "../typecast.js";

export class Percentage extends Type<number | bigint> {
  constructor(value: unknown) {
    super();
    value = Typecast.toNumber(value);

    if ((value as number) < 0 || (value as number) > 100) {
      throw new ArgumentError(
        `value must be a positive number less than or equal to 100, but was ${rbObjAsString(value)}`,
      );
    }

    this._value = value as number | bigint;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Percentage, null, "Flipper::Types::Percentage"]]);
