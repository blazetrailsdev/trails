import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { PathCollection } from "@blazetrails/state-machines/path-collection";

describe("PathCollectionWithDuplicateNodesTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let paths: any;

  beforeEach(async () => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("shift_up", (event: any) =>
      event.transition({ parked: "idling", idling: "first_gear" }),
    );
    machine.event("park", (event: any) => event.transition({ first_gear: "idling" }));
    object = new klass();
    object.state = "parked";
    paths = await PathCollection.new(object, machine);
  });

  it("should not include duplicates in from states", () => {
    expect(paths.fromStates).toEqual(["parked", "idling", "first_gear"]);
  });

  it("should not include duplicates in to states", () => {
    expect(paths.toStates).toEqual(["idling", "first_gear"]);
  });

  it("should not include duplicates in events", () => {
    expect(paths.events).toEqual(["shift_up", "park"]);
  });
});
