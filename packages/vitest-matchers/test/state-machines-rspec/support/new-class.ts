import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export function newClass(): any {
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
