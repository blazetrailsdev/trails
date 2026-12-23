import { Hash as RbHash } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { rbObjAsString, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { isSymbol, stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Array } from "./array.js";
import { PrettyInspect, type PrettyInspected } from "./extensions/pretty-inspect.js";
import { StringifyKeys } from "./extensions/stringify-keys.js";
import { Hashie } from "./logger.js";
import type { Mash } from "./mash.js";

export interface ToHashOptions {
  stringifyKeys?: boolean;
  symbolizeKeys?: boolean;
}

// eslint-disable-next-line unused-imports/no-unused-vars
export interface Hash<K, V> extends PrettyInspected, StringifyKeys {}

export class Hash<K = unknown, V = unknown> extends RbHash<K, V> {
  toMash(): Mash {
    return new Hashie.Mash(this);
  }

  override toHash(options: ToHashOptions = {}): RbHash<unknown, unknown> {
    const out = new RbHash<unknown, unknown>();
    for (const k of this.keys() as Iterable<K>) {
      let assignmentKey: unknown;
      if (rtest(options.stringifyKeys)) {
        assignmentKey = isSymbol(k) ? symbolToS(k) : rbObjAsString(k);
      } else if (rtest(options.symbolizeKeys) && typeof k === "string") {
        assignmentKey = stringToSym(k);
      } else {
        assignmentKey = k;
      }
      const value = this.get(k);
      if (value instanceof Array) {
        if (!rtest(out.get(assignmentKey))) out.set(assignmentKey, []);
        value.forEach((arrayObject) => {
          (out.get(assignmentKey) as unknown[]).push(this.maybeConvertToHash(arrayObject, options));
        });
      } else {
        out.set(assignmentKey, this.maybeConvertToHash(value, options));
      }
    }
    return out;
  }

  override toJSON(...args: unknown[]): Record<string, V> {
    return this.toHash().toJSON(...args) as Record<string, V>;
  }

  /** @internal */
  private maybeConvertToHash(object: unknown, options: ToHashOptions): unknown {
    if (!(object instanceof Hash || rbObjRespondTo(object, "toHash"))) return object;

    return this.flexiblyConvertToHash(object as RbHash<unknown, unknown>, options);
  }

  /** @internal */
  private flexiblyConvertToHash(
    object: { toHash(options?: ToHashOptions): unknown },
    options: ToHashOptions = {},
  ): unknown {
    if (rbObjMethod(object, ":toHash").arity() === 0) {
      return object.toHash();
    } else {
      return object.toHash(options);
    }
  }
}

include(Hash, PrettyInspect);
include(Hash, StringifyKeys);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Hash, null, "Hashie::Hash"]]);
