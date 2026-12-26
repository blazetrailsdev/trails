import { IntegerType, ValueType } from "@blazetrails/activemodel";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbIntegerTypeP, toI } from "@blazetrails/ruby-compat/numeric";
import { StateMachines } from "@blazetrails/state-machines/namespaces";
import type { State } from "@blazetrails/state-machines/state";
import type { StateCollection } from "@blazetrails/state-machines/state-collection";

export class Integer extends ValueType {
  readonly rawType: ValueType;
  private _states: StateCollection;

  constructor(states: StateCollection, { rawType = null }: { rawType?: ValueType | null } = {}) {
    super();
    this._states = states;
    this.rawType = rawType ?? new IntegerType();
  }

  override deserialize(value: unknown): unknown {
    const states = this.namedStates();
    if (this.isPassthrough(states)) return this.rawType.deserialize(value);
    if (value == null) return null;

    const intVal = toI(value);
    const state = states.find((s) => this.stateInteger(s, states) === intVal);
    return state ? state.name : value;
  }

  override cast(value: unknown): unknown {
    const states = this.namedStates();
    if (this.isPassthrough(states)) return this.rawType.cast(value);
    if (value == null) return null;

    let state = states.find((s) => s.name === String(value));
    if (typeof value !== "boolean") {
      state ??= states.find((s) => this.stateInteger(s, states) === toI(value));
    }
    return state ? state.name : String(value);
  }

  override serialize(value: unknown): unknown {
    const states = this.namedStates();
    if (this.isPassthrough(states)) return this.rawType.serialize(value);
    if (value == null) return null;

    const state = states.find((s) => s.name === String(value));
    return state ? this.stateInteger(state, states) : value;
  }

  override type(): string {
    return "integer";
  }

  /** @internal */
  private namedStates(): State[] {
    return this._states.toA().filter((s) => s.name !== null);
  }

  /** @internal */
  private isPassthrough(states: readonly State[]): boolean {
    return states.length > 0 && states.every((s) => rbIntegerTypeP(s.value(false)));
  }

  /** @internal */
  private stateInteger(state: State, states: readonly State[]): number | bigint {
    const value = state.value(false);
    return rbIntegerTypeP(value) ? value : states.indexOf(state);
  }
}

constSet(StateMachines, "Type", { name: "StateMachines::Type" });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Integer, null, "StateMachines::Type::Integer"]]);
