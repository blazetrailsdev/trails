import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Machine } from "./machine.js";
import type { StateName } from "./namespaces.js";
import { NodeCollection } from "./node-collection.js";
import type { State } from "./state.js";
import type { StateContext } from "./state-context.js";

export class StateCollection extends NodeCollection<State, (state: StateContext) => unknown> {
  constructor(machine: Machine) {
    super(machine, {
      index: ["name", "qualifiedName", "value"],
      stringKeys: ["name", "qualifiedName"],
    });
  }

  matches(object: object, name: StateName): boolean {
    if (name === undefined) {
      throw new ArgumentError("wrong number of arguments (given 1, expected 2)");
    }
    return this.fetch(name).matches(this.machine.read(object, "state"));
  }

  match(object: object): State | null {
    const value = this.machine.read(object, "state");
    const indexed = this.get(value, "value");
    if (indexed !== null && (indexed.matcher === null || indexed.matches(value))) return indexed;

    return this._nodes.find((state) => state !== indexed && state.matches(value)) ?? null;
  }

  matchBang(object: object): State {
    const state = this.match(object);
    if (state === null) {
      throw new ArgumentError(
        `${rbInspect(this.machine.read(object, "state") ?? null)} is not a known ${this.machine.name} value`,
      );
    }
    return state;
  }

  byPriority(): State[] {
    const order = this._nodes.filter((state) => state.initial).map((state) => state.name);

    this.machine.events.each((event) => {
      order.push(...event.knownStates);
    });

    order.push(
      ...this._nodes
        .filter((state) => Object.keys(state.contextMethods).length > 0)
        .map((state) => state.name),
    );

    const known = Object.values(this.machine.callbacks)
      .flat()
      .flatMap((callback) => callback.knownStates);
    order.push(...(this.keys("name") as StateName[]).filter((name) => !known.includes(name)));

    order.push(...(this.keys("name") as StateName[]));

    return [...new Set(order)].map((name) => this.get(name)!);
  }

  /** @internal */
  protected override value(node: State, attribute: string): unknown {
    return attribute === "value" ? node.value(false) : super.value(node, attribute);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StateCollection, null, "StateMachines::StateCollection"]]);
