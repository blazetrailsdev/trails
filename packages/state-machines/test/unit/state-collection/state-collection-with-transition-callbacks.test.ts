import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { StateCollection } from "@blazetrails/state-machines/state-collection";
import { State } from "@blazetrails/state-machines/state";

describe("StateCollectionWithTransitionCallbacksTest", () => {
  let machine: any;
  let states: any;
  let parked: any;
  let idling: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    states = new StateCollection(machine);
    states.append((parked = new State(machine, "parked")));
    states.append((idling = new State(machine, "idling")));
    machine.states.concat(states);
    machine.beforeTransition({ to: "idling", do: () => {} });
  });

  it("should order states after initial state", () => {
    parked.initial = true;
    expect(states.byPriority()).toEqualRuby([parked, idling]);
  });

  it("should order states after transition states", () => {
    machine.event("ignite", (event: any) => event.transition({ from: "parked" }));
    expect(states.byPriority()).toEqualRuby([parked, idling]);
  });

  it("should order states after states with behaviors", () => {
    parked.context((state: any) =>
      state.defineMethod("speed", function (this: any) {
        return 0;
      }),
    );
    expect(states.byPriority()).toEqualRuby([parked, idling]);
  });

  it("should order states after other states", () => {
    expect(states.byPriority()).toEqualRuby([parked, idling]);
  });
});
