import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineMultipleTest", () => {
  let model: any;

  beforeEach(() => {
    model = newModel((klass: any) => {
      klass.attribute("status", "string");
    });
    new Machine(model, { initial: "parked", integration: "active-model" });
    new Machine(model, "status", {
      initial: "idling",
      integration: "active-model",
    });
  });

  it("should should initialize each state", () => {
    const record: any = new model();
    expect(record.state).toEqual("parked");
    expect(record.status).toEqual("idling");
  });
});
