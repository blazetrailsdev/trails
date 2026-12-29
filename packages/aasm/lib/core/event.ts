import { rbFArray } from "@blazetrails/ruby-compat/array";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { include, rbObjClone, rbObjDup, type Included } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rtest } from "@blazetrails/ruby-compat/object";
import { capitalize } from "@blazetrails/ruby-compat/string/case-mapping";
import { DslHelper } from "../dsl-helper.js";
import type {
  AASMRecord,
  EventBlock,
  EventOptions,
  TransitionBlock,
  TransitionOptions,
} from "../namespaces.js";
import type { StateMachine } from "../state-machine.js";
import { Invoker } from "./invoker.js";
import { Transition } from "./transition.js";

/** @noRailsEquivalent PERMANENT */
export interface FireOptions {
  testOnly?: boolean;
  mayFire?: Transition;
}

const NO_VALUE = "_aasm_no_value";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Event extends Included<typeof DslHelper> {}

export class Event {
  readonly name: string;
  readonly stateMachine: StateMachine;
  options: EventOptions;
  readonly defaultDisplayName: string;
  private _transitions: Transition[];
  private _validTransitions: WeakMap<object, Map<string | null, Transition>>;
  private _guards: unknown[];
  private _unless: unknown[];

  constructor(
    name: string,
    stateMachine: StateMachine,
    options: EventOptions = {},
    block: EventBlock | null = null,
  ) {
    this.name = name;
    this.stateMachine = stateMachine;
    this._transitions = [];
    this._validTransitions = new WeakMap();
    this._guards = rbFArray(options.guard ?? options.guards ?? options.if ?? null);
    this._unless = rbFArray(options.unless ?? null);
    this.defaultDisplayName = capitalize(name.replaceAll("_", " "), []);

    this.options = options;
    if (block) {
      this.addOptionsFromDsl(
        this.options,
        [
          "after",
          "afterCommit",
          "afterTransaction",
          "before",
          "beforeTransaction",
          "ensure",
          "error",
          "beforeSuccess",
          "success",
        ],
        block,
      );
    }
  }

  initializeCopy(orig: Event): void {
    this._transitions = this._transitions.map((transition) => rbObjClone(transition));
    this._guards = [...this._guards];
    this._unless = [...this._unless];
    this.options = {};
    for (const [name, setting] of Object.entries(orig.options)) {
      this.options[name] =
        isPlainHash(setting) || Array.isArray(setting) ? rbObjDup(setting) : setting;
    }
  }

  async mayFire(
    obj: AASMRecord,
    toState: unknown = arguments.length > 1 ? undefined : NO_VALUE,
    ...args: unknown[]
  ): Promise<Transition | false> {
    return this._fire(obj, { testOnly: true }, toState, ...args) as Promise<Transition | false>;
  }

  async fire(
    obj: AASMRecord,
    options: FireOptions = {},
    toState: unknown = arguments.length > 2 ? undefined : NO_VALUE,
    ...args: unknown[]
  ): Promise<string | null> {
    return this._fire(obj, options, toState, ...args) as Promise<string | null>;
  }

  isTransitionsFromState(state: string | null): boolean {
    return this.transitionsFromState(state).length > 0;
  }

  transitionsFromState(state: string | null): Transition[] {
    return this._transitions.filter((t) => t.from === null || t.from === state);
  }

  isTransitionsToState(state: string | null): boolean {
    return this.transitionsToState(state).length > 0;
  }

  transitionsToState(state: string | null): Transition[] {
    return this._transitions.filter((t) => t.to === state);
  }

  /** @returnsUnknown PERMANENT */
  fireGlobalCallbacks(callbackName: string, record: object, ...args: unknown[]): unknown {
    return this.invokeCallbacks(this.stateMachine.globalCallbacks[callbackName], record, args);
  }

  /** @returnsUnknown PERMANENT */
  fireCallbacks(callbackName: string, record: object, ...args: unknown[]): unknown {
    const code = Object.hasOwn(this.options, callbackName) ? this.options[callbackName] : null;
    return this.invokeCallbacks(code, record, args);
  }

  /** @missingRailsArgs delete — PERMANENT */
  async fireTransitionCallbacks(obj: AASMRecord, ...args: unknown[]): Promise<void> {
    const fromState = obj.aasm(this.stateMachine.name).currentState;
    const transition = this._validTransitions.get(obj)?.get(fromState);
    if (transition) await transition.invokeSuccessCallbacks(obj, ...args);
    this._validTransitions.delete(obj);
  }

  equals(event: unknown): boolean {
    if (typeof event === "string") {
      return this.name === event;
    } else {
      return this.name === (event as Event | null)?.name;
    }
  }

  transitions(
    definitions: TransitionOptions | null = null,
    block: TransitionBlock | null = null,
  ): Transition[] {
    if (definitions) {
      for (const s of rbFArray(definitions.from ?? null) as string[]) {
        this._transitions.push(
          new Transition(this, this.attachEventGuards({ ...definitions, from: s }), block),
        );
      }
      if (definitions.from == null && definitions.to != null) {
        this._transitions.push(new Transition(this, this.attachEventGuards(definitions), block));
      }
    }
    return this._transitions;
  }

  get failedCallbacks(): unknown[] {
    return this.transitions().flatMap((transition) => transition.failures);
  }

  toString(): string {
    return this.name;
  }

  /** @internal */
  private attachEventGuards(definitions: TransitionOptions): TransitionOptions {
    if (this._guards.length > 0) {
      const givenGuards = rbFArray(
        hashDelete(definitions, "guard") ??
          hashDelete(definitions, "guards") ??
          hashDelete(definitions, "if"),
      );
      definitions.guards = [...this._guards, ...givenGuards] as TransitionOptions["guards"];
    }
    if (this._unless.length > 0) {
      const givenUnless = rbFArray(hashDelete(definitions, "unless"));
      definitions.unless = [...givenUnless, ...this._unless] as TransitionOptions["unless"];
    }
    return definitions;
  }

  /** @internal */
  private async _fire(
    obj: AASMRecord,
    options: FireOptions = {},
    toState: unknown = arguments.length > 2 ? undefined : NO_VALUE,
    ...args: unknown[]
  ): Promise<Transition | string | false | null> {
    let result: Transition | string | false | null = options.testOnly ? false : null;
    this.clearFailedCallbacks();
    const transitions = this._transitions.filter(
      (t) => t.from === obj.aasm(this.stateMachine.name).currentState || t.from === null,
    );
    if (transitions.length === 0) return result;

    if (toState === NO_VALUE) {
      toState = null;
    } else if (!(
      typeof toState === "string" && transitions.flatMap((t) => t.to).includes(toState)
    )) {
      args.unshift(toState);
      toState = null;
    }

    for (const transition of transitions) {
      const to = rbFArray(transition.to) as string[];
      if (toState !== null && !to.includes(toState as string)) continue;
      if (
        (Object.hasOwn(options, "mayFire") && transition === options.mayFire) ||
        (!Object.hasOwn(options, "mayFire") && rtest(await transition.isAllowed(obj, ...args)))
      ) {
        if (options.testOnly) {
          result = transition;
        } else {
          result = (toState as string | null) ?? to[0] ?? null;
          let validTransitions = this._validTransitions.get(obj);
          if (!validTransitions) {
            this._validTransitions.set(obj, (validTransitions = new Map()));
          }
          for (const state of to) validTransitions.set(state, transition);
          await transition.execute(obj, ...args);
        }

        break;
      }
    }
    return result;
  }

  /** @internal */
  private clearFailedCallbacks(): void {
    for (const transition of this.transitions()) transition.failures.length = 0;
  }

  /** @internal */
  private invokeCallbacks(code: unknown, record: object, args: readonly unknown[]): unknown {
    return new Invoker(code, record, args).withDefaultReturnValue(false).invoke();
  }
}
include(Event, DslHelper);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Event, null, "AASM::Core::Event"]]);
