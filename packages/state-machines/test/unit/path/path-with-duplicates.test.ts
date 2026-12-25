import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Path } from "@blazetrails/state-machines/path";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathWithDuplicatesTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let path: any;
  let igniteTransition: any;
  let parkTransition: any;
  let igniteAgainTransition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("park", "ignite");
    object = new klass();
    object.state = "parked";
    path = new Path(object, machine);
    path.push(
      (igniteTransition = new Transition(object, machine, "ignite", "parked", "idling")),
      (parkTransition = new Transition(object, machine, "park", "idling", "parked")),
      (igniteAgainTransition = new Transition(object, machine, "ignite", "parked", "idling")),
    );
  });

  it("should not include duplicates in from states", () => {
    expect(path.fromStates).toEqual(["parked", "idling"]);
  });

  it("should not include duplicates in to states", () => {
    expect(path.toStates).toEqual(["idling", "parked"]);
  });

  it("should not include duplicates in events", () => {
    expect(path.events).toEqual(["ignite", "park"]);
  });
});
