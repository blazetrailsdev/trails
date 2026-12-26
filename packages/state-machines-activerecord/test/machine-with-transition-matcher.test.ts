import { beforeEach, describe, expect, it } from "vitest";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithTransitionMatcherTest", () => {
  let model: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "title", "string");
      klass.stateMachine({ initial: "idle" }, (m: any) => {
        m.event("receive", (event: any) => {
          event.transition({ idle: "received" });
        });
      });
    });
  });

  it("should transition from idle to received", async () => {
    const record: any = new model();
    expect(await isTransitionFrom(record, "idle", { to: "received", on: "receive" })).toBeTruthy();
  });

  it("should report event as possible from idle", async () => {
    const record: any = new model();
    enterState(record, "idle");
    expect(await record.canReceive()).toBeTruthy();
    expect((await record.receiveTransition()).toName).toEqual("received");
  });

  it("should fail matcher when subject cannot be saved", async () => {
    model.validates("title", { presence: true });
    const record: any = new model();
    expect(await record.canReceive()).toBeTruthy();
    expect(await isTransitionFrom(record, "idle", { to: "received", on: "receive" })).toBeFalsy();
    expect(record.state).toEqual("idle");
  });

  it("should transition once subject is valid", async () => {
    model.validates("title", { presence: true });
    const record: any = new model({ title: "parcel" });
    expect(await isTransitionFrom(record, "idle", { to: "received", on: "receive" })).toBeTruthy();
  });
  async function isTransitionFrom(record: any, from: any, { to, on }: any) {
    enterState(record, from);
    await record[on]();
    return record.state === model.stateMachine().states.get(to).value();
  }

  function enterState(record: any, name: any) {
    const machine: any = model.stateMachine();
    record[machine.attribute()] = machine.states.get(name).value();
  }
});
