import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbAryDig } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { kernelInteger, rbNum2Int } from "@blazetrails/ruby-compat/kernel-integer";
import { PrettyInspect, type PrettyInspected } from "./extensions/array/pretty-inspect.js";

// eslint-disable-next-line unused-imports/no-unused-vars, @typescript-eslint/no-empty-object-type
export interface Array<T> extends PrettyInspected {}

export class Array<T = unknown> extends globalThis.Array<T> {
  /** @noRailsEquivalent PERMANENT */
  static get [Symbol.species](): ArrayConstructor {
    return globalThis.Array;
  }

  /** @noRailsEquivalent PERMANENT */
  constructor(size: number | readonly T[] = 0, obj: T | null = null) {
    super();
    if (typeof size !== "number") {
      for (const value of size) this.push(value);
      return;
    }
    const len = rbNum2Int(size);
    if (len < 0) throw new ArgumentError("negative array size");
    for (let i = 0; i < len; i++) this.push(obj as T);
  }

  dig(...indexes: unknown[]): unknown {
    const convertedIndexes = indexes.map((idx) => {
      try {
        return kernelInteger(idx);
      } catch (e) {
        if (!(e instanceof ArgumentError)) throw e;
        return idx;
      }
    });
    return rbAryDig(this, ...convertedIndexes);
  }
}

include(Array, PrettyInspect);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Array, null, "Hashie::Array"]]);
