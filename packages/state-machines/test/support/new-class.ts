import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export type AnyClass = new (...args: never[]) => object;

export function newClass(superclass: AnyClass | null = null): AnyClass {
  if (superclass !== null) return class extends superclass {};

  return class {
    declare initializeStateMachines?: () => void;

    static {
      extend(this, MacroMethods);
    }

    constructor() {
      this.initializeStateMachines?.();
    }
  };
}
