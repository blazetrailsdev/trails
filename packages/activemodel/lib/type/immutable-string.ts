import { BigDecimal, Duration, include } from "@blazetrails/activesupport";
import { rbObjAsString as toS } from "@blazetrails/ruby-compat/object";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { ValueType } from "./value.js";
import { Immutable } from "./helpers/immutable.js";

export interface ImmutableStringTypeOptions {
  precision?: number | null;
  scale?: number | null;
  limit?: number | null;
  true?: string;
  false?: string;
}

export class ImmutableStringType extends ValueType<string> {
  readonly true: string;
  readonly false: string;

  constructor(options?: ImmutableStringTypeOptions) {
    super(options);
    this.true = options?.true ?? "t";
    this.false = options?.false ?? "f";
  }

  type(): string {
    return "string";
  }

  serialize(value: unknown): unknown {
    if (
      typeof value === "number" ||
      typeof value === "bigint" ||
      typeof value === "symbol" ||
      value instanceof Number ||
      value instanceof BigDecimal ||
      value instanceof Rational ||
      value instanceof Duration
    ) {
      return toS(value);
    }
    if (value === true) return this.true;
    if (value === false) return this.false;
    return super.serialize(value);
  }

  serializeCastValue(value: string | null): string | null {
    return value;
  }

  /** @internal */
  protected castValue(value: unknown): string | null {
    if (value === true) return this.true;
    else if (value === false) return this.false;
    else return Object.freeze(toS(value));
  }
}

include(ImmutableStringType, Immutable);
