import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { newModel } from "./test-helper.js";

describe("MachineWithFailedAfterCallbacksTest", () => {
  let callbacks: any;
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    callbacks = [];
    model = newModel();
    machine = new Machine(model, { integration: "active-model" });
    machine.state("parked", "idling");
    machine.event("ignite");
    machine.afterTransition(() => {
      callbacks.push("after_1");
      return false;
    });
    machine.afterTransition(() => callbacks.push("after_2"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("around_before");
      await block();
      return callbacks.push("around_after");
    });
    record = new model({ state: "parked" });
    transition = new Transition(record, machine, "ignite", "parked", "idling");
    result = await transition.perform();
  });

  it("should be successful", () => {
    expect(result).toBeTruthy();
  });

  it("should change current state", () => {
    expect(record.state).toEqual("idling");
  });

  it("should not run further after callbacks", () => {
    expect(callbacks).toEqual(["around_before", "around_after", "after_1"]);
  });
});
