import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { constDefined, rbObjDup } from "@blazetrails/ruby-compat/include";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { TopLevel } from "@blazetrails/ruby-compat/classpath";
import { capitalize } from "@blazetrails/ruby-compat/string/case-mapping";
import { rbStrCmp } from "@blazetrails/ruby-compat/string/support";
import { _inOrder } from "../in-order.js";
import { Localizer } from "../localizer.js";
import type { AASMClass, StateOptions } from "../namespaces.js";
import type { StateMachine } from "../state-machine.js";
import { Invoker } from "./invoker.js";

export class State {
  readonly name: string;
  readonly stateMachine: StateMachine;
  options!: StateOptions;
  defaultDisplayName: string;
  private _klass: AASMClass;
  private _displayName?: string;

  constructor(
    name: string,
    klass: AASMClass,
    stateMachine: StateMachine,
    options: StateOptions = {},
  ) {
    this.name = name;
    this._klass = klass;
    this.stateMachine = stateMachine;
    this.defaultDisplayName = capitalize(name.replaceAll("_", " "), []);
    this.update(options);
  }

  initializeCopy(orig: State): void {
    this.options = {};
    for (const [name, setting] of Object.entries(orig.options)) {
      this.options[name] =
        isPlainHash(setting) || Array.isArray(setting) ? rbObjDup(setting) : setting;
    }
  }

  equals(state: unknown): boolean {
    if (typeof state === "string") {
      return this.name === state;
    } else {
      return this.name === (state as State | null)?.name;
    }
  }

  compare(state: string | State): number {
    if (typeof state === "string") {
      return rbStrCmp(this.name, state);
    } else {
      return rbStrCmp(this.name, state.name);
    }
  }

  toString(): string {
    return this.name;
  }

  /** @returnsUnknown PERMANENT */
  fireCallbacks(action: unknown, record: object, ...args: unknown[]): unknown {
    action = Object.hasOwn(this.options, action as string) ? this.options[action as string] : null;
    return kernelCatch(":halt_aasm_chain", () =>
      Array.isArray(action)
        ? _inOrder(action, (a) => {
            const result = this._fireCallbacks(a, record, args);
            return result instanceof Promise ? result.then(() => null) : null;
          })
        : this._fireCallbacks(action, record, args),
    );
  }

  get displayName(): string {
    return (this._displayName = constDefined(TopLevel, "I18n")
      ? this.localizedName
      : this.defaultDisplayName);
  }

  get localizedName(): string {
    return new Localizer().humanStateName(this._klass, this);
  }

  get humanName(): string {
    return this.localizedName;
  }

  forSelect(): [string, string] {
    return [this.displayName, this.name];
  }

  /** @internal */
  private update(options: StateOptions = {}): this {
    if ("display" in options) {
      this.defaultDisplayName = hashDelete(options, "display") as string;
    }
    this.options = options;
    return this;
  }

  /** @internal */
  private _fireCallbacks(action: unknown, record: object, args: readonly unknown[]): unknown {
    return new Invoker(action, record, args).invoke();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => State, null, "AASM::Core::State"]]);
