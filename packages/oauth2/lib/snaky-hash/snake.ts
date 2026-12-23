import { Mash } from "@blazetrails/hashie/mash.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  classModule,
  include,
  included,
  rbObjDup,
  rbObjIsKindOf,
} from "@blazetrails/ruby-compat/include";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { isSymbol, stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";

type Conversions = {
  convertKey(key: unknown): unknown;
  convertValue(val: unknown, duping?: boolean): unknown;
  underscoreString(str: unknown): string;
};
type SnakyClass = new (sourceHash: object) => Mash;

export class SnakyModulizer {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static toMod(keyType: string): Conversions {
    let convertKey: Conversions["convertKey"];
    switch (keyType) {
      case "string":
        convertKey = function (this: Conversions, key) {
          return rbObjRespondTo(key, "toSym") ? this.underscoreString(key) : key;
        };
        break;
      case "symbol":
        convertKey = function (this: Conversions, key) {
          return rbObjRespondTo(key, "toSym") ? stringToSym(this.underscoreString(key)) : key;
        };
        break;
      default:
        throw new ArgumentError(`SnakyHash: Unhandled key_type: ${keyType}`);
    }

    return {
      convertKey,

      convertValue(this: Conversions, val, duping = false) {
        if (val instanceof this.constructor) {
          return (val as Mash).dup();
        } else if (rbObjIsKindOf(val, Hash)) {
          if (duping) val = rbObjDup(val);
          return new (this.constructor as SnakyClass)(val as object);
        } else if (Array.isArray(val)) {
          return val.map((e) => this.convertValue(e));
        } else {
          return val;
        }
      },

      underscoreString(str) {
        return strip(isSymbol(str) ? symbolToS(str) : rbObjAsString(str))
          .replaceAll(" ", "_")
          .replaceAll("::", "/")
          .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
          .replace(/([a-z\d])([A-Z])/g, "$1_$2")
          .replaceAll("-", "_")
          .replace(/_+/g, "_")
          .toLowerCase();
      },
    };
  }
}

export class Snake {
  static readonly SnakyModulizer: typeof SnakyModulizer = SnakyModulizer;

  readonly #keyType: string;
  readonly #serializer: boolean;

  constructor({
    keyType = "string",
    serializer = false,
  }: { keyType?: string; serializer?: boolean } = {}) {
    this.#keyType = keyType;
    this.#serializer = serializer;
  }

  /**
   * @missingRailsCall extend — CONVERGEABLE oauth2-snaky-hash-serializer
   * @noRailsEquivalent PERMANENT
   */
  [included](base: SnakyClass): void {
    const conversionsModule = SnakyModulizer.toMod(this.#keyType);
    include(base, conversionsModule);
    if (this.#serializer) {
      throw new NotImplementedError("SnakyHash::Serializer is not ported");
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Snake, null, "SnakyHash::Snake"],
  [() => SnakyModulizer, null, "SnakyHash::Snake::SnakyModulizer"],
]);
