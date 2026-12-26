import { beforeEach, describe, expect, it } from "vitest";
import { Rollback } from "@blazetrails/activerecord";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithEventAttributesOnSaveTest", () => {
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
    expect(await record.save()).toEqual(false);
  });

  it("should fail if event has no transition", async () => {
    await record.ignite(false);
    expect(await record.save()).toEqual(false);
  });

  it("should run before callbacks", async () => {
    let ranCallback: any = false;
    machine.beforeTransition(() => {
      ranCallback = true;
    });
    await record.save();
    expect(ranCallback).toBeTruthy();
  });

  it("should run before callbacks once", async () => {
    let beforeCount: any = 0;
    machine.beforeTransition(() => {
      return (beforeCount += 1);
    });
    await record.save();
    expect(beforeCount).toEqual(1);
  });

  it("should run around callbacks before yield", async () => {
    let ranCallback: any = false;
    machine.aroundTransition(async (block: any) => {
      ranCallback = true;
      return await block();
    });
    await record.save();
    expect(ranCallback).toBeTruthy();
  });

  it("should run around callbacks before yield once", async () => {
    let aroundBeforeCount: any = 0;
    machine.aroundTransition(async (block: any) => {
      aroundBeforeCount += 1;
      return await block();
    });
    await record.save();
    expect(aroundBeforeCount).toEqual(1);
  });

  it("should persist new state", async () => {
    await record.save();
    expect(record.state).toEqual("idling");
  });

  it("should run after callbacks", async () => {
    let ranCallback: any = false;
    machine.afterTransition(() => {
      ranCallback = true;
    });
    await record.save();
    expect(ranCallback).toBeTruthy();
  });

  it("should not run after callbacks with failures disabled if fails", async () => {
    model.beforeCreate((record: any) => record.abortFromCallback());
    let ranCallback: any = false;
    machine.afterTransition(() => {
      ranCallback = true;
    });
    await record.save().catch(() => {});
    expect(ranCallback).toBeFalsy();
  });

  it("should run failure callbacks  if fails", async () => {
    model.beforeCreate((record: any) => record.abortFromCallback());
    let ranCallback: any = false;
    machine.afterFailure(() => {
      ranCallback = true;
    });
    await record.save().catch(() => {});
    expect(ranCallback).toBeTruthy();
  });

  it("should not run around callbacks if fails", async () => {
    model.beforeCreate((record: any) => record.abortFromCallback());
    let ranCallback: any = false;
    machine.aroundTransition(async (block: any) => {
      await block();
      ranCallback = true;
    });
    await record.save().catch(() => {});
    expect(ranCallback).toBeFalsy();
  });

  it("should run around callbacks after yield", async () => {
    let ranCallback: any = false;
    machine.aroundTransition(async (block: any) => {
      await block();
      ranCallback = true;
    });
    await record.save();
    expect(ranCallback).toBeTruthy();
  });

  it("should run before transitions within transaction", async () => {
    machine.beforeTransition(async () => {
      await model.create();
      throw new Rollback();
    });
    await record.save().catch(() => {});
    expect(await model.count()).toEqual(0);
  });

  it("should run after transitions within transaction", async () => {
    machine.afterTransition(async () => {
      await model.create();
      throw new Rollback();
    });
    await record.save().catch(() => {});
    expect(await model.count()).toEqual(0);
  });

  it("should run around transition within transaction", async () => {
    machine.aroundTransition(async () => {
      await model.create();
      throw new Rollback();
    });
    await record.save().catch(() => {});
    expect(await model.count()).toEqual(0);
  });

  it("should allow additional transitions to new state in after transitions", async () => {
    machine.event("park", (event: any) => {
      event.transition({ idling: "parked" });
    });
    machine.afterTransition({ on: "ignite" }, async () => await record.park());
    await record.save();
    expect(record.state).toEqual("parked");
    await record.reload();
    expect(record.state).toEqual("parked");
  });

  it("should allow additional transitions to previous state in after transitions", async () => {
    machine.event("shift_up", (event: any) => {
      event.transition({ idling: "first_gear" });
    });
    machine.afterTransition({ on: "ignite" }, async () => await record.shiftUp());
    await record.save();
    expect(record.state).toEqual("first_gear");
    await record.reload();
    expect(record.state).toEqual("first_gear");
  });

  it("should yield one model!", async () => {
    expect(await record.saveBang()).toEqual(true);
    expect(await model.count()).toEqual(1);
  });

  it("should yield two models with before", async () => {
    machine.beforeTransition(async () => await model.createBang());
    expect(await record.save()).toEqual(true);
    expect(await model.count()).toEqual(2);
  });

  it("should yield two models with before!", async () => {
    machine.beforeTransition(async () => await model.createBang());
    expect(await record.saveBang()).toEqual(true);
    expect(await model.count()).toEqual(2);
  });

  it("should raise on around transition rollback!", async () => {
    machine.beforeTransition(async () => await model.createBang());
    machine.aroundTransition(async () => {
      await model.createBang();
      throw new Rollback();
    });
    let raised: any = false;
    try {
      await record.saveBang();
    } catch {
      raised = true;
    }
    expect(raised).toEqual(true);
    expect(await model.count()).toEqual(0);
  });

  it("should return nil on around transition rollback", async () => {
    machine.beforeTransition(async () => await model.createBang());
    machine.aroundTransition(async () => {
      await model.createBang();
      throw new Rollback();
    });
    expect(await record.save()).toBeNull();
    expect(await model.count()).toEqual(0);
  });

  it("should return nil on before transition rollback", async () => {
    machine.beforeTransition(() => {
      throw new Rollback();
    });
    expect(await record.save()).toBeNull();
    expect(await model.count()).toEqual(0);
  });
});
