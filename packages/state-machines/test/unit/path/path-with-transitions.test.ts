import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Path } from "@blazetrails/state-machines/path";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathWithTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let path: any;
  let igniteTransition: any;
  let shiftUpTransition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling", "first_gear");
    machine.event("ignite", "shift_up");
    object = new klass();
    object.state = "parked";
    path = new Path(object, machine);
    path.push(
      (igniteTransition = new Transition(object, machine, "ignite", "parked", "idling")),
      (shiftUpTransition = new Transition(object, machine, "shift_up", "idling", "first_gear")),
    );
  });

  it("should enumerate transitions", () => {
    expect(path).toEqualRuby([igniteTransition, shiftUpTransition]);
  });

  it("should have a from name", () => {
    expect(path.fromName).toEqual("parked");
  });

  it("should have from states", () => {
    expect(path.fromStates).toEqual(["parked", "idling"]);
  });

  it("should have a to name", () => {
    expect(path.toName).toEqual("first_gear");
  });

  it("should have to states", () => {
    expect(path.toStates).toEqual(["idling", "first_gear"]);
  });

  it("should have events", () => {
    expect(path.events).toEqual(["ignite", "shift_up"]);
  });

  it("should not be able to walk anywhere", async () => {
    let walked: any = false;
    await path.walk(() => {
      walked = true;
    });
    expect(walked).toBeFalsy();
  });

  it("should be complete", async () => {
    expect(await path.isComplete()).toBeTruthy();
  });
});
