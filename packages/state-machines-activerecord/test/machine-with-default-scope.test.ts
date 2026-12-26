import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithDefaultScopeTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
    machine.state("idling");
    ((klass: any) => {
      klass.defaultScope(() => klass.withState("parked", "idling"));
    })(model);
  });

  it("should set initial state on created object", () => {
    const object: any = new model();
    expect(object.state).toEqual("parked");
  });
});
