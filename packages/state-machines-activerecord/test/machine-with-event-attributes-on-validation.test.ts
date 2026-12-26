import { beforeEach, describe, expect, it } from "vitest";
import { Rollback } from "@blazetrails/activerecord";
import { Machine } from "@blazetrails/state-machines";
import { attrAccessor, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithEventAttributesOnValidationTest", () => {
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
    expect(await record.isValid()).toBeFalsy();
    expect(record.errors.fullMessages).toEqual(["State event is invalid"]);
  });

  it("should fail if event has no transition", async () => {
    await record.ignite(false);
    expect(await record.isValid()).toBeFalsy();
    expect(record.errors.fullMessages).toEqual(["State event cannot transition when idling"]);
  });

  it("should be successful if event has transition", async () => {
    expect(await record.isValid()).toBeTruthy();
  });

  it("should run before callbacks", async () => {
    let ranCallback: any = false;
    machine.beforeTransition(() => {
      ranCallback = true;
    });
    await record.isValid();
    expect(ranCallback).toBeTruthy();
  });

  it("should not enter around callbacks", async () => {
    let ranCallback: any = false;
    machine.aroundTransition(async (block: any) => {
      ranCallback = true;
      return await block();
    });
    await record.isValid();
    expect(ranCallback).toBeFalsy();
  });

  it("should persist new state", async () => {
    await record.isValid();
    expect(record.state).toEqual("idling");
  });

  it("should not run after callbacks", async () => {
    let ranCallback: any = false;
    machine.afterTransition(() => {
      ranCallback = true;
    });
    await record.isValid();
    expect(ranCallback).toBeFalsy();
  });

  it("should not run after callbacks with failures disabled if validation fails", async () => {
    ((klass: any) => {
      attrAccessor(klass, "seatbelt");
      klass.validates("seatbelt", { presence: true });
    })(model);
    let ranCallback: any = false;
    machine.afterTransition(() => {
      ranCallback = true;
    });
    await record.isValid();
    expect(ranCallback).toBeFalsy();
  });

  it("should run after callbacks if validation fails", async () => {
    ((klass: any) => {
      attrAccessor(klass, "seatbelt");
      klass.validates("seatbelt", { presence: true });
    })(model);
    let ranCallback: any = false;
    machine.afterFailure(() => {
      ranCallback = true;
    });
    await record.isValid();
    expect(ranCallback).toBeTruthy();
  });

  it("should not run around callbacks after yield", async () => {
    let ranCallback: any = false;
    machine.aroundTransition(async (block: any) => {
      await block();
      ranCallback = true;
    });
    await record.isValid();
    expect(ranCallback).toBeFalsy();
  });

  it("should not run around callbacks after yield with failures disabled if validation fails", async () => {
    ((klass: any) => {
      attrAccessor(klass, "seatbelt");
      klass.validates("seatbelt", { presence: true });
    })(model);
    let ranCallback: any = false;
    machine.aroundTransition(async (block: any) => {
      await block();
      ranCallback = true;
    });
    await record.isValid();
    expect(ranCallback).toBeFalsy();
  });

  it("should rollback before transitions with raise", async () => {
    machine.beforeTransition(async () => {
      await model.create();
      throw new Rollback();
    });
    await record.isValid().catch(() => {});
    expect(await model.count()).toEqual(0);
  });

  it("should rollback before transitions with false", async () => {
    machine.beforeTransition(async () => {
      await model.create();
      return false;
    });
    await record.isValid().catch(() => {});
    expect(await model.count()).toEqual(0);
  });
});
