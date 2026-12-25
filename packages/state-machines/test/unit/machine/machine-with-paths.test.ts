import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("MachineWithPathsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    machine.event("shift_up", (event: any) => event.transition({ first_gear: "second_gear" }));
    object = new klass();
    object.state = "parked";
  });

  it("should have paths", async () => {
    expect(await machine.pathsFor(object)).toEqualRuby([
      [new Transition(object, machine, "ignite", "parked", "idling")],
    ]);
  });

  it("should allow requirement configuration", async () => {
    expect(await machine.pathsFor(object, { from: "first_gear" })).toEqualRuby([
      [new Transition(object, machine, "shift_up", "first_gear", "second_gear")],
    ]);
  });
});
