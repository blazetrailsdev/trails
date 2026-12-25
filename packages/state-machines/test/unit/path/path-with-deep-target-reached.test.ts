import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Path } from "@blazetrails/state-machines/path";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathWithDeepTargetReachedTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let path: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    machine.event("shift_up", (event: any) => event.transition({ parked: "first_gear" }));
    machine.event("park", (event: any) =>
      event.transition({ from: ["idling", "first_gear"], to: "parked" }),
    );
    object = new klass();
    object.state = "parked";
    path = new Path(object, machine, { target: "parked" });
    path.push(
      new Transition(object, machine, "ignite", "parked", "idling"),
      new Transition(object, machine, "park", "idling", "parked"),
      new Transition(object, machine, "shift_up", "parked", "first_gear"),
      new Transition(object, machine, "park", "first_gear", "parked"),
    );
  });

  it("should be complete", async () => {
    expect(await path.isComplete()).toBeTruthy();
  });

  it("should not be able to walk", async () => {
    let walked: any = false;
    await path.walk(() => {
      walked = true;
    });
    expect(walked).toBeFalsy();
  });

  it("should not be able to walk with available transitions", async () => {
    machine.event("park", (event: any) => event.transition({ parked: event.same }));
    let walked: any = false;
    await path.walk(() => {
      walked = true;
    });
    expect(walked).toBeFalsy();
  });
});
