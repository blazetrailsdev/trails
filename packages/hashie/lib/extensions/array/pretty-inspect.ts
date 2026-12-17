import { included } from "@blazetrails/ruby-compat/include";
import { rbAryInspect, rbInspect, rbModToS, rbObjClass } from "@blazetrails/ruby-compat/object";

export type PrettyInspected = {
  inspect(): string;
  arrayInspect(): string;
  hashieInspect(): string;
};

export const PrettyInspect = {
  [included](base: {
    prototype: { inspect?(): string; arrayInspect?(): string; hashieInspect(): string };
  }): void {
    base.prototype.arrayInspect =
      base.prototype.inspect ??
      function (this: unknown) {
        return rbAryInspect(this as unknown[]);
      };
    base.prototype.inspect = base.prototype.hashieInspect;
  },

  hashieInspect(this: unknown): string {
    const self = this as unknown[];
    let ret = `#<${rbModToS(rbObjClass(self))} [`;
    ret += self.map((value) => rbInspect(value)).join(", ");
    ret += "]>";
    return ret;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PrettyInspect, null, "Hashie::Extensions::Array::PrettyInspect"]]);
