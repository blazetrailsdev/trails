import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Path } from "@blazetrails/state-machines/path";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathWithEncounteredTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let path: any;
  let igniteTransition: any;
  let parkTransition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling", "first_gear");
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    machine.event("park", (event: any) => event.transition({ idling: "parked" }));
    object = new klass();
    object.state = "parked";
    path = new Path(object, machine);
    path.push(
      (igniteTransition = new Transition(object, machine, "ignite", "parked", "idling")),
      (parkTransition = new Transition(object, machine, "park", "idling", "parked")),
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
});
