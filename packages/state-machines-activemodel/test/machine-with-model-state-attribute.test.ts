import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { assertRaises } from "./support/assertions.js";
import { newModel } from "./test-helper.js";

describe("MachineWithModelStateAttributeTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(() => {
    model = newModel();
    machine = new Machine(model, { initial: "parked", integration: "active-model" });
    machine.otherStates("idling");
    record = new model();
  });

  it("should have an attribute predicate", () => {
    expect(rbObjRespondTo(record, "isState")).toBeTruthy();
  });

  it("should raise exception for predicate without parameters", async () => {
    await assertRaises(ArgumentError, () => record.isState());
  });

  it("should return false for predicate if does not match current value", () => {
    expect(!record.isState("idling")).toBeTruthy();
  });

  it("should return true for predicate if matches current value", () => {
    expect(record.isState("parked")).toBeTruthy();
  });

  it("should raise exception for predicate if invalid state specified", async () => {
    await assertRaises(IndexError, () => record.isState("invalid"));
  });
});
