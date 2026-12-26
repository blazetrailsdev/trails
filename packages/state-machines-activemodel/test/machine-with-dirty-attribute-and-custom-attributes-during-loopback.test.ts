import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { newModel } from "./test-helper.js";

describe("MachineWithDirtyAttributeAndCustomAttributesDuringLoopbackTest", () => {
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;

  beforeEach(async () => {
    model = newModel((klass: any) => {
      klass.attribute("status", "string");
      klass.prototype.save = async function (this: any) {
        if (await this.isValid()) {
          this.changesApplied();
          return true;
        } else {
          return false;
        }
      };
    });
    machine = new Machine(model, "status", { initial: "parked" });
    machine.event("park");
    record = await model.create();
    transition = new Transition(record, machine, "park", "parked", "parked");
    await transition.perform();
  });

  it("should not include state in changed attributes", () => {
    expect(record.changed).toEqual([]);
  });

  it("should not track attribute changes", () => {
    expect(record.changes.get("status") ?? null).toBeNull();
  });
});
