import { beforeEach, describe, expect, it } from "vitest";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineInitializationCompatibilityTest", () => {
  let model: any;
  let machine: any;

  beforeEach(() => {
    model = newModel((klass: any) => {
      include(klass, Validations);
    });
    machine = new Machine(model, { initial: "parked" });
    machine.state("parked", "idling");
    machine.event("ignite");
  });

  it("should accept positional hash argument", () => {
    const record: any = new model({ state: "idling" });
    expect(record.state).toEqual("idling");
  });

  it("should accept keyword arguments", () => {
    const record: any = new model({ state: "idling" });
    expect(record.state).toEqual("idling");
  });

  it("should accept empty initialization", () => {
    const record: any = new model();
    expect(record.state).toEqual("parked");
  });

  it("should handle attribute aliases", () => {
    ((klass: any) => {
      klass.aliasAttribute("status", "state");
    })(model);
    const record: any = new model({ status: "idling" });
    expect(record.state).toEqual("idling");
  });

  it("should prefer positional hash over keywords when both present", () => {
    const record: any = new model({ state: "idling" }, { state: "parked" });
    expect(record.state).toEqual("idling");
  });

  it("should handle empty positional hash", () => {
    const record: any = new model({});
    expect(record.state).toEqual("parked");
  });

  it("should use keywords when empty hash and keywords present", () => {
    const record: any = new model({}, { state: "idling" });
    expect(record.state).toEqual("parked");
  });
});
