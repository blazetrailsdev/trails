import { include } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Adapter, type AdapterClassMethods } from "../adapter.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Wrapper extends Adapter {}

export class Wrapper {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];
  declare static from: AdapterClassMethods["from"];

  static readonly METHODS = Object.freeze([
    "import",
    "export",
    "features",
    "add",
    "remove",
    "clear",
    "get",
    "getMulti",
    "getAll",
    "enable",
    "disable",
    "syncVersion",
    "setSyncVersion",
  ] as const);

  readonly adapter: Adapter;

  constructor(adapter: Adapter) {
    this.adapter = adapter;
  }

  static {
    include(this, Adapter);

    for (const method of this.METHODS) {
      rbModDefineMethod(this, method, async function (this: Wrapper, ...args: unknown[]) {
        return await this.wrap(method, ...args, () =>
          (this.adapter[method] as (...args: unknown[]) => Promise<unknown>)(...args),
        );
      });
    }
  }

  isReadOnly(): boolean {
    return this.adapter.isReadOnly();
  }

  async wrap(
    _method: string,
    ...args: [...unknown[], block: () => Promise<unknown>]
  ): Promise<unknown> {
    return await (args.at(-1) as () => Promise<unknown>)();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Wrapper, null, "Flipper::Adapters::Wrapper"]]);
