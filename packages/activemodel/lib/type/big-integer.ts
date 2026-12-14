import { rbIntegerTypeP, toI } from "@blazetrails/ruby-compat/numeric";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";
import { IntegerType } from "./integer.js";

export class BigIntegerType extends IntegerType {
  override serialize(value: unknown): unknown {
    if (rbIntegerTypeP(value)) {
      value = this.narrowBigInt(toI(value));
    } else if ((typeof value === "string" && !isSymbol(value)) || value instanceof Uint8Array) {
      const int = this.narrowBigInt(toI(value));
      if (int === 0 && (value as unknown) !== "0") {
        if (this.isNonNumericString(value)) return null;
      }
      value = int;
    } else {
      value = super.serialize(value);
    }

    return value;
  }

  override serializeCastValue(value: number | bigint | null): number | bigint | null {
    return value;
  }

  override isSerializable(_value: unknown, _block?: (castValue: unknown) => void): boolean {
    return true;
  }

  protected override maxValue(): number {
    return Number.POSITIVE_INFINITY;
  }
}
