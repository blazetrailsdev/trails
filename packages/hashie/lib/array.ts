import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbAryDig } from "@blazetrails/ruby-compat/hash";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { PrettyInspect } from "./extensions/array/pretty-inspect.js";

// eslint-disable-next-line unused-imports/no-unused-vars
export interface Array<T> extends Included<typeof PrettyInspect> {
  inspect(): string;
  arrayInspect(): string;
}

export class Array<T = unknown> extends globalThis.Array<T> {
  /** @noRailsEquivalent PERMANENT */
  static get [Symbol.species](): ArrayConstructor {
    return globalThis.Array;
  }

  /** @noRailsEquivalent PERMANENT */
  constructor(array: readonly T[] = []) {
    super();
    for (const value of array) this.push(value);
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
