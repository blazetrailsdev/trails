import { rbObjAsString as toS } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { ImmutableStringType } from "./immutable-string.js";

export class StringType extends ImmutableStringType {
  isChangedInPlace(rawOldValue: unknown, newValue: unknown): boolean | undefined {
    if (typeof newValue === "string") {
      return !rbEqual(rawOldValue, newValue);
    }
  }

  isMutable(): boolean {
    return true;
  }

  toImmutableString(): ImmutableStringType {
    return new ImmutableStringType({
      true: this.true,
      false: this.false,
      limit: this.limit,
      precision: this.precision,
      scale: this.scale,
    });
  }

  /** @internal */
  protected castValue(value: unknown): string | null {
    if (typeof value === "string") return value;
    else if (value === true) return this.true;
    else if (value === false) return this.false;
    else return toS(value);
  }
}
