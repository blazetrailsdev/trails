import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import {
  Builder,
  StateDiagram,
  type StateMetadata,
  type TransitionMetadata,
} from "@blazetrails/state-machines-diagram";
import { describe, expectTypeOf, it } from "vitest";

class Door {
  static {
    extend(this, MacroMethods).stateMachine({ initial: "closed" }, (machine) => {
      machine.event("open", (event) => event.transition({ closed: "open" }, { if: "isUnlocked" }));
      machine.afterTransition({ on: "open" }, "beep");
    });
  }
}

describe("StateMachines::Diagram::Builder", () => {
  it("builds the diagram of a machine", async () => {
    const builder = new Builder(extend(Door, MacroMethods).stateMachine(), { humanNames: true });
    expectTypeOf(builder.build()).toEqualTypeOf<Promise<StateDiagram>>();
    const diagram = await builder.build();
    expectTypeOf(diagram.states[0].id).toEqualTypeOf<string>();
    expectTypeOf(diagram.transitions[0].guard).toEqualTypeOf<string | null>();
    expectTypeOf(diagram.transitions[0].action).toEqualTypeOf<string | null>();
    expectTypeOf(builder.stateMetadata).toEqualTypeOf<Map<string, StateMetadata> | null>();
    expectTypeOf(builder.transitionMetadata).toEqualTypeOf<TransitionMetadata[] | null>();
    // @ts-expect-error a diagram is drawn from a machine, not from the class that has it
    void new Builder(Door);
  });

  it("reads a diagram back from its JSON", () => {
    expectTypeOf<StateDiagram["toJSON"]>().returns.toEqualTypeOf<string>();
    expectTypeOf(StateDiagram.fromJson("{}")).toEqualTypeOf<StateDiagram>();
  });
});
