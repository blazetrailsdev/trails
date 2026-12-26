import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithFailedBeforeCallbacksTest", () => {
  let callbacks: any;
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    callbacks = [];
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
    machine.state("idling");
    machine.event("ignite");
    machine.beforeTransition(() => {
      callbacks.push("before_1");
      return false;
    });
    machine.beforeTransition(() => callbacks.push("before_2"));
    machine.afterTransition(() => callbacks.push("after"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("around_before");
      await block();
      return callbacks.push("around_after");
    });
    record = new model();
    transition = new Transition(record, machine, "ignite", "parked", "idling");
    result = await transition.perform();
  });

  it("should not be successful", () => {
    expect(result).toBeFalsy();
  });

  it("should not change current state", () => {
    expect(record.state).toEqual("parked");
  });

  it("should not run action", () => {
    expect(record.isNewRecord()).toBeTruthy();
  });

  it("should not run further callbacks", () => {
    expect(callbacks).toEqual(["before_1"]);
  });
});
