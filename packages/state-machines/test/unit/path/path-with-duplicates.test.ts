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

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("park", "ignite");
    object = new klass();
    object.state = "parked";
    path = new Path(object, machine);
    path.push(
      new Transition(object, machine, "ignite", "parked", "idling"),
      new Transition(object, machine, "park", "idling", "parked"),
      new Transition(object, machine, "ignite", "parked", "idling"),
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
