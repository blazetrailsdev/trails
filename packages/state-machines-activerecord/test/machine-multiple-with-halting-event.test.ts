import { beforeEach, describe, expect, it } from "vitest";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { Machine } from "@blazetrails/state-machines";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineMultipleWithHaltingEventTest", () => {
  let log: any;
  let model: any;
  let record: any;

  beforeEach(async () => {
    log = [];
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "string");
    });
    addMachine("state", "parked", "idling", { name: "first" });
    addMachine("status", "off", "on", { name: "second", halt: true });
    record = await model.createBang();
    record.stateEvent = "go";
    record.statusEvent = "go";
  });

  function addMachine(attribute: any, from: any, to: any, { name, halt = false }: any) {
    const otherLog: any = log;
    const machine: any = new Machine(model, attribute, { initial: from });
    machine.event("go", (event: any) => {
      event.transition(new Map<any, any>([[from, to]]));
    });
    machine.beforeTransition(() => {
      otherLog.push(name);
      if (halt) {
        return kernelThrow(":halt");
      }
    });
    return machine.afterFailure(() => otherLog.push(`${name}_failure`));
  }

  it("should fail both machines on save", async () => {
    expect(await record.save()).toBeFalsy();
    expect(log).toEqual(["first", "second", "second_failure", "first_failure"]);
  });

  it("should fail both machines on valid", async () => {
    expect(await record.isValid()).toBeFalsy();
    expect(log).toEqual(["first", "second", "second_failure", "first_failure"]);
  });
});
