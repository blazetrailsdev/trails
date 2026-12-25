import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Path } from "@blazetrails/state-machines/path";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathWithGuardedTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    machine.event("shift_up", (event: any) =>
      event.transition({ idling: "first_gear" }, { if: () => false }),
    );
    object = new klass();
    object.state = "parked";
  });

  it("should not walk transitions if guard enabled", async () => {
    const path: any = new Path(object, machine);
    path.push(new Transition(object, machine, "ignite", "parked", "idling"));
    const paths: any = [];
    await path.walk((nextPath: any) => paths.push(nextPath));
    expect(paths).toHaveLength(0);
  });

  it("should not walk transitions if guard disabled", async () => {
    let igniteTransition: any;
    const path: any = new Path(object, machine, { guard: false });
    path.push((igniteTransition = new Transition(object, machine, "ignite", "parked", "idling")));
    const paths: any = [];
    await path.walk((nextPath: any) => paths.push(nextPath));
    expect(paths).toEqualRuby([
      [igniteTransition, new Transition(object, machine, "shift_up", "idling", "first_gear")],
    ]);
  });
});
