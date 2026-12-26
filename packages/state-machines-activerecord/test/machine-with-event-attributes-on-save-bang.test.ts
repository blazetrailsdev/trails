import { beforeEach, describe, expect, it } from "vitest";
import { RecordInvalid } from "@blazetrails/activerecord";
import { Machine } from "@blazetrails/state-machines";
import { assertRaises } from "./support/assertions.js";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithEventAttributesOnSaveBangTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
    machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
    });
    record = new model();
    record.stateEvent = "ignite";
  });

  it("should fail if event is invalid", async () => {
    record.stateEvent = "invalid";
    await assertRaises(RecordInvalid, async () => await record.saveBang());
  });

  it("should fail if event has no transition", async () => {
    await record.ignite(false);
    await assertRaises(RecordInvalid, async () => await record.saveBang());
  });

  it("should be successful if event has transition", async () => {
    expect(await record.saveBang()).toEqual(true);
  });

  it("should run before callbacks", async () => {
    let ranCallback: any = false;
    machine.beforeTransition(() => {
      ranCallback = true;
    });
    await record.saveBang();
    expect(ranCallback).toBeTruthy();
  });

  it("should run before callbacks once", async () => {
    let beforeCount: any = 0;
    machine.beforeTransition(() => {
      return (beforeCount += 1);
    });
    await record.saveBang();
    expect(beforeCount).toEqual(1);
  });

  it("should run around callbacks before yield", async () => {
    let ranCallback: any = false;
    machine.aroundTransition(async (block: any) => {
      ranCallback = true;
      return await block();
    });
    await record.saveBang();
    expect(ranCallback).toBeTruthy();
  });

  it("should run around callbacks before yield once", async () => {
    let aroundBeforeCount: any = 0;
    machine.aroundTransition(async (block: any) => {
      aroundBeforeCount += 1;
      return await block();
    });
    await record.saveBang();
    expect(aroundBeforeCount).toEqual(1);
  });

  it("should persist new state", async () => {
    await record.saveBang();
    expect(record.state).toEqual("idling");
  });

  it("should run after callbacks", async () => {
    let ranCallback: any = false;
    machine.afterTransition(() => {
      ranCallback = true;
    });
    await record.saveBang();
    expect(ranCallback).toBeTruthy();
  });

  it("should run around callbacks after yield", async () => {
    let ranCallback: any = false;
    machine.aroundTransition(async (block: any) => {
      await block();
      ranCallback = true;
    });
    await record.saveBang();
    expect(ranCallback).toBeTruthy();
  });
});
