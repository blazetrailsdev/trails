import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineWithInitializedStateTest", () => {
  let model: any;
  let machine: any;

  beforeEach(() => {
    model = newModel();
    machine = new Machine(model, { initial: "parked", integration: "active-model" });
    machine.state("idling");
  });

  it("should allow nil initial state when static", () => {
    machine.state(null);
    const record: any = new model({ state: null });
    expect(record.state).toBeNull();
  });

  it("should allow nil initial state when dynamic", () => {
    machine.state(null);
    machine.setInitialState(() => {
      return "parked";
    });
    const record: any = new model({ state: null });
    expect(record.state).toBeNull();
  });

  it("should allow different initial state when static", () => {
    const record: any = new model({ state: "idling" });
    expect(record.state).toEqual("idling");
  });

  it("should allow different initial state when dynamic", () => {
    machine.setInitialState(() => {
      return "parked";
    });
    const record: any = new model({ state: "idling" });
    expect(record.state).toEqual("idling");
  });
});
