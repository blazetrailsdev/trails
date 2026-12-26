import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { assertRaises } from "./support/assertions.js";
import { attrAccessor, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithNonColumnStateAttributeDefinedTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      attrAccessor(klass, "status");
    });
    machine = new Machine(model, "status", { initial: "parked" });
    machine.otherStates("idling");
    record = new model();
  });

  it("should return false for predicate if does not match current value", () => {
    expect(record.isStatus("idling")).toBeFalsy();
  });

  it("should return true for predicate if matches current value", () => {
    expect(record.isStatus("parked")).toBeTruthy();
  });

  it("should raise exception for predicate if invalid state specified", async () => {
    await assertRaises(IndexError, () => record.isStatus("invalid"));
  });

  it("should set initial state on created object", () => {
    expect(record.status).toEqual("parked");
  });
});
