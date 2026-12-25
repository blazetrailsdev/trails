import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Path } from "@blazetrails/state-machines/path";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathWithUnreachedTargetTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let path: any;
  let igniteTransition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    object = new klass();
    object.state = "parked";
    path = new Path(object, machine, { target: "parked" });
    path.push((igniteTransition = new Transition(object, machine, "ignite", "parked", "idling")));
  });

  it("should not be complete", async () => {
    expect(await path.isComplete()).toBeFalsy();
  });

  it("should not be able to walk", async () => {
    let walked: any = false;
    await path.walk(() => {
      walked = true;
    });
    expect(walked).toBeFalsy();
  });
});
