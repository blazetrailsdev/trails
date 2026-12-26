import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithFailedActionTest", () => {
  let model: any;
  let machine: any;
  let callbacks: any;
  let record: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      klass.validatesInclusionOf("state", { in: ["first_gear"] });
    });
    machine = new Machine(model, { initial: "parked" });
    machine.state("idling");
    machine.event("ignite");
    callbacks = [];
    machine.beforeTransition(() => callbacks.push("before"));
    machine.afterTransition(() => callbacks.push("after"));
    machine.afterFailure(() => callbacks.push("after_failure"));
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

  it("should not save record", () => {
    expect(record.isNewRecord()).toBeTruthy();
  });

  it("should run before callbacks and after callbacks with failures", () => {
    expect(callbacks).toEqual(["before", "around_before", "after_failure"]);
  });
});
