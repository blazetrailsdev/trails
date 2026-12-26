import type {} from "@blazetrails/vitest-matchers";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { UnknownAttributeError } from "@blazetrails/activemodel";
import { RecordInvalid, Rollback, StatementInvalid } from "@blazetrails/activerecord";
import { camelize, constantize, foreignKey, underscore } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { Backend, Journal, RecordNotAudited } from "@blazetrails/state-machines-audit-trail";
import { fixtures } from "../../../../activerecord/test/support/use-fixtures.js";
import { assertRaises } from "../../support/assertions.js";
import {
  AuditTrailTestSchema,
  ARFirstModelWithPolymorphicStateTransition,
  ARLateChild,
  ARLateParentStateTransition,
  ARModel,
  ARModelAbortingFirstCreate,
  ARModelAbortingFirstCreateStateTransition,
  ARModelConditionalAuditTrail,
  ARModelConditionalRetry,
  ARModelDeferred,
  ARModelDeferredPhaseTransition,
  ARModelDescendant,
  ARModelDescendantWithOwnStateMachines,
  ARModelDupInit,
  ARModelHaltingCallbacks,
  ARModelLateStart,
  ARModelLocking,
  ARModelNestedEvent,
  ARModelNestedSave,
  ARModelNestedSavepointSave,
  ARModelNestedThenReload,
  ARModelNoInitial,
  ARModelRaisingBefore,
  ARModelRaisingContext,
  ARModelReloadAfterAudit,
  ARModelReloadAfterCreate,
  ARModelReloadAfterSave,
  ARModelShared,
  ARModelSharedAuditTransition,
  ARModelStartOnFind,
  ARModelStateTransition,
  ARModelWithContext,
  ARModelWithContextBasedOnOtherField,
  ARModelWithContextBasedOnOtherFieldStateTransition,
  ARModelWithContextStateTransition,
  ARModelWithMultipleContext,
  ARModelWithMultipleContextStateTransition,
  ARModelWithMultipleStateMachines,
  ARModelWithMultipleStateMachinesFirstTransition,
  ARModelWithMultipleStateMachinesSecondTransition,
  ARModelWithMultipleStateMachinesThirdTransition,
  ARModelWithNamespace,
  ARModelWithOnlyToColumn,
  ARModelWithOnlyToColumnStateTransition,
  ARModelWithRequiredContext,
  ARModelWithTransitionWriters,
  ARModelWithTransitionWritersStateTransition,
  ARModelWithUnwritableContext,
  ARModelWithValidatedContext,
  ARModelWithValidatedContextStateTransition,
  ARModelWithValidatedInitialContext,
  ARModelWithValidatedInitialContextStateTransition,
  ARModelWithoutNamespaceColumn,
  ARModelWithoutNamespaceColumnStateTransition,
  ARModelWithoutTransitionColumns,
  ARModelWithoutTransitionColumnsStateTransition,
  ARResourceStateTransition,
  ARSecondModelWithPolymorphicStateTransition,
  SomeModule,
} from "../../helpers/active-record.js";

describe("ActiveRecordBackendTest", () => {
  fixtures({}, { useTransactionalTests: false });

  beforeAll(() => AuditTrailTestSchema.createBang());
  afterEach(() => AuditTrailTestSchema.clear());
  afterAll(() => AuditTrailTestSchema.dropBang());

  it("initial option default new object", async () => {
    const target: any = new ARModel();
    expect(target.isNewRecord()).toBeTruthy();
    expect(await target.arModelStateTransitions.count()).toEqual(0);
    await target.saveBang();
    expect(target.isNewRecord()).toBeFalsy();
    expect(await target.arModelStateTransitions.count()).toEqual(1);
    const stateTransition: any = await target.arModelStateTransitions.first();

    assertTransition(stateTransition, null, null, "waiting");
  });

  it("initial option default create object", async () => {
    let target: any = await ARModel.createBang();
    expect(target.isNewRecord()).toBeFalsy();
    expect(await target.arModelStateTransitions.count()).toEqual(1);
    let stateTransition: any = await target.arModelStateTransitions.first();

    assertTransition(stateTransition, null, null, "waiting");
    target = await target.reload();

    expect(await target.arModelStateTransitions.count()).toEqual(1);
    stateTransition = await target.arModelStateTransitions.first();

    assertTransition(stateTransition, null, null, "waiting");
  });

  it("destroying owner should destroy state transitions", async () => {
    const target: any = await ARModelWithContext.createBang();
    await target.startBang();
    const targetId = target.id;

    expect(
      await ARModelWithContextStateTransition.where({ ar_model_with_context_id: targetId }).count(),
    ).toEqual(2);

    await target.destroy();

    expect(
      await ARModelWithContextStateTransition.where({ ar_model_with_context_id: targetId }).count(),
    ).toEqual(0);
  });

  it("initial option false skips log", async () => {
    const target: any = new ARModelNoInitial();
    expect(target.isNewRecord()).toBeTruthy();
    expect(await target.arModelNoInitialStateTransitions.count()).toEqual(0);
    await target.saveBang();
    expect(target.isNewRecord()).toBeFalsy();
    expect(await target.arModelNoInitialStateTransitions.count()).toEqual(0);
  });

  it("transition table without namespace column does not raise", async () => {
    const target: any = new ARModelWithoutNamespaceColumn();
    expect(target.isNewRecord()).toBeTruthy();
    expect(await target.arModelWithoutNamespaceColumnStateTransitions.count()).toEqual(0);

    await target.saveBang();

    expect(target.isNewRecord()).toBeFalsy();
    expect(await target.arModelWithoutNamespaceColumnStateTransitions.count()).toEqual(1);
    const stateTransition: any = await target.arModelWithoutNamespaceColumnStateTransitions.first();

    assertTransition(stateTransition, null, null, "waiting");
    expect(ARModelWithoutNamespaceColumnStateTransition.columnNames()).not.toContainEqual(
      "namespace",
    );

    await target.startBang();

    expect(target.stateName).toEqual("started");
    expect(await target.arModelWithoutNamespaceColumnStateTransitions.count()).toEqual(2);
  });

  it("transition table without event from and to columns logs the context", async () => {
    const target: any = await ARModelWithoutTransitionColumns.createBang();
    await target.startBang();

    const rows = ARModelWithoutTransitionColumnsStateTransition.where({
      ar_model_without_transition_columns_id: target.id,
    });

    expect(await rows.order("id").pluck("context")).toEqual(["waiting", "started"]);
  });

  it("transition table with some transition columns logs those", async () => {
    const target: any = await ARModelWithOnlyToColumn.createBang();
    await target.startBang();

    const rows = ARModelWithOnlyToColumnStateTransition.where({
      ar_model_with_only_to_column_id: target.id,
    });

    expect(await rows.order("id").pluck("to")).toEqual(["waiting", "started"]);
  });

  it("explicit context is not dropped when it matches an optional field", async () => {
    const target: any = new ARModelWithUnwritableContext();

    const error: any = await assertRaises(UnknownAttributeError, async () => {
      await target.saveBang();
    });

    expect(error.attribute).toEqual("to");
    expect(target.isNewRecord()).toBeTruthy();
  });

  it("transition table without transition columns logs through their writers", async () => {
    const target: any = await ARModelWithTransitionWriters.createBang();
    await target.startBang();

    const rows = ARModelWithTransitionWritersStateTransition.where({
      ar_model_with_transition_writers_id: target.id,
    });

    expect(await rows.order("id").pluck("event_name", "from_state", "to_state")).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("namespaced state machine should log namespace", async () => {
    const target: any = await ARModelWithNamespace.createBang();
    expect(target.isNewRecord()).toBeFalsy();
    expect(await target.arModelWithNamespaceFooStateTransitions.count()).toEqual(1);
    const stateTransition: any = await target.arModelWithNamespaceFooStateTransitions.first();

    expect(stateTransition.namespace).toEqual("foo");
    expect(stateTransition.from).toBeNull();
    expect(stateTransition.to).toEqual("waiting");
    expect(stateTransition.event).toBeNull();
  });

  it("namespaced state machine should not log namespace for default", async () => {
    const target: any = await ARModel.createBang();

    expect(target.isNewRecord()).toBeFalsy();
    expect(await target.arModelStateTransitions.count()).toEqual(1);
    const stateTransition: any = await target.arModelStateTransitions.first();

    expect(stateTransition.namespace).toBeNull();
    expect(stateTransition.from).toBeNull();
    expect(stateTransition.to).toEqual("waiting");
    expect(stateTransition.event).toBeNull();
  });

  it("create for should be backend active record", async () => {
    const backend = Backend.createFor(ARModelWithContextStateTransition, ARModel);

    expect(backend).toBeInstanceOf(Backend.ActiveRecord);
  });

  it("create for should create has many association", async () => {
    Backend.createFor(ARModelWithContextStateTransition, ARModel);

    expect(ARModel.reflectOnAssociation("arModelStateTransitions")!.isCollection()).toBeTruthy();
  });

  it("create for should handle models within modules", async () => {
    Backend.createFor(ARModelWithContextStateTransition, SomeModule.ARModel);

    expect(
      SomeModule.ARModel.reflectOnAssociation("arModelStateTransitions").isCollection(),
    ).toBeTruthy();
  });

  it("create for should handle state transition models within modules", async () => {
    Backend.createFor(SomeModule.ARModelStateTransition, ARModel);

    expect(ARModel.reflectOnAssociation("arModelStateTransitions")!.isCollection()).toBeTruthy();
  });

  it("single state machine created model should populate all fields", async () => {
    const target: any = await ARModelWithContext.createBang();

    expect(target.stateName).toEqual("waiting");
    await target.startBang();

    expect(target.stateName).toEqual("started");

    const lastTransition: any = await ARModelWithContextStateTransition.where({
      ar_model_with_context_id: target.id,
    }).last();

    expect(lastTransition).not.toBeNull();
    expect(lastTransition.event).toEqual("start");
    expect(lastTransition.from).toEqual("waiting");
    expect(lastTransition.to).toEqual("started");
    expect(lastTransition.context).not.toBeNull();
    expect(lastTransition.created_at.toF()).toBeWithinDelta(
      Temporal.Now.instant().epochMilliseconds / 1000,
      10,
    );
  });

  it("single state machine created model should do nothing on failed transition", async () => {
    const target: any = await ARModelWithContext.createBang();
    const initialCount = await ARModelWithContextStateTransition.count();

    expect(await target.stop()).toBeFalsy();

    expect(await ARModelWithContextStateTransition.count()).toEqual(initialCount);
  });

  it("single state machine created model should log multiple events", async () => {
    const target: any = await ARModelWithContext.createBang();
    const initialCount = await ARModelWithContextStateTransition.count();
    expect((await target.start()) && (await target.stop()) && (await target.start())).toBeTruthy();

    expect(await ARModelWithContextStateTransition.count()).toEqual(initialCount + 3);
  });

  it("single state machine new model should populate all fields", async () => {
    const target: any = new ARModelWithContext();

    expect(target.stateName).toEqual("waiting");
    await target.startBang();

    expect(target.stateName).toEqual("started");

    const lastTransition: any = await ARModelWithContextStateTransition.where({
      ar_model_with_context_id: target.id,
    }).last();

    expect(lastTransition).not.toBeNull();
    expect(lastTransition.event).toEqual("start");
    expect(lastTransition.from).toEqual("waiting");
    expect(lastTransition.to).toEqual("started");
    expect(lastTransition.context).not.toBeNull();
    expect(lastTransition.created_at.toF()).toBeWithinDelta(
      Temporal.Now.instant().epochMilliseconds / 1000,
      10,
    );
  });

  it("single state machine new model should log multiple events including first save", async () => {
    const target: any = new ARModelWithContext();
    expect((await target.start()) && (await target.stop()) && (await target.start())).toBeTruthy();

    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
      ["stop", "started", "stopped"],
      ["start", "stopped", "started"],
    ]);
  });

  it("single context logging", async () => {
    Backend.createFor(ARModelWithContextStateTransition, ARModelWithContext, {
      context: "context",
    });
    const target: any = await ARModelWithContext.createBang();

    await target.startBang();
    const lastTransition: any = await ARModelWithContextStateTransition.where({
      ar_model_with_context_id: target.id,
    }).last();

    expect(lastTransition.context).toEqual(target.context());
  });

  it("multiple context logging", async () => {
    Backend.createFor(ARModelWithMultipleContextStateTransition, ARModelWithMultipleContext, {
      context: ["context", "secondContext", "contextWithArgs"],
    });
    const target: any = await ARModelWithMultipleContext.createBang();

    await target.startBang();
    const lastTransition: any = await ARModelWithMultipleContextStateTransition.where({
      ar_model_with_multiple_context_id: target.id,
    }).last();

    expect(lastTransition.context).toEqual(target.context());
    expect(lastTransition.second_context).toEqual(target.secondContext());
  });

  it("multiple context logging with arguments", async () => {
    Backend.createFor(ARModelWithMultipleContextStateTransition, ARModelWithMultipleContext, {
      context: ["context", "secondContext", "contextWithArgs"],
    });
    const target: any = await ARModelWithMultipleContext.createBang();

    await target.startBang("one", "two", "three", "for", { id: 1 });
    const lastTransition: any = await ARModelWithMultipleContextStateTransition.where({
      ar_model_with_multiple_context_id: target.id,
    }).last();

    expect(lastTransition.context_with_args).toEqual("1");
  });

  it("multiple state machines should log for affected machine", async () => {
    const target: any = await ARModelWithMultipleStateMachines.createBang();
    const initialCount = await ARModelWithMultipleStateMachinesFirstTransition.count();
    await target.beginFirstBang();

    expect(await ARModelWithMultipleStateMachinesFirstTransition.count()).toEqual(initialCount + 1);
  });

  it("multiple state machines should not log for unaffected machine", async () => {
    const target: any = await ARModelWithMultipleStateMachines.createBang();
    const initialCount = await ARModelWithMultipleStateMachinesSecondTransition.count();
    await target.beginFirstBang();

    expect(await ARModelWithMultipleStateMachinesSecondTransition.count()).toEqual(initialCount);
  });

  it("with initial state should log transition", async () => {
    const targetClass = ARModelWithMultipleStateMachines;
    const stateTransitionClass = ARModelWithMultipleStateMachinesFirstTransition;
    const initialCount = await stateTransitionClass.count();
    await targetClass.createBang();

    expect(await stateTransitionClass.count()).toEqual(initialCount + 1);
  });

  it("with initial state should only set to state for initial transition", async () => {
    const targetClass = ARModelWithMultipleStateMachines;
    const stateTransitionClass = ARModelWithMultipleStateMachinesFirstTransition;
    await targetClass.createBang();
    const initialTransition: any = await stateTransitionClass.last();

    expect(initialTransition.event).toBeNull();
    expect(initialTransition.from).toBeNull();
    expect(initialTransition.to).toEqual("beginning");
    expect(initialTransition.created_at.toF()).toBeWithinDelta(
      Temporal.Now.instant().epochMilliseconds / 1000,
      10,
    );
  });

  it("without initial state should not log on create", async () => {
    const targetClass = ARModelWithMultipleStateMachines;
    const stateTransitionClass = ARModelWithMultipleStateMachinesSecondTransition;
    const initialCount = await stateTransitionClass.count();
    await targetClass.createBang();

    expect(await stateTransitionClass.count()).toEqual(initialCount);
  });

  it("without initial state should log first event", async () => {
    const targetClass = ARModelWithMultipleStateMachines;
    const stateTransitionClass = ARModelWithMultipleStateMachinesSecondTransition;
    const initialCount = await stateTransitionClass.count();
    await (await targetClass.create()).beginSecondBang();

    expect(await stateTransitionClass.count()).toEqual(initialCount + 1);
  });

  it("without initial state should not set from state on first transition", async () => {
    const targetClass = ARModelWithMultipleStateMachines;
    const stateTransitionClass = ARModelWithMultipleStateMachinesSecondTransition;
    await (await targetClass.create()).beginSecondBang();
    const firstTransition: any = await stateTransitionClass.last();

    expect(firstTransition.event).toEqual("begin_second");
    expect(firstTransition.from).toBeNull();
    expect(firstTransition.to).toEqual("beginning_second");
    expect(firstTransition.created_at.toF()).toBeWithinDelta(
      Temporal.Now.instant().epochMilliseconds / 1000,
      10,
    );
  });

  it("action nil state machine transition before save", async () => {
    const targetClass = ARModelWithMultipleStateMachines;
    const initialCount = await ARModelWithMultipleStateMachinesThirdTransition.count();
    const machine: any = new targetClass();
    await machine.beginThird();
    await machine.saveBang();

    expect(await ARModelWithMultipleStateMachinesThirdTransition.count()).toEqual(initialCount + 1);
  });

  it("action nil state machine queue transitions before save", async () => {
    const targetClass = ARModelWithMultipleStateMachines;
    const initialCount = await ARModelWithMultipleStateMachinesThirdTransition.count();
    const machine: any = new targetClass();
    await machine.beginThird();
    await machine.endThird();
    await machine.saveBang();

    expect(await ARModelWithMultipleStateMachinesThirdTransition.count()).toEqual(initialCount + 2);
    expect(await auditRows(machine, ARModelWithMultipleStateMachinesFirstTransition)).toEqual([
      [null, null, "beginning"],
    ]);
    expect(await auditRows(machine, ARModelWithMultipleStateMachinesThirdTransition)).toEqual([
      ["begin_third", null, "beginning_third"],
      ["end_third", "beginning_third", "done_third"],
    ]);
  });

  it("sti resolve class name", async () => {
    const m: any = await ARModelDescendant.createBang();
    const initialCount = await ARModelStateTransition.count();
    await m.startBang();
    expect(await ARModelStateTransition.count()).toEqual(initialCount + 1);
    const transition: any = await ARModelStateTransition.last();

    expect(transition.event).toEqual("start");
    expect(transition.from).toEqual("waiting");
    expect(transition.to).toEqual("started");
  });

  it("sti resolve class name on own state machine", async () => {
    const m: any = await ARModelDescendantWithOwnStateMachines.createBang();

    expect(m.state).toEqual("new");
    await m.completeBang();

    expect(m.state).toEqual("completed");
    expect(
      await ARModelStateTransition.where({ ar_model_id: m.id })
        .order("id")
        .pluck("event", "from", "to"),
    ).toEqual([
      [null, null, "new"],
      ["complete", "new", "completed"],
    ]);
  });

  it("sti descendant sharing the parent machine logs once", async () => {
    const m: any = new ARModelDescendant();
    await m.startBang();

    expect(
      await ARModelStateTransition.where({ ar_model_id: m.id })
        .order("id")
        .pluck("event", "from", "to"),
    ).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("dup of new record does not share held transitions", async () => {
    const original: any = new ARModelWithMultipleStateMachines();
    await original.beginThird();
    const copy: any = original.dup();
    await copy.saveBang();
    await original.saveBang();

    expect(await auditRows(original, ARModelWithMultipleStateMachinesThirdTransition)).toEqual([
      ["begin_third", null, "beginning_third"],
    ]);
    expect(await auditRows(copy, ARModelWithMultipleStateMachinesThirdTransition)).toHaveLength(0);
  });

  it("new record with held transitions can be marshaled", async () => {
    const target: any = new ARModelWithMultipleStateMachines();
    await target.beginThird();

    expect(Marshal.load(Marshal.dump(target))).toBeInstanceOf(ARModelWithMultipleStateMachines);
  });

  it("context is resolved at save time not at new time", async () => {
    const target: any = new ARModelWithContextBasedOnOtherField({
      other_field: "initial_other_field_value",
    });
    expect(target.isNewRecord()).toBeTruthy();
    expect(await target.arModelWithContextBasedOnOtherFieldStateTransitions.count()).toEqual(0);

    target.other_field = "real_other_field_value";
    await target.saveBang();

    const lastTransition: any = await ARModelWithContextBasedOnOtherFieldStateTransition.where({
      ar_model_with_context_based_on_other_field_id: target.id,
    }).last();

    expect(lastTransition).not.toBeNull();
    expect(lastTransition.context).toEqual("real_other_field_value");
    expect(lastTransition.context).not.toEqual("initial_other_field_value");
  });

  it("conditional audit trail skips initial transition when condition false", async () => {
    const target: any = await ARModelConditionalAuditTrail.createBang();

    expect(await target.arModelConditionalAuditTrailStateTransitions.count()).toEqual(0);
  });

  it("conditional audit trail skips transition when condition false", async () => {
    const target: any = await ARModelConditionalAuditTrail.createBang();
    await target.startBang();

    expect(target.state).toEqual("started");
    expect(await target.arModelConditionalAuditTrailStateTransitions.count()).toEqual(0);
  });

  it("conditional audit trail logs transition when condition becomes true", async () => {
    const target: any = await ARModelConditionalAuditTrail.createBang();
    await target.startBang();
    await target.stopBang();

    expect(target.state).toEqual("stopped");
    expect(await target.arModelConditionalAuditTrailStateTransitions.count()).toEqual(1);
    const lastTransition: any = await target.arModelConditionalAuditTrailStateTransitions.last();

    expect(lastTransition.event).toEqual("stop");
    expect(lastTransition.from).toEqual("started");
    expect(lastTransition.to).toEqual("stopped");
  });

  it("invalid audit record fails and rolls back the transition", async () => {
    const target: any = await ARModelWithValidatedContext.createBang();

    const error: any = await assertRaises(RecordNotAudited, async () => {
      await target.start();
    });
    expect(error.record).toBe(target);
    expect(error.auditRecord.errors.get("context")).toContainEqual("can't be blank");
    expect(target.state).toEqual("waiting");
    expect(target.errors.get("arModelWithValidatedContextStateTransitions")).not.toHaveLength(0);
    await assertRaises(RecordNotAudited, async () => {
      await target.startBang();
    });

    expect((await target.reload()).state).toEqual("waiting");
    expect(
      await ARModelWithValidatedContextStateTransition.where({
        ar_model_with_validated_context_id: target.id,
      }).count(),
    ).toEqual(0);

    target.context = "Some context";
    await target.startBang();

    expect((await target.reload()).state).toEqual("started");
    const rows = ARModelWithValidatedContextStateTransition.where({
      ar_model_with_validated_context_id: target.id,
    });

    expect(await rows.order("id").pluck("event", "from", "to", "context")).toEqual([
      ["start", "waiting", "started", "Some context"],
    ]);
  });

  it("invalid audit record without the action fails the save that writes it", async () => {
    const target: any = await ARModelWithValidatedContext.createBang();

    expect(await target.start(false)).toBeTruthy();
    await assertRaises(RecordNotAudited, async () => {
      await target.save();
    });

    expect((await target.reload()).state).toEqual("waiting");
    expect(
      await ARModelWithValidatedContextStateTransition.where({
        ar_model_with_validated_context_id: target.id,
      }).count(),
    ).toEqual(0);
  });

  it("retried create logs the initial transition once", async () => {
    const target: any = new ARModelAbortingFirstCreate({ other_field: "aborted_attempt" });
    target.abortCreate = true;

    expect(await target.save()).toBeFalsy();

    target.other_field = "successful_attempt";

    expect(await target.save()).toBeTruthy();

    const transitions = ARModelAbortingFirstCreateStateTransition.where({
      ar_model_aborting_first_create_id: target.id,
    });

    expect(await transitions.count()).toEqual(1);
    assertTransition(await transitions.first(), null, null, "waiting");
    expect((await transitions.first())!.context).toEqual("successful_attempt");
  });

  it("polymorphic creates polymorphic state transitions", async () => {
    const m1: any = await ARFirstModelWithPolymorphicStateTransition.createBang();
    const m2: any = await ARSecondModelWithPolymorphicStateTransition.createBang();
    await m2.startBang();
    await m2.finishBang();

    expect(await m1.arResourceStateTransitions.count()).toEqual(1);
    expect(await m2.arResourceStateTransitions.count()).toEqual(3);
    expect(await ARResourceStateTransition.count()).toEqual(4);
  });

  it("event on new record logs the initial state then the event", async () => {
    const target: any = new ARModel();
    await target.startBang();

    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("state event on create logs the initial state then the event", async () => {
    const target: any = await ARModel.createBang({ stateEvent: "start" });

    expect(target.state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("state event validated before create logs the initial state then the event", async () => {
    const target: any = new ARModel({ stateEvent: "start" });

    expect(await target.isValid()).toBeTruthy();
    await target.saveBang();

    expect(target.state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("action less events on new record log the initial state then each event", async () => {
    const target: any = new ARModelWithMultipleStateMachines();
    await target.beginFirst(false);
    await target.saveBang();

    expect(target.first).toEqual("end");
    expect(await auditRows(target, ARModelWithMultipleStateMachinesFirstTransition)).toEqual([
      [null, null, "beginning"],
      ["begin_first", "beginning", "end"],
    ]);
  });

  it("branch after halt does not skip the audit", async () => {
    const target: any = await ARModelHaltingCallbacks.createBang();

    expect(await target.branchAfterHalt()).toBeTruthy();

    expect((await target.reload()).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["branch_after_halt", "waiting", "started"],
    ]);
  });

  it("machine after halt declared before audit trail does not skip the audit", async () => {
    const target: any = await ARModelHaltingCallbacks.createBang();

    expect(await target.machineAfterHalt()).toBeTruthy();

    expect((await target.reload()).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["machine_after_halt", "waiting", "started"],
    ]);
  });

  it("inner around halting after yield does not skip the audit", async () => {
    const target: any = await ARModelHaltingCallbacks.createBang();

    expect(await target.aroundHalt()).toBeTruthy();

    expect((await target.reload()).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["around_halt", "waiting", "started"],
    ]);
  });

  it("inner around halting after yield does not skip the audit without the action", async () => {
    const target: any = await ARModelHaltingCallbacks.createBang();

    expect(await target.aroundHalt(false)).toBeTruthy();
    expect(target.state).toEqual("started");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);

    await target.saveBang();

    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["around_halt", "waiting", "started"],
    ]);
  });

  it("after halt on new record does not skip the audit", async () => {
    const target: any = new ARModelHaltingCallbacks();

    expect(await target.branchAfterHalt()).toBeTruthy();

    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["branch_after_halt", "waiting", "started"],
    ]);
  });

  it("transition generated mid create logs its machine initial state then the event", async () => {
    const target: any = new ARModelDeferred();
    await target.startBang();

    expect([target.state, target.phase]).toEqual(["started", "final"]);
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
    expect(await auditRows(target, ARModelDeferredPhaseTransition)).toEqual([
      [null, null, "draft"],
      ["advance", "draft", "final"],
    ]);
  });

  it("transition generated mid save is logged", async () => {
    const target: any = await ARModelDeferred.createBang();
    await target.startBang();

    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
    expect(await auditRows(target, ARModelDeferredPhaseTransition)).toEqual([
      [null, null, "draft"],
      ["advance", "draft", "final"],
    ]);
  });

  it("around raising after yield without the action still logs on save", async () => {
    const target: any = new ARModelHaltingCallbacks();

    await assertRaises(ArgumentError, async () => {
      await target.aroundRaise(false);
    });
    expect(target.state).toEqual("started");

    await target.saveBang();

    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["around_raise", "waiting", "started"],
    ]);
  });

  it("around raising after yield without the action on persisted record logs on save", async () => {
    const target: any = await ARModelHaltingCallbacks.createBang();

    await assertRaises(ArgumentError, async () => {
      await target.aroundRaise(false);
    });
    await target.saveBang();

    expect((await target.reload()).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["around_raise", "waiting", "started"],
    ]);
  });

  it("transition rolled back with an outer transaction is logged by the save that writes it", async () => {
    const target: any = await ARModel.createBang();
    await ARModel.transaction(async () => {
      await target.startBang();
      throw new Rollback();
    });

    expect((await ARModel.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);

    await target.saveBang();

    expect((await target.reload()).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("failed audit write rolls back an enclosing transaction", async () => {
    const target: any = await ARModelWithValidatedContext.createBang();

    await assertRaises(RecordNotAudited, async () => {
      await ARModelWithValidatedContext.transaction(async () => {
        await target.start();
      });
    });

    expect(target.state).toEqual("waiting");
    expect((await ARModelWithValidatedContext.find(target.id)).state).toEqual("waiting");
    expect(
      await ARModelWithValidatedContextStateTransition.where({
        ar_model_with_validated_context_id: target.id,
      }).count(),
    ).toEqual(0);
  });

  it("failed audit write on create rolls back an enclosing transaction", async () => {
    const target: any = new ARModelWithValidatedInitialContext();
    const existing = await ARModelWithValidatedInitialContext.count();

    await assertRaises(RecordNotAudited, async () => {
      await ARModelWithValidatedInitialContext.transaction(async () => {
        await target.save();
      });
    });

    expect(target.isNewRecord()).toBeTruthy();
    expect(await ARModelWithValidatedInitialContext.count()).toEqual(existing);
  });

  it("context raising record invalid rolls back an enclosing transaction", async () => {
    const target: any = await ARModelRaisingContext.createBang();
    target.contextError = RecordInvalid;

    const error: any = await assertRaises(RecordNotAudited, async () => {
      await ARModelRaisingContext.transaction(async () => {
        await target.start();
      });
    });

    expect(error.record).toBe(target);
    expect(error.auditRecord).toBeNull();
    expect(error.cause).toBeInstanceOf(RecordInvalid);
    expect(target.errors.get("arModelRaisingContextStateTransitions")).not.toHaveLength(0);
    expect((await ARModelRaisingContext.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);
  });

  it("context raising rollback rolls back an enclosing transaction", async () => {
    const target: any = await ARModelRaisingContext.createBang();
    target.contextError = Rollback;

    const error: any = await assertRaises(RecordNotAudited, async () => {
      await ARModelRaisingContext.transaction(async () => {
        await target.start();
      });
    });

    expect(error.auditRecord).toBeNull();
    expect(error.cause).toBeInstanceOf(Rollback);
    expect(target.errors.get("arModelRaisingContextStateTransitions")).not.toHaveLength(0);
    expect((await ARModelRaisingContext.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);
  });

  it("context raising without an enclosing transaction fails the event", async () => {
    const target: any = await ARModelRaisingContext.createBang();
    target.contextError = RecordInvalid;

    await assertRaises(RecordNotAudited, async () => {
      await target.start();
    });

    expect((await ARModelRaisingContext.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);
  });

  it("context raising record invalid on create rolls back an enclosing transaction", async () => {
    const target: any = new ARModelRaisingContext({ contextError: RecordInvalid });
    const existing = await ARModelRaisingContext.count();

    await assertRaises(RecordNotAudited, async () => {
      await ARModelRaisingContext.transaction(async () => {
        await target.save();
      });
    });

    expect(target.isNewRecord()).toBeTruthy();
    expect(await ARModelRaisingContext.count()).toEqual(existing);
  });

  it("context raising rollback on create rolls back an enclosing transaction", async () => {
    const target: any = new ARModelRaisingContext({ contextError: Rollback });
    const existing = await ARModelRaisingContext.count();

    await assertRaises(RecordNotAudited, async () => {
      await ARModelRaisingContext.transaction(async () => {
        await target.save();
      });
    });

    expect(target.isNewRecord()).toBeTruthy();
    expect(await ARModelRaisingContext.count()).toEqual(existing);
  });

  it("nested event in a before callback keeps the outer transition", async () => {
    const target: any = await ARModelNestedEvent.createBang();
    await target.startBang();

    expect((await target.reload()).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["wait", "waiting", "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("savepoint rollback does not rewrite rows that survived", async () => {
    const target: any = await ARModel.createBang();
    await ARModel.transaction(async () => {
      await target.startBang();
      await ARModel.transaction(
        async () => {
          await target.stopBang();
          throw new Rollback();
        },
        { requiresNew: true },
      );
    });
    await target.saveBang();

    expect((await ARModel.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("reload discards unsaved transitions", async () => {
    const target: any = await ARModel.createBang();
    await target.start(false);
    await target.reload();
    await target.saveBang();

    expect((await target.reload()).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);
  });

  it("machines sharing an audit class write rows in transition order", async () => {
    const target: any = await ARModelShared.createBang();
    await target.advance();
    await target.startBang();

    expect(await auditRows(target, ARModelSharedAuditTransition)).toEqual([
      ["advance", "draft", "final"],
      ["start", "waiting", "started"],
    ]);
  });

  it("rows written inside a non joinable transaction survive its rollback", async () => {
    const target: any = await ARModel.createBang();
    await ARModel.transaction(
      async () => {
        await target.startBang();
        throw new Rollback();
      },
      { joinable: false },
    );

    expect((await ARModel.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);

    target.attributeWillChangeBang("state");
    await target.saveBang();

    expect((await ARModel.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("clone shares the journal with the record it shares attributes with", async () => {
    const target: any = await ARModel.createBang();
    const copy: any = target.clone();
    await copy.start(false);
    await target.saveBang();

    expect((await ARModel.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("failed attempts do not accumulate in the journal", async () => {
    const target: any = await ARModelWithValidatedContext.createBang();

    for (let i = 0; i < 3; i += 1)
      await assertRaises(RecordNotAudited, async () => {
        await target.start();
      });

    expect(Journal.of(target).entries.length).toBeLessThanOrEqual(1);

    target.context = "Some context";
    await target.startBang();

    expect(Journal.of(target).entries).toHaveLength(0);
  });

  it("audit trail declared on a subclass before its parent logs once", async () => {
    const target: any = await ARLateChild.createBang();
    await target.startBang();

    expect(
      await ARLateParentStateTransition.where({ ar_late_parent_id: target.id })
        .order("id")
        .pluck("event", "from", "to"),
    ).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("database constraint violation raises record not audited", async () => {
    const target: any = await ARModelWithRequiredContext.createBang();

    const error: any = await assertRaises(RecordNotAudited, async () => {
      await target.start();
    });
    expect(error.cause).toBeInstanceOf(StatementInvalid);
    expect(error.record).toBe(target);
    expect(target.state).toEqual("waiting");
    expect((await ARModelWithRequiredContext.find(target.id)).state).toEqual("waiting");
  });

  it("clone of a loaded record shares its journal", async () => {
    const target: any = await ARModel.find((await ARModel.createBang()).id);
    const copy: any = target.clone();
    await copy.start(false);
    await target.saveBang();

    expect((await ARModel.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("reloading a clone keeps the journal of the other", async () => {
    const target: any = await ARModel.createBang();
    const copy: any = target.clone();
    await target.start(false);
    await copy.reload();
    await target.saveBang();

    expect((await ARModel.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("dup transitioning during its initialization keeps its own journal", async () => {
    const target: any = await ARModelDupInit.createBang();
    let copy: any;
    try {
      ARModelDupInit.startOnInitialize = true;
      copy = target.dup();
      await ARModelDupInit.starting;
    } finally {
      ARModelDupInit.startOnInitialize = false;
    }
    await target.saveBang();
    await copy.saveBang();

    expect((await ARModelDupInit.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);
    expect(await auditRows(copy)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("rows committed by a non joinable transaction leave the journal", async () => {
    const target: any = await ARModel.createBang();
    await ARModel.transaction(
      async () => {
        await target.startBang();
      },
      { joinable: false },
    );
    await target.stop(false);

    expect(Journal.of(target).entries.map((entry) => entry.transition.event)).toEqual(["stop"]);
  });

  it("transition whose before callback raises leaves the journal", async () => {
    const target: any = await ARModelRaisingBefore.createBang();

    await assertRaises(ArgumentError, async () => {
      await target.explode();
    });
    expect(Journal.of(target).entries).toHaveLength(0);
  });

  it("rescued raise in a nested event keeps the outer transition", async () => {
    const target: any = await ARModelRaisingBefore.createBang();
    await target.startBang();

    expect((await target.reload()).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
    expect(Journal.of(target).entries).toHaveLength(0);
  });

  it("clone stops sharing pending transitions once the other saves", async () => {
    const target: any = await ARModel.createBang();
    const copy: any = target.clone();
    await target.startBang();
    await copy.stop(false);
    await target.saveBang();

    expect((await ARModel.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);

    await copy.saveBang();

    expect((await ARModel.find(target.id)).state).toEqual("stopped");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
      ["stop", "started", "stopped"],
    ]);
  });

  it("becomes shares pending transitions", async () => {
    const target: any = await ARModel.createBang();
    const cast: any = target.becomes(ARModelDescendant);
    await cast.start(false);
    await target.saveBang();

    expect((await ARModel.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("reload adopts transitions made while finding the fresh record", async () => {
    const target: any = await ARModelStartOnFind.createBang();
    try {
      ARModelStartOnFind.startOnFind = true;
      await target.reload();
      await ARModelStartOnFind.starting;
    } finally {
      ARModelStartOnFind.startOnFind = false;
    }

    expect(target.state).toEqual("started");
    await target.saveBang();

    expect((await ARModelStartOnFind.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  for (const event of [
    "start_with_lock",
    "start_lock_around",
    "start_lock_before",
    "start_with_lock_before",
  ]) {
    it(`${event.replaceAll("_", " ")} reloading the record mid transition keeps it audited`, async () => {
      const target: any = await ARModelLocking.createBang();
      await target[`${camelize(event, false)}Bang`]();

      expect((await ARModelLocking.find(target.id)).state).toEqual("started");
      expect(await auditRows(target)).toEqual([
        [null, null, "waiting"],
        [event, "waiting", "started"],
      ]);
    });
  }

  it("reload drops completed unsaved transitions but not running ones", async () => {
    const target: any = await ARModelLocking.createBang();
    await target.startLockBefore(false);
    await target.reload();
    await target.saveBang();

    expect((await ARModelLocking.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);
  });

  it("transition after the create is written by the next save", async () => {
    const target: any = new ARModelLateStart({ startAfterCreate: true });
    await target.saveBang();

    expect(target.state).toEqual("started");
    expect((await ARModelLateStart.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);

    await target.saveBang();

    expect((await ARModelLateStart.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("transition in an earlier after save is written by the next save", async () => {
    const target: any = await ARModelLateStart.createBang();
    try {
      ARModelLateStart.startAfterSave = true;
      await target.saveBang();
    } finally {
      ARModelLateStart.startAfterSave = false;
    }

    expect((await ARModelLateStart.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);

    await target.saveBang();

    expect((await ARModelLateStart.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("reload in an earlier after save keeps the saved transition", async () => {
    const target: any = await ARModelReloadAfterSave.createBang();
    await target.startBang();

    expect((await ARModelReloadAfterSave.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("reload in an earlier after create keeps the initial state and the event", async () => {
    const target: any = new ARModelReloadAfterCreate();
    await target.startBang();

    expect((await ARModelReloadAfterCreate.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("rolled back nested save does not cost the outer save its rows", async () => {
    const target: any = await ARModelNestedSavepointSave.createBang();
    target.nestOnce = true;
    await target.startBang();

    expect((await ARModelNestedSavepointSave.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  for (const model of [ARModelReloadAfterAudit, ARModelReloadAfterSave]) {
    it(`${underscore(model.name).replaceAll("_", " ")} reload keeps rows an enclosing rollback takes`, async () => {
      const target: any = await model.createBang();
      await model.transaction(async () => {
        await target.startBang();
        throw new Rollback();
      });

      expect((await model.find(target.id)).state).toEqual("waiting");
      expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);

      await target.saveBang();

      expect((await model.find(target.id)).state).toEqual(target.state);
      const expected: unknown[][] = [
        [null, null, "waiting"],
        ...(target.state === "started" ? [["start", "waiting", "started"]] : []),
      ];

      expect(await auditRows(target)).toEqual(expected);
    });
  }

  it("reload after audit without an enclosing transaction settles the journal", async () => {
    const target: any = await ARModelReloadAfterAudit.createBang();
    await target.startBang();

    expect((await ARModelReloadAfterAudit.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
    expect(Journal.of(target).entries).toHaveLength(0);
  });

  it("reload after audit inside a rolled back savepoint keeps the trail consistent", async () => {
    const target: any = await ARModelReloadAfterAudit.createBang();
    await ARModelReloadAfterAudit.transaction(async () => {
      await target.startBang();
      await ARModelReloadAfterAudit.transaction(
        async () => {
          await target.stopBang();
          throw new Rollback();
        },
        { requiresNew: true },
      );
    });
    await target.saveBang();

    expect((await ARModelReloadAfterAudit.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("reload after a rolled back nested save keeps the rewritten row tracked", async () => {
    const target: any = await ARModelNestedThenReload.createBang();
    target.nestOnce = true;
    await ARModelNestedThenReload.transaction(async () => {
      await target.startBang();
      throw new Rollback();
    });

    expect((await ARModelNestedThenReload.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);

    await target.saveBang();

    expect((await ARModelNestedThenReload.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("reload after a rolled back nested save without an enclosing transaction", async () => {
    const target: any = await ARModelNestedThenReload.createBang();
    target.nestOnce = true;
    await target.startBang();

    expect((await ARModelNestedThenReload.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
    expect(Journal.of(target).entries).toHaveLength(0);
  });

  it("rolled back destroy keeps a pending transition", async () => {
    const target: any = await ARModelWithContext.createBang();
    await target.start(false);
    await ARModelWithContext.transaction(async () => {
      await target.destroyBang();
      throw new Rollback();
    });
    await target.saveBang();

    expect((await ARModelWithContext.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("rolled back destroy keeps tracking a row written in its transaction", async () => {
    const target: any = await ARModelWithContext.createBang();
    await ARModelWithContext.transaction(async () => {
      await target.startBang();
      await target.destroyBang();
      throw new Rollback();
    });

    expect((await ARModelWithContext.find(target.id)).state).toEqual("waiting");
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);

    await target.saveBang();

    expect((await ARModelWithContext.find(target.id)).state).toEqual("started");
    expect(await auditRows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("save inside a refused loopback logs nothing", async () => {
    const target: any = await ARModelNestedSave.createBang();

    expect(await target.wait()).toBeFalsy();
    expect(await auditRows(target)).toHaveLength(0);
  });

  it("loaded audit association reads the new rows", async () => {
    const target: any = await ARModel.createBang();

    const loadedRows = async () =>
      (await target.arModelStateTransitions).map((row: any) => [row.event, row.from, row.to]);

    expect(await loadedRows()).toEqual([[null, null, "waiting"]]);

    await target.startBang();

    expect(await loadedRows()).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
    ]);
  });

  it("failed initial audit write is recovered by a later save", async () => {
    const target: any = new ARModelWithValidatedInitialContext();

    await assertRaises(RecordNotAudited, async () => {
      await target.save();
    });
    expect(target.isNewRecord()).toBeTruthy();
    expect(
      target.errors.get("arModelWithValidatedInitialContextStateTransitions"),
    ).not.toHaveLength(0);
    expect(await ARModelWithValidatedInitialContextStateTransition.count()).toEqual(0);

    target.context = "Some context";

    expect(await target.save()).toBeTruthy();
    const rows = ARModelWithValidatedInitialContextStateTransition.where({
      ar_model_with_validated_initial_context_id: target.id,
    });

    expect(await rows.order("id").pluck("event", "from", "to", "context")).toEqual([
      [null, null, "waiting", "Some context"],
    ]);
  });

  it("retried create rechecks the if condition", async () => {
    const target: any = new ARModelConditionalRetry();
    target.abortCreate = true;
    target.logTransitions = true;

    expect(await target.save()).toBeFalsy();

    target.logTransitions = false;

    expect(await target.save()).toBeTruthy();
    expect(await auditRows(target)).toHaveLength(0);
  });

  it("retried create logs the initial transition after a false if condition", async () => {
    const target: any = new ARModelConditionalRetry();
    target.abortCreate = true;

    expect(await target.save()).toBeFalsy();

    target.logTransitions = true;

    expect(await target.save()).toBeTruthy();
    expect(await auditRows(target)).toEqual([[null, null, "waiting"]]);
  });

  it("retried create after resetting the audit association logs the initial transition", async () => {
    const target: any = new ARModelAbortingFirstCreate({ other_field: "aborted_attempt" });
    target.abortCreate = true;

    expect(await target.save()).toBeFalsy();

    target.association("arModelAbortingFirstCreateStateTransitions").reset();
    target.other_field = "successful_attempt";

    expect(await target.save()).toBeTruthy();
    const rows = ARModelAbortingFirstCreateStateTransition.where({
      ar_model_aborting_first_create_id: target.id,
    });

    expect(await rows.order("id").pluck("event", "from", "to", "context")).toEqual([
      [null, null, "waiting", "successful_attempt"],
    ]);
  });
});

async function auditRows(target: any, transitionClass: any = null): Promise<unknown[][]> {
  const name = rbModName(target.constructor)!;
  transitionClass ??= constantize(`${name}StateTransition`);
  return transitionClass
    .where({ [foreignKey(name)]: target.id })
    .order("id")
    .pluck("event", "from", "to");
}

function assertTransition(
  stateTransition: any,
  event: string | null,
  from: string | null,
  to: string,
): void {
  if (event === null) expect(stateTransition.event).toBeNull();
  else expect(stateTransition.event).toEqual(event);

  if (from === null) expect(stateTransition.from).toBeNull();
  else expect(stateTransition.from).toEqual(from);

  expect(stateTransition.to).toEqual(to);
}
