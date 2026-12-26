import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithEventsTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model);
    machine.event("shift_up");
  });

  it("should humanize name", () => {
    expect(machine.event("shift_up").humanName()).toEqual("shift up");
  });
});
