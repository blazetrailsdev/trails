import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { StateCollection } from "@blazetrails/state-machines/state-collection";
import { State } from "@blazetrails/state-machines/state";
import { assertSmInitialState, assertSmStatesList } from "@blazetrails/state-machines/test-helper";

describe("StateCollectionWithInitialStateTest", () => {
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
    parked.initial = true;
  });

  it("should order state before transition states", () => {
    machine.event("ignite", (event: any) => event.transition({ to: "idling" }));
    expect(states.byPriority()).toEqualRuby([parked, idling]);
  });

  it("should order state before states with behaviors", () => {
    idling.context((state: any) =>
      state.defineMethod("speed", function (this: any) {
        return 0;
      }),
    );
    expect(states.byPriority()).toEqualRuby([parked, idling]);
  });

  it("should order state before other states", () => {
    expect(states.byPriority()).toEqualRuby([parked, idling]);
  });

  it("should order state before callback states", () => {
    machine.beforeTransition({ from: "idling", do: () => {} });
    expect(states.byPriority()).toEqualRuby([parked, idling]);
  });

  it("should have correct states", () => {
    assertSmStatesList(machine, ["parked", "idling"]);
  });

  it("should have correct initial state", () => {
    assertSmInitialState(machine, "parked");
  });
});
