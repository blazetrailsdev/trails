import { Simple } from "@blazetrails/i18n";
import { beforeEach, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activemodel";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineWithValidationsTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(() => {
    model = newModel((klass: any) => {
      include(klass, Validations);
    });
    machine = new Machine(model, { action: "save" });
    machine.state("parked");
    record = new model();
  });

  it("should invalidate using errors", () => {
    I18n.setBackend(new Simple());
    record.state = "parked";
    machine.invalidate(record, "state", "invalidTransition", [["event", "park"]]);
    expect(record.errors.fullMessages).toEqual(['State cannot transition via "park"']);
  });

  it("should auto prefix custom attributes on invalidation", () => {
    machine.invalidate(record, "event", "invalid");
    expect(record.errors.fullMessages).toEqual(["State event is invalid"]);
  });

  it("should clear errors on reset", () => {
    record.state = "parked";
    record.errors.add("state", "is invalid");
    machine.reset(record);
    expect(record.errors.fullMessages).toEqual([]);
  });

  it("should be valid if state is known", async () => {
    record.state = "parked";
    expect(await record.isValid()).toBeTruthy();
  });

  it("should not be valid if state is unknown", async () => {
    record.state = "invalid";
    expect(!(await record.isValid())).toBeTruthy();
    expect(record.errors.fullMessages).toEqual(["State is invalid"]);
  });
});
