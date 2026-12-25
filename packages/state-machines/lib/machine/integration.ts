import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import type { Machine } from "../machine.js";
import type { Messages } from "./class-methods.js";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbModName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { State } from "../state.js";
import { symInspect } from "../sym-inspect.js";

/** @noRailsEquivalent PERMANENT */
export type MessageValues = readonly (readonly [string, unknown])[];

export const Integration = {
  invalidate(
    _object: object,
    _attribute: string,
    _message: string,
    _values: MessageValues = [],
  ): void {},

  errorsFor(_object: object): string {
    return "";
  },

  reset(_object: object): void {},

  generateMessage(this: Machine, name: string, values: MessageValues = []): string {
    const defaultMessages = (this as unknown as typeof Integration).defaultMessages();
    return format(
      this._messages[name] ??
        this._messages.invalidTransition ??
        defaultMessages[name] ??
        defaultMessages.invalidTransition,
      { state: values[0] ?? null },
    );
  },

  withinTransaction(this: Machine, object: object, block: () => unknown): unknown {
    if (this.useTransactions && rbObjRespondTo(this, "transaction")) {
      return this.transaction(object, block);
    } else {
      return block();
    }
  },

  /** @internal */
  afterInitialize(): void {},

  /** @internal */
  transaction(_object: object, block: () => unknown): unknown {
    return block();
  },

  /** @internal */
  ownerClassAttributeDefault(): unknown {
    return null;
  },

  /** @internal */
  ownerClassAttributeDefaultMatches(this: Machine, state: State): boolean {
    return state.matches(this.ownerClassAttributeDefault());
  },

  /** @internal */
  checkConflictingAttributeDefault(this: Machine): void {
    const initialState = this.states.toA().find((state) => state.initial) ?? null;
    const hasOwnerDefault = this.ownerClassAttributeDefault() != null;
    const hasConflictingDefault =
      this.isDynamicInitialState() || !this.ownerClassAttributeDefaultMatches(initialState!);
    if (!(hasOwnerDefault && hasConflictingDefault)) return;

    warn(
      `Both ${rbModName(this.ownerClass) ?? ""} and its ${symInspect(this.name)} machine have defined ` +
        `a different default for "${this.attribute()}". Use only one or the other for ` +
        "defining defaults to avoid unexpected behaviors.",
    );
  },

  /** @internal */
  scheduleConflictingAttributeDefaultCheck(this: Machine): void {
    this.checkConflictingAttributeDefault();
  },

  /** @internal */
  isIgnoreMethodConflict(this: Machine, _method: string): boolean {
    return false;
  },

  /** @internal */
  defaultMessages(): Messages {
    return { invalidTransition: '%<state>s cannot transition via "%<event>s"' };
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Integration, null, "StateMachines::Machine::Integration"]]);
