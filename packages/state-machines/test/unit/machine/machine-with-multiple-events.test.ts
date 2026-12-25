import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithMultipleEventsTest", () => {
  let klass: any;
  let machine: any;
  let park: any;
  let shiftDown: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    [park, shiftDown] = machine.event("park", "shift_down", (event: any) =>
      event.transition({ first_gear: "parked" }),
    );
  });

  it("should have events", () => {
    expect(machine.events.toA()).toEqualRuby([park, shiftDown]);
  });

  it("should define transitions for each event", () => {
    for (const event of [park, shiftDown]) {
      expect(event.branches.length).toEqual(1);
    }
  });

  it("should transition the same for each event", async () => {
    let object: any = new klass();
    object.state = "first_gear";
    await object.park();
    expect(object.state).toEqual("parked");
    object = new klass();
    object.state = "first_gear";
    await object.shiftDown();
    expect(object.state).toEqual("parked");
  });
});
