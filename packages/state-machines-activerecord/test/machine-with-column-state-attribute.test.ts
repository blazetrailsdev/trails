import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { assertRaises } from "./support/assertions.js";
import { createInState, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithColumnStateAttributeTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
    machine.otherStates("idling");
    record = new model();
  });

  it("should not override the column reader", () => {
    record["state"] = "parked";
    expect(record.state).toEqual("parked");
  });

  it("should not override the column writer", () => {
    record.state = "parked";
    expect(record["state"]).toEqual("parked");
  });

  it("should have an attribute predicate", () => {
    expect(rbObjRespondTo(record, "isState")).toBeTruthy();
  });

  it("should test for existence on predicate without parameters", async () => {
    expect(record.isState()).toBeTruthy();
    expect((await createInState(model, null)).isState()).toBeFalsy();
  });

  it("should return false for predicate if does not match current value", () => {
    expect(record.isState("idling")).toBeFalsy();
  });

  it("should return true for predicate if matches current value", () => {
    expect(record.isState("parked")).toBeTruthy();
  });

  it("should raise exception for predicate if invalid state specified", async () => {
    await assertRaises(IndexError, () => record.isState("invalid"));
  });
});
