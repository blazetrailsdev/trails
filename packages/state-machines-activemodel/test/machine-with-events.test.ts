import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineWithEventsTest", () => {
  let model: any;
  let machine: any;

  beforeEach(() => {
    model = newModel();
    machine = new Machine(model);
    machine.event("shift_up");
  });

  it("should humanize name", () => {
    expect(machine.event("shift_up").humanName()).toEqual("shift up");
  });
});
