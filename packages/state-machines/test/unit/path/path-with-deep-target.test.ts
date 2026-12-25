import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Path } from "@blazetrails/state-machines/path";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathWithDeepTargetTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let path: any;
  let igniteTransition: any;
  let parkTransition: any;
  let shiftUpTransition: any;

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
      (igniteTransition = new Transition(object, machine, "ignite", "parked", "idling")),
      (parkTransition = new Transition(object, machine, "park", "idling", "parked")),
      (shiftUpTransition = new Transition(object, machine, "shift_up", "parked", "first_gear")),
    );
  });

  it("should not be complete", async () => {
    expect(await path.isComplete()).toBeFalsy();
  });

  it("should be able to walk", async () => {
    const paths: any = [];
    await path.walk((localPath: any) => paths.push(localPath));
    expect(paths).toEqualRuby([
      [
        igniteTransition,
        parkTransition,
        shiftUpTransition,
        new Transition(object, machine, "park", "first_gear", "parked"),
      ],
    ]);
  });
});
