import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { included } from "@blazetrails/ruby-compat/include";
import {
  rbHashInspect,
  rbInspect,
  rbModToS,
  rbObjAsString,
  rbObjClass,
} from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

export type PrettyInspected = { inspect(): string; hashInspect(): string; hashieInspect(): string };

export const PrettyInspect = {
  [included](base: {
    prototype: { inspect?(): string; hashInspect?(): string; hashieInspect(): string };
  }): void {
    base.prototype.hashInspect =
      base.prototype.inspect ??
      function (this: unknown) {
        return rbHashInspect(this as Map<unknown, unknown>);
      };
    base.prototype.inspect = base.prototype.hashieInspect;
  },

  hashieInspect(this: unknown): string {
    const self = this as Hash<unknown, unknown>;
    let ret = `#<${rbModToS(rbObjClass(self))}`;
    sortBy(self.keys() as Iterable<unknown>, (key) =>
      isSymbol(key) ? symbolToS(key) : rbObjAsString(key),
    ).forEach((key) => {
      ret += ` ${isSymbol(key) ? symbolToS(key) : rbObjAsString(key)}=${rbInspect(self.get(key))}`;
    });
    ret += ">";
    return ret;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PrettyInspect, null, "Hashie::Extensions::PrettyInspect"]]);
