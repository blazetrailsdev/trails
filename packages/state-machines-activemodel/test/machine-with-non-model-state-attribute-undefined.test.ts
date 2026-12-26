import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newPlainModel } from "./test-helper.js";

describe("MachineWithNonModelStateAttributeUndefinedTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(() => {
    model = newPlainModel((klass: any) => {
      klass.prototype.initialize = function (this: any) {};
    });
    machine = new Machine(model, "status", { initial: "parked", integration: "active-model" });
    machine.otherStates("idling");
    record = new model();
  });

  it("should not define a reader attribute for the attribute", () => {
    expect(!rbObjRespondTo(record, "status")).toBeTruthy();
  });

  it("should not define a writer attribute for the attribute", () => {
    expect(!rbObjRespondTo(record, "status=")).toBeTruthy();
  });

  it("should define an attribute predicate", () => {
    expect(rbObjRespondTo(record, "isStatus")).toBeTruthy();
  });
});
