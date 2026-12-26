import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineWithStaticInitialStateTest", () => {
  let model: any;

  beforeEach(() => {
    model = newModel();
    new Machine(model, { initial: "parked", integration: "active-model" });
  });

  it("should set initial state on created object", () => {
    const record: any = new model();
    expect(record.state).toEqual("parked");
  });
});
