import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import {
  greaterThanOrEqual,
  lessThanOrEqual,
  Comparable,
} from "@blazetrails/ruby-compat/comparable";
import { rbInspect, rbObjClassname } from "@blazetrails/ruby-compat/object";

type Sequence = number | string;

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include Comparable`; the class/interface merge is how the mixin surfaces on the type side. */
export interface Version extends Included<typeof Comparable> {}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above. */
export class Version {
  private _str!: string;
  private _nil!: boolean;
  private _sequences!: Sequence[];
  private _comparable!: boolean;

  constructor(obj: unknown = null) {
    if (obj instanceof Version) return obj;
    let str: string;
    if (typeof obj === "string") {
      str = obj;
    } else if (obj === null || obj === undefined) {
      str = "";
    } else {
      throw new ArgumentError(`invalid value for Version: ${rbInspect(obj)}`);
    }

    this._str = str;

    if (/^\s*$/m.test(this._str)) {
      this._nil = true;
      this._sequences = [];
      this._comparable = false;
    } else if (/^\d+$/m.test(str) || /^\d+\./m.test(str)) {
      this._nil = false;
      this._sequences = (str.match(/\d+|[A-Za-z][0-9A-Za-z-]*$/gm) ?? []).map((s) =>
        /^\d+$/m.test(s) ? parseInt(s, 10) : s,
      );
      this._comparable = true;
    } else {
      this._nil = false;
      this._sequences = [str];
      this._comparable = false;
    }
  }

  isNil(): boolean {
    return this._nil;
  }

  toA(): Sequence[] {
    return [...this._sequences];
  }

  /** @noRailsEquivalent PERMANENT */
  toStr(): string {
    return this._str;
  }

  eql(other: unknown): boolean {
    return (
      other instanceof (this.constructor as typeof Version) && this.toString() === other.toString()
    );
  }

  equals(other: unknown): boolean {
    if (other instanceof Version) {
      return this.eql(other);
    } else if (typeof other === "string") {
      return this.eql(new (this.constructor as typeof Version)(other));
    } else if (other === null || other === undefined) {
      return this.isNil();
    } else {
      return false;
    }
  }

  compareTo(other: unknown): number | null {
    if (other instanceof Version) {
      if (this._comparable) {
        const ta = this.toA();
        const tb = other.toA();
        for (let i = 0; i < 6; i++) {
          const a = ta[i] ?? 0;
          const b = tb[i] ?? 0;

          if (typeof a === "string" && typeof b === "number") {
            return -1;
          } else if (typeof a === "number" && typeof b === "string") {
            return 1;
          } else if (a === b) {
            continue;
          } else {
            return a < b ? -1 : 1;
          }
        }
        return 0;
      } else if (this.toString() === other.toString()) {
        return 0;
      } else {
        return -1;
      }
    } else if (typeof other === "string" || other === null || other === undefined) {
      return this.compareTo(new (this.constructor as typeof Version)(other));
    } else {
      return null;
    }
  }

  toString(): string {
    return this.toStr();
  }

  inspect(): string {
    return `#<${rbObjClassname(this)} ${this.toString()}>`;
  }

  lessThanOrEqual = lessThanOrEqual;
  greaterThanOrEqual = greaterThanOrEqual;
}

include(Version, Comparable);
