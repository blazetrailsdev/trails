import { include } from "@blazetrails/activesupport";
import { isBlank } from "@blazetrails/activesupport";
import { rbIntegerTypeP, toI } from "@blazetrails/ruby-compat/numeric";
import { rbDeclareIvar, rbModToS } from "@blazetrails/ruby-compat/object";
import {
  byteslice,
  rbStrByteslice,
  rbStrBytesize,
} from "@blazetrails/ruby-compat/string/byte-methods";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";
import { ValueType } from "./value.js";
import { RangeError } from "../errors.js";
import { Immutable } from "./helpers/immutable.js";
import { Numeric } from "./helpers/numeric.js";

const DEFAULT_LIMIT = 4;

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include Helpers::Numeric`; the class/interface merge is how `include()` surfaces on the type side.
export interface IntegerType extends Omit<Numeric, "cast" | "serialize" | "serializeCastValue"> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class IntegerType extends ValueType<number | bigint> {
  /** @internal */
  protected _max: number | bigint;
  /** @internal */
  protected _min: number | bigint;

  constructor(options?: { precision?: number; scale?: number; limit?: number }) {
    super(options);
    this._max = this.maxValue();
    this._min = this.minValue();
  }

  type(): string {
    return "integer";
  }

  deserialize(value: unknown): number | bigint | null {
    if (isBlank(value)) return null;
    return this.narrowBigInt(toI(value));
  }

  /** @inlinedFrom ActiveModel::Type::Helpers::Numeric#serialize rails/v8.1.4.1/activemodel/lib/active_model/type/helpers/numeric.rb:7-9 */
  serialize(value: unknown): unknown {
    if (rbIntegerTypeP(value)) {
      value = this.narrowBigInt(toI(value));
    } else if ((typeof value === "string" && !isSymbol(value)) || value instanceof Uint8Array) {
      const int = this.narrowBigInt(toI(value));
      if (int === 0 && (value as unknown) !== "0") {
        if (this.isNonNumericString(value)) return null;
      }
      value = int;
    } else {
      value = this.cast(value);
    }

    if (this.isOutOfRange(value as number | bigint | null)) {
      throw new RangeError(
        `${value} is out of range for ${rbModToS(this.constructor as typeof IntegerType)} with limit ${this._limit()} bytes`,
      );
    }

    return value;
  }

  serializeCastValue(value: number | bigint | null): number | bigint | null {
    if (this.isOutOfRange(value)) {
      throw new RangeError(
        `${value} is out of range for ${rbModToS(this.constructor as typeof IntegerType)} with limit ${this._limit()} bytes`,
      );
    }

    return value;
  }

  isSerializable(value: unknown, block?: (castValue: unknown) => void): boolean {
    const castValue = this.cast(value);
    if (!this.isOutOfRange(castValue)) return true;
    block?.(castValue);
    return false;
  }

  /** @internal */
  protected isOutOfRange(value: number | bigint | null): boolean {
    if (this._max == null) {
      this._max = this.maxValue();
      this._min = this.minValue();
    }
    return value != null && (this._max <= value || this._min > value);
  }

  /** @internal */
  protected castValue(value: unknown): number | bigint | null {
    if (rbIntegerTypeP(value)) {
      return this.narrowBigInt(toI(value));
    } else if (typeof value === "string" || value instanceof Uint8Array) {
      const str =
        rbStrBytesize(value) > this._limit() * 4
          ? value instanceof Uint8Array
            ? byteslice(value, 0, this._limit() * 4)
            : rbStrByteslice(value, 0, this._limit() * 4)
          : value;
      try {
        return this.narrowBigInt(toI(str));
      } catch {
        return null;
      }
    } else {
      try {
        return this.narrowBigInt(toI(value));
      } catch {
        return null;
      }
    }
  }

  /** @internal */
  protected maxValue(): number | bigint {
    return this.narrowBigInt(1n << BigInt(this._limit() * 8 - 1));
  }

  /** @internal */
  protected minValue(): number | bigint {
    return -this.maxValue();
  }

  /** @internal */
  protected _limit(): number {
    return this.limit ?? DEFAULT_LIMIT;
  }

  /** @internal */
  protected narrowBigInt(value: number | bigint): number | bigint {
    if (typeof value === "number") return value;
    const num = Number(value);
    return Number.isSafeInteger(num) ? num : value;
  }
}

rbDeclareIvar(IntegerType, "@max", "_max");
rbDeclareIvar(IntegerType, "@min", "_min");

include(IntegerType, Immutable);

include(IntegerType, Numeric);
