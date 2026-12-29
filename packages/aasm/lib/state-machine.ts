import { rbObjClone, rbObjDup } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Configuration } from "./configuration.js";
import { Event } from "./core/event.js";
import { State } from "./core/state.js";
import type {
  AASMClass,
  CallbackFunction,
  EventBlock,
  EventOptions,
  InitialState,
  StateOptions,
} from "./namespaces.js";

export class StateMachine {
  states: State[];
  events: Record<string, Event>;
  initialState: InitialState | null;
  config: Configuration;
  name: string;
  globalCallbacks: Record<string, unknown[]>;

  constructor(name: string) {
    this.initialState = null;
    this.states = [];
    this.events = Object.create(null) as Record<string, Event>;
    this.globalCallbacks = {};
    this.config = new Configuration();
    this.name = name;
  }

  initializeCopy(orig: StateMachine): void {
    this.states = orig.states.map((state) => rbObjClone(state));
    this.events = Object.create(null) as Record<string, Event>;
    for (const [name, event] of Object.entries(orig.events)) this.events[name] = rbObjClone(event);
    this.globalCallbacks = rbObjDup(this.globalCallbacks);
  }

  addState(stateName: string, klass: AASMClass, options: StateOptions): State[] {
    this.setInitialState(stateName, options);

    if (this.states.some((state) => state.equals(stateName))) {
      this.states = this.states.filter((state) => !state.equals(stateName));
    }

    this.states.push(new State(stateName, klass, this, options));
    return this.states;
  }

  addEvent(name: string, options: EventOptions, block: EventBlock | null = null): Event {
    return (this.events[name] = new Event(name, this, options, block));
  }

  addGlobalCallbacks(
    name: string,
    callbacks: readonly unknown[],
    block: CallbackFunction | null = null,
  ): unknown[] | null {
    this.globalCallbacks[name] = [...(this.globalCallbacks[name] ?? [])];
    for (const callback of callbacks) {
      if (!this.globalCallbacks[name].includes(callback)) this.globalCallbacks[name].push(callback);
    }
    if (block) this.globalCallbacks[name].push(block);
    return this.globalCallbacks[name];
  }

  /** @internal */
  private setInitialState(name: string, options: StateOptions): void {
    if (rtest(options.initial) || !this.initialState) this.initialState = name;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StateMachine, null, "AASM::StateMachine"]]);
