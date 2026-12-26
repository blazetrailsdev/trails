import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Machine } from "@blazetrails/state-machines";
import {
  assertSmState,
  assertSmStatesList,
  assertSmStatePersisted,
} from "@blazetrails/state-machines/test-helper";
import { ActiveRecord, DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { assertRaises } from "./support/assertions.js";
import { addColumn, createInState, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithEnumIntegrationTest", () => {
  let model: any;
  let machine: any;
  let modelWithoutEnum: any;

  beforeEach(async () => {
    captureStderr();
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
      klass.enum("status", { pending: 0, processing: 1, completed: 2, failed: 3 });
    });
  });

  afterEach(() => {
    ActiveRecord.autoConvertIntegerStateAttributes = true;
    restoreStderr();
  });

  it("should auto detect enum integration", () => {
    machine = new Machine(model, "status");
    machine.state("pending", "processing", "completed", "failed");
    expect(
      rbObjRespondTo(machine, "isEnumIntegrated"),
      "Machine should respond to enum_integrated?",
    ).toBeTruthy();
    expect(machine.isEnumIntegrated()).toBeTruthy();
    expect(Object.fromEntries(machine.enumMapping())).toEqual({
      pending: 0,
      processing: 1,
      completed: 2,
      failed: 3,
    });
    assertSmStatesList(machine, ["pending", "processing", "completed", "failed"]);
  });

  it("should keep enum integration when integer conversion is disabled", () => {
    ActiveRecord.autoConvertIntegerStateAttributes = false;
    const machine: any = model.stateMachine("status", (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    expect(machine.isEnumIntegrated()).toBeTruthy();
    expect(machine.isIntegerTypeRegistered()).toBeFalsy();
    expect(Object.fromEntries(machine.enumMapping())).toEqual({
      pending: 0,
      processing: 1,
      completed: 2,
      failed: 3,
    });
  });

  it("should not auto detect when no enum exists", async () => {
    modelWithoutEnum = await newModel();
    const machine: any = modelWithoutEnum.stateMachine("status", (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    expect(machine.isEnumIntegrated()).toBeFalsy();
    assertSmStatesList(machine, ["pending", "processing", "completed", "failed"]);
  });

  it("should detect existing enum methods", () => {
    const machine: any = model.stateMachine("status", (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    const originalMethods: any = machine.originalEnumMethods();
    expect(originalMethods).toContain("isPending");
    expect(originalMethods).toContain("isProcessing");
    expect(originalMethods).toContain("isCompleted");
    expect(originalMethods).toContain("isFailed");
  });

  it("should generate prefixed method names for enum integration", () => {
    const machine: any = model.stateMachine("status", (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    expect(machine.generateStateMethodName("pending", "predicate")).toEqual("isStatusPending");
    expect(machine.generateStateMethodName("processing", "bang")).toEqual("statusProcessingBang");
    expect(machine.generateStateMethodName("completed", "scope")).toEqual("statusCompleted");
  });

  it("should store default enum integration metadata", () => {
    const machine: any = model.stateMachine("status", (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    const config: any = machine.enumIntegration;
    expect(config["prefix"]).toEqual(true);
    expect(config["suffix"]).toEqual(false);
    expect(config["scopes"]).toEqual(true);
  });

  it("should generate prefixed predicate methods", async () => {
    model.stateMachine("status", (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    const record: any = await model.create({ status: "pending" });
    assertSmState(record, "pending", { machineName: "status" });
    expect(record.isPending()).toBeTruthy();
    expect(record.isProcessing()).toBeFalsy();
    expect(rbObjRespondTo(record, "isStatusPending")).toBeTruthy();
    expect(rbObjRespondTo(record, "isStatusProcessing")).toBeTruthy();
    expect(rbObjRespondTo(record, "isStatusCompleted")).toBeTruthy();
    expect(rbObjRespondTo(record, "isStatusFailed")).toBeTruthy();
    expect(record.isStatusPending()).toBeTruthy();
    expect(record.isStatusProcessing()).toBeFalsy();
    expect(record.isStatusCompleted()).toBeFalsy();
    expect(record.isStatusFailed()).toBeFalsy();
  });

  it("should generate prefixed bang methods", async () => {
    model.stateMachine("status", (m: any) => {
      m.state("pending", "processing", "completed", "failed");
      m.event("process", (event: any) => {
        event.transition({ pending: "processing" });
      });
      m.event("complete", (event: any) => {
        event.transition({ processing: "completed" });
      });
      m.event("fail", (event: any) => {
        event.transition(new Map<any, any>([[["pending", "processing"], "failed"]]));
      });
    });
    const record: any = await model.create({ status: "pending" });
    expect(rbObjRespondTo(record, "statusProcessingBang")).toBeTruthy();
    expect(rbObjRespondTo(record, "statusCompletedBang")).toBeTruthy();
    expect(rbObjRespondTo(record, "statusFailedBang")).toBeTruthy();
    await assertRaises(RuntimeError, async () => await record.statusFailedBang());
  });

  it("should refuse rails enum bang writers that change the state", async () => {
    model.stateMachine("status", { directAssignment: "deny" }, (m: any) => {
      m.state("pending", "processing");
      m.event("process", (event: any) => {
        event.transition({ pending: "processing" });
      });
    });
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, async () => await record.processingBang());
    expect((await record.reload()).status).toEqual("pending");
    await record.pendingBang();
    expect(await record.process()).toBeTruthy();
    expect((await record.reload()).status).toEqual("processing");
  });

  it("should generate prefixed scope methods", async () => {
    model.stateMachine("status", (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    const pendingRecord: any = await model.create({ status: "pending" });
    const processingRecord: any = await createInState(model, "processing", { column: "status" });
    const completedRecord: any = await createInState(model, "completed", { column: "status" });
    assertSmState(pendingRecord, "pending", { machineName: "status" });
    assertSmState(processingRecord, "processing", { machineName: "status" });
    assertSmState(completedRecord, "completed", { machineName: "status" });
    await assertSmStatePersisted(pendingRecord, "pending", "status");
    await assertSmStatePersisted(processingRecord, "processing", "status");
    await assertSmStatePersisted(completedRecord, "completed", "status");
    expect(rbObjRespondTo(model, "statusPending")).toBeTruthy();
    expect(rbObjRespondTo(model, "statusProcessing")).toBeTruthy();
    expect(rbObjRespondTo(model, "statusCompleted")).toBeTruthy();
    expect(rbObjRespondTo(model, "statusFailed")).toBeTruthy();
    expect(rbObjRespondTo(model, "notStatusPending")).toBeTruthy();
    expect(rbObjRespondTo(model, "notStatusProcessing")).toBeTruthy();
    expect(await model.statusPending().toA()).toEqualRuby([pendingRecord]);
    expect(await model.statusProcessing().toA()).toEqualRuby([processingRecord]);
    expect(await model.statusCompleted().toA()).toEqualRuby([completedRecord]);
    expect(await model.statusFailed().toA()).toEqualRuby([]);
    expect(await model.notStatusPending().order("id").toA()).toEqualRuby([
      processingRecord,
      completedRecord,
    ]);
  });

  it("should track generated methods for introspection", () => {
    const machine: any = model.stateMachine("status", (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    const generatedMethods: any = machine.stateMachineMethods();
    expect(generatedMethods).toContain("isStatusPending");
    expect(generatedMethods).toContain("isStatusProcessing");
    expect(generatedMethods).toContain("isStatusCompleted");
    expect(generatedMethods).toContain("isStatusFailed");
    expect(generatedMethods).toContain("statusPendingBang");
    expect(generatedMethods).toContain("statusProcessingBang");
    expect(generatedMethods).toContain("statusCompletedBang");
    expect(generatedMethods).toContain("statusFailedBang");
    expect(generatedMethods).toContain("statusPending");
    expect(generatedMethods).toContain("statusProcessing");
    expect(generatedMethods).toContain("statusCompleted");
    expect(generatedMethods).toContain("statusFailed");
  });

  it("should generate no methods when the enum prefix is disabled", async () => {
    const machine: any = model.stateMachine("status", { enum: { prefix: false } }, (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    const record: any = await model.create({ status: "pending" });
    expect(machine.stateMachineMethods()).toHaveLength(0);
    expect(rbObjRespondTo(record, "isStatusPending")).toBeFalsy();
    expect(rbObjRespondTo(model, "statusPending")).toBeFalsy();
    expect(record.isPending()).toBeTruthy();
    expect(await model.pending().toA()).toEqualRuby([record]);
  });

  it("should generate methods with a custom enum prefix and no scopes", async () => {
    const machine: any = model.stateMachine(
      "status",
      { enum: { prefix: "machine", scopes: false } },
      (m: any) => {
        m.state("pending", "processing", "completed", "failed");
      },
    );
    const record: any = await model.create({ status: "pending" });
    expect(record.isMachinePending()).toBeTruthy();
    expect(record.isMachineProcessing()).toBeFalsy();
    expect(rbObjRespondTo(record, "isStatusPending")).toBeFalsy();
    expect(rbObjRespondTo(model, "machinePending")).toBeFalsy();
    expect(machine.stateMachineMethods()).toContain("isMachinePending");
  });

  it("should reject an unknown enum option", async () => {
    const error: any = await assertRaises(ArgumentError, () =>
      model.stateMachine("status", { enum: { scope: false } }),
    );
    expect(error.message).toMatch(/Unknown key: :scope\b/);
  });

  it("should reject an unknown enum option on an attribute without an enum", async () => {
    const error: any = await assertRaises(ArgumentError, async () =>
      (await newModel()).stateMachine("status", { enum: { scope: false } }),
    );
    expect(error.message).toMatch(/Unknown key: :scope\b/);
  });

  it("should reject the enum option on an attribute without an enum", async () => {
    const error: any = await assertRaises(ArgumentError, async () =>
      (await newModel()).stateMachine("status", { enum: { prefix: false } }),
    );
    expect(error.message).toMatch(/needs a Rails enum on :status/);
  });

  it("should reject an enum option that is not a hash", async () => {
    const error: any = await assertRaises(ArgumentError, () =>
      model.stateMachine("status", { enum: false }),
    );
    expect(error.message).toMatch(/Invalid enum: false/);
  });

  it("should generate suffixed methods when the prefix is disabled", async () => {
    model.stateMachine("status", { enum: { prefix: false, suffix: true } }, (m: any) => {
      m.state("pending", "processing", "completed", "failed");
    });
    const record: any = await model.create({ status: "pending" });
    expect(record.isPendingStatus()).toBeTruthy();
    expect(rbObjRespondTo(record, "isStatusPendingStatus")).toBeFalsy();
  });
});
