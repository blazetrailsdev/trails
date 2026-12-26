import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineWithDynamicInitialStateTest", () => {
  let model: any;
  let machine: any;

  beforeEach(() => {
    model = newModel();
    machine = new Machine(model, {
      initial: (_object: any) => {
        return "parked";
      },
      integration: "active-model",
    });
    machine.state("parked");
  });

  it("should set initial state on created object", () => {
    const record: any = new model();
    expect(record.state).toEqual("parked");
  });
});
