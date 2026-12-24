import "../constants.configurable.generated.js";
import { Concern } from "@blazetrails/activesupport";
import { extend, inherited } from "@blazetrails/ruby-compat/include";
import {
  basicObjRespondTo,
  rbClassSuperclass,
  rbFSend,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { Trailtie } from "../trailtie.js";
import type { Configuration } from "./configuration.js";
import { ownState } from "./per-class-state.js";

export const ClassMethods = {
  get config(): Configuration {
    return (this as unknown as typeof Trailtie).instance().config;
  },

  [inherited](this: typeof Trailtie, _base: typeof Trailtie): void {
    throw new RuntimeError(`You cannot inherit from a ${rbClassSuperclass(this)!.name} child`);
  },

  instance(this: typeof Trailtie): Trailtie {
    return ownState(this, "_instance", () => new (this as unknown as new () => Trailtie)());
  },

  isRespondTo(this: typeof Trailtie, ...args: [name: string, includeAll?: boolean]): boolean {
    return basicObjRespondTo(this, args[0]) || rbObjRespondTo(this.instance(), args[0]);
  },

  configure<T>(this: typeof Trailtie, block: (this: typeof Trailtie) => T): T {
    return block.call(this);
  },

  methodMissing(this: typeof Trailtie, name: string, ...args: unknown[]): unknown {
    return rbFSend(this.instance(), name, ...args);
  },
};

export const Configurable = { ClassMethods };
extend(Configurable, Concern);
