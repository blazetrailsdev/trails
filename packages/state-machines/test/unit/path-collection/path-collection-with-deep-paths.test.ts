import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { PathCollection } from "@blazetrails/state-machines/path-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathCollectionWithDeepPathsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let paths: any;

  beforeEach(async () => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    machine.event("shift_up", (event: any) =>
      event.transition({ parked: "idling", idling: "first_gear" }),
    );
    machine.event("shift_down", (event: any) => event.transition({ first_gear: "idling" }));
    object = new klass();
    object.state = "parked";
    paths = await PathCollection.new(object, machine, { to: "idling", deep: true });
  });

  it("should allow target to be reached more than once per path", () => {
    expect(paths).toEqualRuby([
      [new Transition(object, machine, "ignite", "parked", "idling")],
      [
        new Transition(object, machine, "ignite", "parked", "idling"),
        new Transition(object, machine, "shift_up", "idling", "first_gear"),
        new Transition(object, machine, "shift_down", "first_gear", "idling"),
      ],
      [new Transition(object, machine, "shift_up", "parked", "idling")],
      [
        new Transition(object, machine, "shift_up", "parked", "idling"),
        new Transition(object, machine, "shift_up", "idling", "first_gear"),
        new Transition(object, machine, "shift_down", "first_gear", "idling"),
      ],
    ]);
  });
});
