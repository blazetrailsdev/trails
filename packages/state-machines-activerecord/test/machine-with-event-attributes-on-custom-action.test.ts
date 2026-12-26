import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, newSubclass, useModels } from "./test-helper.js";

useModels();

describe("MachineWithEventAttributesOnCustomActionTest", () => {
  let superclass: any;
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    superclass = await newModel((klass: any) => {
      klass.prototype.persist = function (this: any) {
        return this.createOrUpdate();
      };
    });
    model = newSubclass(superclass);
    machine = new Machine(model, { action: "persist", initial: "parked" });
    machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
    });
    record = new model();
    record.stateEvent = "ignite";
  });

  it("should not transition on valid?", async () => {
    await record.isValid();
    expect(record.state).toEqual("parked");
  });

  it("should not transition on save", async () => {
    await record.save();
    expect(record.state).toEqual("parked");
  });

  it("should not transition on save!", async () => {
    await record.saveBang();
    expect(record.state).toEqual("parked");
  });

  it("should transition on custom action", async () => {
    await record.persist();
    expect(record.state).toEqual("idling");
  });
});
