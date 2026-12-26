import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { Machine } from "@blazetrails/state-machines";
import { assertRaises } from "./support/assertions.js";
import { attrAccessor, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithEventAttributesValidatedThenSavedTest", () => {
  let log: any;
  let model: any;
  let record: any;

  beforeEach(async () => {
    log = [];
    model = await newModel((klass: any) => {
      attrAccessor(klass, "failSave");
      klass.beforeSave((record: any) => {
        if (record.failSave) {
          return kernelThrow(":abort");
        }
      });
    });
    const machine: any = new Machine(model, { initial: "parked" });
    machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
    });
    record = await model.createBang();
    logCallbacks(machine);
    record.stateEvent = "ignite";
  });

  function logCallbacks(machine: any) {
    const otherLog: any = log;
    machine.aroundTransition(async (_record: any, _transition: any, block: any) => {
      otherLog.push("around_in");
      await block();
      return otherLog.push("around_out");
    });
    machine.afterTransition(() => otherLog.push("after"));
    return machine.afterFailure(() => otherLog.push("failure"));
  }

  it("should save after an explicit valid", async () => {
    expect(await record.isValid()).toBeTruthy();
    expect(await record.save()).toBeTruthy();
    expect((await record.reload()).state).toEqual("idling");
  });

  it("should finish the around after the save", async () => {
    await record.isValid();
    await record.save();
    expect(log).toEqual(["around_in", "around_out", "after"]);
  });

  it("should not run afters when the save fails", async () => {
    record.failSave = true;
    await record.isValid();
    expect(await record.save()).toBeFalsy();
    expect((await record.reload()).state).toEqual("parked");
    expect(log).toEqual(["around_in", "failure"]);
  });

  it("should not enter the around on valid", async () => {
    await record.isValid();
    expect(log).toHaveLength(0);
  });

  function recordEnsure(ensured: any) {
    return model
      .stateMachine()
      .aroundTransition(async (_record: any, _transition: any, block: any) => {
        try {
          return await block();
        } finally {
          ensured.push("ensure");
        }
      });
  }

  it("should propagate an exception from the save through the around", async () => {
    const ensured: any = [];
    recordEnsure(ensured);
    model.beforeSave(() => {
      throw new RuntimeError("boom");
    });
    await record.isValid();
    await assertRaises(RuntimeError, async () => await record.save());
    expect(ensured).toEqual(["ensure"]);
    expect(log).not.toContain("after");
  });
});

describe("MachineWithAroundContextValidatedThenSavedTest", () => {
  let tenant: string | null = null;
  let model: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel();
    const machine: any = new Machine(model, { initial: "parked" });
    machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
    });
    machine.aroundTransition((_record: any, _transition: any, block: any) => inTenant(block));
    record = await model.createBang();
    record.stateEvent = "ignite";
  });

  async function inTenant(block: () => unknown) {
    const previous = tenant;
    tenant = "tenant";
    try {
      return await block();
    } finally {
      tenant = previous;
    }
  }

  afterEach(() => {
    tenant = null;
  });

  it("should keep the callers context", async () => {
    tenant = "original";
    await record.isValid();
    await record.save();
    expect(tenant).toEqual("original");
  });

  it("should save in the arounds context", async () => {
    let seen: any = null;
    model.beforeSave(() => {
      seen = tenant;
    });
    await record.isValid();
    await record.save();
    expect(seen).toEqual("tenant");
  });
});
