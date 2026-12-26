import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Base } from "./base.js";
import { State, type StateMembers } from "./elements/state.js";
import { Transition, type TransitionMembers } from "./elements/transition.js";

export class StateDiagram extends Base {
  static readonly TERMINAL = "*";

  declare readonly states: readonly State[];
  declare readonly transitions: readonly Transition[];

  static {
    this.collection("states", { add: "addState" });
    this.collection("transitions", { add: "addTransition" });
  }

  addState(members: StateMembers): State {
    const state = new State(members);
    if (state.id === StateDiagram.TERMINAL) {
      throw new ArgumentError(
        `${rbInspect(StateDiagram.TERMINAL)} is the terminal pseudo-state, not a state id`,
      );
    }

    return this.append("states", state);
  }

  addTransition(members: TransitionMembers): Transition {
    const transition = new Transition(members);
    for (const id of [transition.sourceStateId, transition.targetStateId]) {
      if (id !== StateDiagram.TERMINAL) this.findBang("states", id, "state");
    }
    return this.append("transitions", transition);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StateDiagram, null, "Diagrams::StateDiagram"]]);
