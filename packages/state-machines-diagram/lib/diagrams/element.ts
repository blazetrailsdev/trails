import { extend, included, rbCallSuper, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { rbModName, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Check } from "./check.js";

export const ClassMethods = {
  fromH<T>(this: new (members: never) => T, hash: unknown): T {
    return new this(Check.symbolize(Check.record(hash, rbModName(this)!)) as never);
  },
};

export const Element = {
  [included](base: object): void {
    extend(base, ClassMethods);
  },

  key(): string | null {
    return null;
  },

  isKeyed(this: object): boolean {
    return rbObjMethod(this, "key").owner() !== Element;
  },

  toH(this: object): Record<string, unknown> {
    const members = rbCallSuper(this, Element.toH) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(members)
        .filter(([, value]) => value != null)
        .map(([name, value]) => [name, Element.dump(value)]),
    );
  },

  _dump(this: object, _level?: number): never {
    throw new TypeError(`${rbObjClassname(this)} cannot be marshalled; use to_h and from_h`);
  },

  /** @internal */
  dump(value: unknown): unknown {
    if (rbObjIsKindOf(value, Element)) return (value as { toH(): unknown }).toH();
    else if (Array.isArray(value)) return value.map((it) => Element.dump(it));
    else return value;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Element, null, "Diagrams::Element"],
  [() => ClassMethods, null, "Diagrams::Element::ClassMethods"],
]);
