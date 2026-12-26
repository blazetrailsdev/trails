import { beforeEach, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import { Simple } from "@blazetrails/i18n";
import { Machine } from "@blazetrails/state-machines";
import { createInState, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithValidationsTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
    record = new model();
  });

  it("should invalidate using errors", () => {
    I18n.setBackend(new Simple());
    machine.invalidate(record, "state", "invalidTransition", [["event", "park"]]);
    expect(record.errors.fullMessages).toEqual(['State cannot transition via "park"']);
  });

  it("should auto prefix custom attributes on invalidation", () => {
    machine.invalidate(record, "event", "invalid");
    expect(record.errors.fullMessages).toEqual(["State event is invalid"]);
  });

  it("should clear errors on reset", () => {
    record.errors.add("state", "is invalid");
    machine.reset(record);
    expect(record.errors.fullMessages).toEqual([]);
  });

  it("should be valid if state is known", async () => {
    expect(await record.isValid()).toBeTruthy();
  });

  it("should not be valid if state is unknown", async () => {
    record = await createInState(model, "invalid");
    expect(await record.isValid()).toBeFalsy();
    expect(record.errors.fullMessages).toEqual(["State is invalid"]);
  });
});
