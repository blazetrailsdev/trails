import type {} from "@blazetrails/vitest-matchers";
import { Attributes, Dirty, Model } from "@blazetrails/activemodel";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { rbModAttrReader, rbModAttrWriter, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { MacroMethods } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-activemodel";

export function attrAccessor(klass: any, ...names: string[]): void {
  rbModAttrReader(klass.prototype, ...names);
  rbModAttrWriter(klass.prototype, ...names);
}

export function newPlainModel(block?: (klass: any) => void): any {
  const model = class Foo {};
  extend(model, MacroMethods);

  block?.(model);

  return model;
}

export function newModel(block?: (klass: any) => void, superclass: typeof Model = Model): any {
  const model = class Foo extends superclass {
    static {
      include(this, Attributes);
      include(this, Dirty);
      (this as any).attribute("state", "string");
      extend(this, MacroMethods);
    }

    static async create() {
      const instance: any = new this();
      if (rbObjRespondTo(instance, "save")) await instance.save();
      return instance;
    }
  };

  block?.(model);

  return model;
}
