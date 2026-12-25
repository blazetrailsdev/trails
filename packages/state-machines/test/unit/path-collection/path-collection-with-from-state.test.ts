import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { PathCollection } from "@blazetrails/state-machines/path-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathCollectionWithFromStateTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let paths: any;

  beforeEach(async () => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling", "first_gear");
    machine.event("park", (event: any) => event.transition({ idling: "parked" }));
    object = new klass();
    object.state = "parked";
    paths = await PathCollection.new(object, machine, { from: "idling" });
  });

  it("should generate paths from custom from state", () => {
    expect(paths).toEqualRuby([[new Transition(object, machine, "park", "idling", "parked")]]);
  });

  it("should have a from name", () => {
    expect(paths.fromName).toEqual("idling");
  });
});
