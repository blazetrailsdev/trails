import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { camelized, rbFSend, rbObjIsProc, rtest } from "@blazetrails/ruby-compat/object";
import type { Base } from "./base.js";
import type { Event } from "./core/event.js";
import type { State } from "./core/state.js";
import type { Transition } from "./core/transition.js";
import { UndefinedEvent, UndefinedState } from "./errors.js";
import type { AASMClass, AASMRecord } from "./namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface EventsOptions {
  state?: string;
  reject?: string | readonly string[];
}

/** @noRailsEquivalent PERMANENT */
export interface PermittedOptions extends EventsOptions {
  permitted: boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface PermittedTransition {
  event: string;
  state: string;
}

export class InstanceBase {
  fromState: string | null = null;
  toState: string | readonly string[] | null = null;
  currentEvent: string | null = null;
  private _instance: AASMRecord;
  private _name: string;

  constructor(instance: AASMRecord, name = "default") {
    this._instance = instance;
    this._name = name;
  }

  get currentState(): string | null {
    return this._instance.aasmReadState(this._name);
  }

  set currentState(state: string) {
    this._instance.aasmWriteStateWithoutPersistence(state, this._name);
  }

  enterInitialState(): string {
    const stateName = this.determineStateName(this._machine().initialState());
    const stateObject = this.stateObjectForName(stateName);

    this._fireInitialCallbacks(stateObject, "beforeEnter");
    this.currentState = stateName;
    this._fireInitialCallbacks(stateObject, "afterEnter");

    return stateName;
  }

  get humanState(): string {
    return this.stateObjectForName(this.currentState).displayName;
  }

  states(): State[];
  states(options: PermittedOptions, ...args: unknown[]): Promise<State[] | null>;
  states(options?: { permitted?: undefined }, ...args: unknown[]): State[];
  states(
    options: { permitted?: boolean } = {},
    ...args: unknown[]
  ): State[] | Promise<State[] | null> {
    if (Object.hasOwn(options, "permitted")) {
      return this._permittedStates(options.permitted!, args);
    } else {
      return this._machine().states;
    }
  }

  events(options?: EventsOptions & { permitted?: undefined }, ...args: unknown[]): Event[];
  events(options: PermittedOptions, ...args: unknown[]): Promise<Event[]>;
  events(
    options: EventsOptions & { permitted?: boolean } = {},
    ...args: unknown[]
  ): Event[] | Promise<Event[]> {
    const state = options.state ?? this.currentState;
    let events = this._machine().events.filter((e) => e.isTransitionsFromState(state));

    const reject = rbFArray(options.reject ?? null);
    events = events.filter((e) => !reject.includes(e.name));

    if (Object.hasOwn(options, "permitted")) {
      return this._permittedEvents(events, options.permitted!, args);
    }

    return events;
  }

  async permittedTransitions(): Promise<PermittedTransition[]> {
    const permitted: PermittedTransition[] = [];
    for (const event of await this.events({ permitted: true })) {
      const availableTransitions = event.transitionsFromState(this.currentState);
      const allowedTransitions: Transition[] = [];
      for (const t of availableTransitions) {
        if (await t.isAllowed(this._instance)) allowedTransitions.push(t);
      }

      permitted.push(
        ...allowedTransitions.map((transition) => ({
          event: event.name,
          state: transition.to as string,
        })),
      );
    }
    return permitted;
  }

  stateObjectForName(name: string | null): State {
    const obj = this._machine().states.find((s) => s.name === name);
    if (obj === undefined) throw new UndefinedState(`State :${name ?? ""} doesn't exist`);
    return obj;
  }

  determineStateName(state: unknown): string {
    if (typeof state === "string") {
      return state;
    } else if (rbObjIsProc(state)) {
      return (state as (instance: object) => string)(this._instance);
    } else {
      throw new NotImplementedError(
        "Unrecognized state-type given. Expected Symbol, String, or Proc.",
      );
    }
  }

  async mayFireEvent(name: string, ...args: unknown[]): Promise<boolean> {
    const event = this._machine().stateMachine.events[name];
    if (event !== undefined) {
      return rtest(await event.mayFire(this._instance, ...args));
    } else {
      return false;
    }
  }

  async fire(
    eventName: string,
    ...args: unknown[] | [...unknown[], () => unknown]
  ): Promise<boolean> {
    this.isEventExists(eventName);
    return rbFSend(
      this._instance,
      camelized(this.eventMethodName(eventName)),
      ...args,
    ) as Promise<boolean>;
  }

  async fireBang(
    eventName: string,
    ...args: unknown[] | [...unknown[], () => unknown]
  ): Promise<boolean> {
    this.isEventExists(eventName, true);
    const bangEventName = `${camelized(this.eventMethodName(eventName))}Bang`;
    return rbFSend(this._instance, bangEventName, ...args) as Promise<boolean>;
  }

  async setCurrentStateWithPersistence(state: string): Promise<boolean> {
    const saveSuccess = rtest(await this._instance.aasmWriteState(state, this._name));
    if (saveSuccess) this.currentState = state;
    return saveSuccess;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _machine(): Base {
    return (this._instance.constructor as unknown as AASMClass).aasm(this._name);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _fireInitialCallbacks(stateObject: State, action: string): void {
    const result = stateObject.fireCallbacks(action, this._instance);
    if (result instanceof Promise) {
      throw new ArgumentError(
        `The ${action} callback of the initial state '${stateObject.name}' returned a promise. ` +
          "An initial state is entered synchronously, so its callbacks cannot be async.",
      );
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private async _permittedStates(
    permitted: boolean,
    args: readonly unknown[],
  ): Promise<State[] | null> {
    const selectedEvents = await this.events({ permitted }, ...args);
    const eventTransitions = selectedEvents.map((e) => e.transitionsFromState(this.currentState));

    const toStateNames: unknown[] = [];
    for (const transitions of eventTransitions) {
      if (transitions.length === 0) return null;

      for (const t of transitions) {
        if ((await t.isAllowed(this._instance, ...args)) === permitted) {
          toStateNames.push(...rbFArray(t.to));
          break;
        }
      }
    }

    return this._machine().states.filter((s) => toStateNames.includes(s.name));
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private async _permittedEvents(
    events: readonly Event[],
    permitted: boolean,
    args: readonly unknown[],
  ): Promise<Event[]> {
    const selected: Event[] = [];
    for (const e of events) {
      const may = camelized(`may_${this.eventMethodName(e.name)}`);
      if (rtest(await rbFSend(this._instance, may, ...args)) === permitted) selected.push(e);
    }
    return selected;
  }

  /** @internal */
  private eventMethodName(eventName: string): string {
    const { config } = this._machine().stateMachine;
    if (rtest(config.namespace)) {
      const ns = config.namespace === true ? this._name : config.namespace;
      return `${eventName}_${ns}`;
    } else {
      return eventName;
    }
  }

  /** @internal */
  private isEventExists(eventName: string, bang = false): true {
    const event = this._machine().stateMachine.events[eventName];
    if (event !== undefined) return true;

    const eventError = bang ? `${eventName}!` : eventName;
    throw new UndefinedEvent(`Event :${eventError} doesn't exist`);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => InstanceBase, null, "AASM::InstanceBase"]]);
