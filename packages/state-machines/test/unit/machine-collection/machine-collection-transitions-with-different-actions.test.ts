import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { MachineCollection } from "@blazetrails/state-machines/machine-collection";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineCollectionTransitionsWithDifferentActionsTest", () => {
  let klass: any;
  let machines: any;
  let state: any;
  let status: any;
  let object: any;
  let transitions: any;

  beforeEach(async () => {
    klass = newClass();
    machines = new MachineCollection();
    machines.set(
      "state",
      (state = new Machine(klass, "state", { initial: "parked", action: "save" })),
    );
    state.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    machines.set(
      "status",
      (status = new Machine(klass, "status", { initial: "first_gear", action: "persist" })),
    );
    status.event("shift_up", (event: any) => event.transition({ first_gear: "second_gear" }));
    object = new klass();
    object.stateEvent = "ignite";
    object.statusEvent = "shift_up";
    transitions = await machines.transitions(object, "save");
  });

  it("should only select matching actions", () => {
    expect(transitions.length).toEqual(1);
  });
});
