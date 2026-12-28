import { include } from "@blazetrails/activesupport";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Set } from "@blazetrails/ruby-compat/set";
import { ValueType } from "./value.js";
import { Immutable } from "./helpers/immutable.js";

export class BooleanType extends ValueType<boolean> {
  static readonly FALSE_VALUES: ReadonlySet<unknown> = new Set<unknown>([
    false,
    0,
    "0",
    Symbol.for("0"),
    "f",
    Symbol.for("f"),
    "F",
    Symbol.for("F"),
    "false",
    Symbol.for("false"),
    "FALSE",
    Symbol.for("FALSE"),
    "off",
    Symbol.for("off"),
    "OFF",
    Symbol.for("OFF"),
  ]).freeze();

  type(): string {
    return "boolean";
  }

  serialize(value: unknown): boolean | null {
    return this.cast(value);
  }

  serializeCastValue(value: boolean | null): boolean | null {
    return value;
  }

  /** @internal */
  protected castValue(value: unknown): boolean | null {
    if (rbEqual(value, "")) {
      return null;
    } else {
      return !BooleanType.FALSE_VALUES.has(value);
    }
  }
}

include(BooleanType, Immutable);
