import { hashAref, hashAset, hashDelete, keys } from "@blazetrails/ruby-compat/hash";
import { classModule, extend, rbObjDup } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

export const ClassMethods = {
  stringifyKeysRecursivelyBang(object: unknown): void {
    if (Array.isArray(object)) {
      object.forEach((i) => {
        this.stringifyKeysRecursivelyBang(i);
      });
    } else if (object instanceof Map || isPlainHash(object)) {
      this.stringifyKeysBang(object);
    }
  },

  stringifyKeysBang<H extends object>(hash: H): H {
    if (!isPlainHash(hash) && !rbObjRespondTo(hash, "stringifyKeysBang"))
      extend(hash, StringifyKeys);
    keys<unknown>(hash as Map<unknown, unknown>).forEach((k) => {
      this.stringifyKeysRecursivelyBang(hashAref(hash, k));
      hashAset(hash, isSymbol(k) ? symbolToS(k) : rbObjAsString(k), hashDelete(hash, k));
    });
    return hash;
  },

  stringifyKeys<H extends object>(hash: H): H {
    const copy = rbObjDup(hash);
    if (!isPlainHash(copy) && !rbObjRespondTo(copy, "stringifyKeysBang"))
      extend(copy, StringifyKeys);
    this.stringifyKeysBang(copy);
    return copy;
  },
};

export class StringifyKeys {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  static readonly ClassMethods = ClassMethods;
  declare static stringifyKeysRecursivelyBang: (typeof ClassMethods)["stringifyKeysRecursivelyBang"];
  declare static stringifyKeysBang: (typeof ClassMethods)["stringifyKeysBang"];
  declare static stringifyKeys: (typeof ClassMethods)["stringifyKeys"];

  stringifyKeysBang(): this {
    StringifyKeys.stringifyKeysBang(this);
    return this;
  }

  stringifyKeys(): this {
    return StringifyKeys.stringifyKeys(this);
  }
}

extend(StringifyKeys, ClassMethods);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => StringifyKeys, null, "Hashie::Extensions::StringifyKeys"],
  [() => ClassMethods, null, "Hashie::Extensions::StringifyKeys::ClassMethods"],
]);
