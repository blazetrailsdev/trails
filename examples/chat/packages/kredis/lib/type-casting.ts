import {
  DecimalType,
  FloatType,
  IntegerType,
  StringType,
  type ValueType,
} from "@blazetrails/activemodel";
import { flatten, rbFArray } from "@blazetrails/ruby-compat/array";
import { classModule } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Boolean } from "./type/boolean.js";
import { DateTime } from "./type/datetime.js";
import { Json } from "./type/json.js";

export class InvalidType extends StandardError {}

const TYPES: Record<string, ValueType> = {
  string: new StringType(),
  integer: new IntegerType(),
  decimal: new DecimalType(),
  float: new FloatType(),
  boolean: new Boolean(),
  datetime: new DateTime(),
  json: new Json(),
};

export class TypeCasting {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly InvalidType = InvalidType;
  static readonly TYPES = TYPES;

  typeToString(value: unknown, type: string | null): unknown {
    if (type != null && !Object.hasOwn(TYPES, type)) throw new InvalidType();

    return TYPES[type ?? "string"].serialize(value);
  }

  stringToType(value: unknown, type: string | null): unknown {
    if (type != null && !Object.hasOwn(TYPES, type)) throw new InvalidType();

    return TYPES[type ?? "string"].cast(value);
  }

  typesToStrings(values: unknown, type: string | null): unknown[] {
    return flatten(rbFArray(values)).map((value) => this.typeToString(value, type));
  }

  stringsToTypes(values: unknown, type: string | null): unknown[] {
    return flatten(rbFArray(values)).map((value) => this.stringToType(value, type));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => TypeCasting, null, "Kredis::TypeCasting"],
  [() => InvalidType, null, "Kredis::TypeCasting::InvalidType"],
]);
