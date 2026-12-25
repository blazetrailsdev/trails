import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { MachineCollection } from "@blazetrails/state-machines/machine-collection";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineCollectionTransitionsWithInvalidEventsTest", () => {
  let klass: any;
  let machines: any;
  let machine: any;
  let object: any;
  let transitions: any;

  beforeEach(async () => {
    klass = newClass();
    machines = new MachineCollection();
    machines.set(
      "state",
      (machine = new Machine(klass, "state", { initial: "parked", action: "save" })),
    );
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    object = new klass();
    object.stateEvent = "invalid";
    transitions = await machines.transitions(object, "save");
  });

  it("should be empty", () => {
    expect(transitions).toHaveLength(0);
  });

  it("should not perform", async () => {
    expect(await transitions.perform()).toBeFalsy();
  });
});
