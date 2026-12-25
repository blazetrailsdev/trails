import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import type { HelperMethod } from "../helper-module.js";
import type { Machine } from "../machine.js";
import type { MachineClass } from "../namespaces.js";

export const ActionHooks = {
  /** @internal */
  isDefineActionHelpers(this: Machine): boolean {
    return (
      this.action !== null &&
      ![...this.ownerClass.stateMachines.values()].some(
        (machine) => machine.action === this.action && machine !== this,
      )
    );
  },

  /** @internal */
  defineActionHelpers(this: Machine): void {
    if (!this.actionHook()) return;

    this._actionHookDefined = true;
    this.defineActionHook();
  },

  /** @internal */
  defineActionHook(this: Machine): void {
    const actionHook = this.actionHook()!;
    const action = this.action!;

    const hook: HelperMethod = async function (this: object, ...args) {
      const transitions = await (this.constructor as MachineClass).stateMachines.transitions(
        this,
        action,
      );
      return transitions.perform(() => rbCallSuper(this, hook, ...args));
    };
    this._helperModules.instance.defineMethod(actionHook, hook);
  },

  /** @internal */
  actionHook(this: Machine): string | null {
    return this.action !== null && this.ownerClassAncestorHasMethod("instance", this.action)
      ? this.action
      : null;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ActionHooks, null, "StateMachines::Machine::ActionHooks"]]);
