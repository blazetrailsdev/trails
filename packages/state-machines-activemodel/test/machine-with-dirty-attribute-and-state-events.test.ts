import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineWithDirtyAttributeAndStateEventsTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = newModel((klass: any) => {
      klass.prototype.save = async function (this: any) {
        if (await this.isValid()) {
          this.changesApplied();
          return true;
        } else {
          return false;
        }
      };
    });
    machine = new Machine(model, { action: "save", initial: "parked" });
    machine.event("ignite");
    record = await model.create();
    record.stateEvent = "ignite";
  });

  it("should not include state in changed attributes", () => {
    expect(record.changed).toEqual([]);
  });

  it("should not track attribute change", () => {
    expect(record.changes.get("state") ?? null).toBeNull();
  });
});
