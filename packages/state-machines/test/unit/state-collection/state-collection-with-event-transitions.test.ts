import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { StateCollection } from "@blazetrails/state-machines/state-collection";
import { State } from "@blazetrails/state-machines/state";

describe("StateCollectionWithEventTransitionsTest", () => {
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
    machine.event("ignite", (event: any) => event.transition({ to: "idling" }));
  });

  it("should order states after initial state", () => {
    parked.initial = true;
    expect(states.byPriority()).toEqualRuby([parked, idling]);
  });

  it("should order states before states with behaviors", () => {
    parked.context((state: any) =>
      state.defineMethod("speed", function (this: any) {
        return 0;
      }),
    );
    expect(states.byPriority()).toEqualRuby([idling, parked]);
  });

  it("should order states before other states", () => {
    expect(states.byPriority()).toEqualRuby([idling, parked]);
  });

  it("should order state before callback states", () => {
    machine.beforeTransition({ from: "parked", do: () => {} });
    expect(states.byPriority()).toEqualRuby([idling, parked]);
  });
});
