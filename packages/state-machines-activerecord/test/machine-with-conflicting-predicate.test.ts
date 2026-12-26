import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithConflictingPredicateTest", () => {
  let model: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      klass.prototype.isState = function (this: any, ..._args: any[]) {
        return true;
      };
    });
    new Machine(model);
    record = new model();
  });

  it("should not define attribute predicate", () => {
    expect(record.isState()).toBeTruthy();
  });
});
