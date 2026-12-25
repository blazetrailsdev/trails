import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { PathCollection } from "@blazetrails/state-machines/path-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathCollectionWithPathsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let paths: any;

  beforeEach(async () => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling", "first_gear");
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    machine.event("shift_up", (event: any) => event.transition({ idling: "first_gear" }));
    object = new klass();
    object.state = "parked";
    paths = await PathCollection.new(object, machine);
  });

  it("should enumerate paths", () => {
    expect(paths).toEqualRuby([
      [
        new Transition(object, machine, "ignite", "parked", "idling"),
        new Transition(object, machine, "shift_up", "idling", "first_gear"),
      ],
    ]);
  });

  it("should have a from name", () => {
    expect(paths.fromName).toEqual("parked");
  });

  it("should not have a to name", () => {
    expect(paths.toName).toBeNull();
  });

  it("should have from states", () => {
    expect(paths.fromStates).toEqual(["parked", "idling"]);
  });

  it("should have to states", () => {
    expect(paths.toStates).toEqual(["idling", "first_gear"]);
  });

  it("should have no events", () => {
    expect(paths.events).toEqual(["ignite", "shift_up"]);
  });
});
