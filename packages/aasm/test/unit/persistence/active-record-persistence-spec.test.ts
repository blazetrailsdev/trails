/* eslint-disable @typescript-eslint/no-explicit-any */
import { RecordInvalid, Relation, Rollback } from "@blazetrails/activerecord";
import { Time } from "@blazetrails/date";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  InvalidTransition,
  NoDirectAssignmentError,
  StateMachineStore,
} from "../../../lib/aasm.js";
import { ActiveRecordCallback } from "../../models/active-record/active-record-callback.js";
import { BasicActiveRecordTwoStateMachinesExample } from "../../models/active-record/basic-active-record-two-state-machines-example.js";
import { DerivateNewDsl } from "../../models/active-record/derivate-new-dsl.js";
import { Gate } from "../../models/active-record/gate.js";
import { InstanceLevelSkipValidationExample } from "../../models/active-record/instance-level-skip-validation-example.js";
import { InvalidPersistor } from "../../models/active-record/invalid-persistor.js";
import { NoDirectAssignment } from "../../models/active-record/no-direct-assignment.js";
import { NoScope } from "../../models/active-record/no-scope.js";
import { ReadmeJob } from "../../models/active-record/readme-job.js";
import { SilentPersistor } from "../../models/active-record/silent-persistor.js";
import {
  SimpleNewDsl,
  ImplementedAbstractClassDsl,
} from "../../models/active-record/simple-new-dsl.js";
import { Thief } from "../../models/active-record/thief.js";
import { TimestampExample } from "../../models/active-record/timestamp-example.js";
import {
  Transactor,
  NoLockTransactor,
  LockTransactor,
  LockNoWaitTransactor,
  NoTransactor,
} from "../../models/active-record/transactor.js";
import { Validator } from "../../models/active-record/validator.js";
import { WithEnum } from "../../models/active-record/with-enum.js";
import { WithEnumWithoutColumn } from "../../models/active-record/with-enum-without-column.js";
import { WithFalseEnum } from "../../models/active-record/with-false-enum.js";
import { WithTrueEnum } from "../../models/active-record/with-true-enum.js";
import { Worker } from "../../models/active-record/worker.js";
import { double } from "../../support/double.js";
import { useTranslations } from "../../support/locales.js";
import { names } from "../../support/names.js";
import "../../support/receive.js";
import { loadSchema } from "../../support/schema.js";
import { statics } from "../../support/statics.js";
import "../../test-helper.js";

loadSchema(
  ActiveRecordCallback,
  BasicActiveRecordTwoStateMachinesExample,
  DerivateNewDsl,
  Gate,
  InstanceLevelSkipValidationExample,
  InvalidPersistor,
  NoDirectAssignment,
  NoScope,
  ReadmeJob,
  SilentPersistor,
  SimpleNewDsl,
  ImplementedAbstractClassDsl,
  Thief,
  TimestampExample,
  Transactor,
  NoLockTransactor,
  LockTransactor,
  LockNoWaitTransactor,
  NoTransactor,
  Validator,
  WithEnum,
  WithEnumWithoutColumn,
  WithFalseEnum,
  WithTrueEnum,
  Worker,
);
useTranslations("en");

describe("instance methods", () => {
  let gate: any;

  beforeEach(() => {
    gate = new Gate();
  });

  function attributeName(klass: any, name: string): void {
    const base = klass.aasm();
    const { attributeName } = base;
    base.attributeName = () => name;
    restores.push(() => {
      base.attributeName = attributeName;
    });
  }

  const restores: (() => void)[] = [];

  afterEach(() => {
    for (const restore of restores.splice(0)) restore();
  });

  it("should respond to aasm persistence methods", () => {
    expect(rbObjRespondTo(gate, "aasmReadState")).toBe(true);
    expect(rbObjRespondTo(gate, "aasmWriteState")).toBe(true);
    expect(rbObjRespondTo(gate, "aasmWriteStateWithoutPersistence")).toBe(true);
  });

  describe("aasm_column_looks_like_enum", () => {
    const columnName = "value";

    function useColumn(type: string): void {
      beforeEach(() => {
        attributeName(Gate, columnName);
        const { columnsHash } = Gate;
        (Gate as any).columnsHash = () => ({ [columnName]: { type } });
        restores.push(() => {
          (Gate as any).columnsHash = columnsHash;
        });
      });
    }

    describe("when AASM column has integer type", () => {
      useColumn("integer");

      it("returns true", () => {
        expect(gate.aasmColumnLooksLikeEnum()).toBeTruthy();
      });
    });

    describe("when AASM column has string type", () => {
      useColumn("string");

      it("returns false", () => {
        expect(gate.aasmColumnLooksLikeEnum()).toBeFalsy();
      });
    });
  });

  describe("aasm_guess_enum_method", () => {
    beforeEach(() => {
      attributeName(Gate, "value");
    });

    it("pluralizes AASM column name", () => {
      expect(gate.aasmGuessEnumMethod()).toBe("values");
    });
  });

  describe("aasm_enum", () => {
    describe("when AASM enum setting contains an explicit enum method name", () => {
      it("returns whatever value was set in AASM config", () => {
        expect(new WithEnum().aasmEnum()).toBe("test");
      });
    });

    describe("when AASM enum setting is simply set to true", () => {
      it("infers enum method name from pluralized column name", () => {
        attributeName(WithTrueEnum, "value");
        const withTrueEnum = new WithTrueEnum();
        expect(withTrueEnum.aasmEnum()).toBe("values");
      });
    });

    describe("when AASM enum setting is explicitly disabled", () => {
      it("returns nil", () => {
        expect(new WithFalseEnum().aasmEnum()).toBeNull();
      });
    });

    describe("when AASM enum setting is not enabled", () => {
      beforeEach(() => {
        attributeName(Gate, "value");
      });

      describe("when AASM column looks like enum", () => {
        beforeEach(() => {
          gate.aasmColumnLooksLikeEnum = () => true;
        });

        it("infers enum method name from pluralized column name", () => {
          expect(gate.aasmEnum()).toBe("values");
        });
      });

      describe("when AASM column doesn't look like enum'", () => {
        beforeEach(() => {
          gate.aasmColumnLooksLikeEnum = () => false;
        });

        it("returns nil, as we're not using enum", () => {
          expect(gate.aasmEnum()).toBeNull();
        });
      });
    });

    describe("when AASM enum setting is not enabled and aasm column not present", () => {
      it("should raise an error for transitions", async () => {
        const withEnumWithoutColumn = new WithEnumWithoutColumn();
        const err = await withEnumWithoutColumn.view().catch((e: unknown) => e);
        expect(err).toBeInstanceOf(NoMethodError);
        expect(err.message).toMatch(/undefined method .status./);
      });
    });
  });

  describe("when AASM is configured to use enum", () => {
    const stateSym = "running";
    const stateCode = 2;
    const enumName = "states";

    beforeEach(() => {
      gate.aasmEnum = () => enumName;
      (Gate as any).states = () => ({ [stateSym]: stateCode });
      restores.push(() => {
        delete (Gate as any).states;
      });
    });

    describe("aasm_write_state", () => {
      describe("when AASM is configured to skip validations on save", () => {
        beforeEach(() => {
          gate.aasmSkippingValidations = () => true;
        });

        function stub(name: string, value: unknown): void {
          Object.defineProperty(Gate, name, { value: () => value, configurable: true });
          restores.push(() => {
            delete (Gate as any)[name];
          });
        }

        it("passes state code instead of state symbol to update_all", async () => {
          const obj = double({ updateAll: 1 });
          obj.where = () => obj;
          stub("unscoped", obj);
          expect(obj).toReceive("updateAll", { with: [{ aasm_state: stateCode }], returns: 1 });

          await gate.aasmWriteState(stateSym);
        });

        it("searches model outside of default_scope when update_all", async () => {
          const unscoped = double({ updateAll: 1 });
          const scoped = double({ updateAll: 1 });

          stub("unscoped", unscoped);
          stub("where", scoped);
          unscoped.where = () => unscoped;
          expect(unscoped).toReceive("updateAll", {
            with: [{ aasm_state: stateCode }],
            returns: 1,
          });
          expect(scoped).not.toReceive("updateAll");

          await gate.aasmWriteState(stateSym);
        });
      });

      describe("when AASM is not skipping validations", () => {
        it("delegates state update to the helper method", async () => {
          gate.save = async () => true;
          expect(gate).toReceive("aasmWriteStateAttribute", { with: [stateSym, "default"] });
          expect(gate).not.toReceive("writeAttribute");

          await gate.aasmWriteState(stateSym);
        });
      });
    });

    describe("aasm_write_state_without_persistence", () => {
      it("delegates state update to the helper method", () => {
        expect(gate).toReceive("aasmWriteStateAttribute", { with: [stateSym, "default"] });
        expect(gate).not.toReceive("writeAttribute");

        gate.aasmWriteStateWithoutPersistence(stateSym);
      });
    });

    describe("aasm_raw_attribute_value", () => {
      it("converts state symbol to state code", () => {
        expect(gate.aasmRawAttributeValue(stateSym)).toBe(stateCode);
      });
    });
  });

  describe("when AASM is configured to use string field", () => {
    const stateSym = "running";

    beforeEach(() => {
      gate.aasmEnum = () => null;
    });

    describe("aasm_raw_attribute_value", () => {
      it("converts state symbol to string", () => {
        expect(gate.aasmRawAttributeValue(stateSym)).toBe("running");
      });
    });
  });

  describe("aasm_write_attribute helper method", () => {
    const sym = "sym";
    const value = 42;

    it("generates attribute value using a helper method", () => {
      gate.writeAttribute = () => null;
      expect(gate).toReceive("aasmRawAttributeValue", { with: [sym, "default"], returns: value });
      gate.aasmWriteStateAttribute(sym);
    });

    it("writes attribute to the model", () => {
      gate.aasmRawAttributeValue = () => value;
      expect(gate).toReceive("writeAttribute", { with: ["aasm_state", value] });
      gate.aasmWriteStateAttribute(sym);
    });
  });

  it("should return the initial state when new and the aasm field is nil", () => {
    expect(gate.aasm().currentState).toBe("opened");
  });

  it("should return the aasm column when new and the aasm field is not nil", () => {
    gate.aasm_state = "closed";
    expect(gate.aasm().currentState).toBe("closed");
  });

  it("should return the aasm column when not new and the aasm.attribute_name is not nil", () => {
    gate.isNewRecord = () => false;
    gate.aasm_state = "state";
    expect(gate.aasm().currentState).toBe("state");
  });

  it("should allow a nil state", () => {
    gate.isNewRecord = () => false;
    gate.aasm_state = null;
    expect(gate.aasm().currentState).toBeNull();
  });

  describe("on initialization", () => {
    it("should initialize the aasm state", () => {
      expect(new Gate().aasm_state).toBe("opened");
      expect(new Gate().aasm().currentState).toBe("opened");
    });

    it("should not initialize the aasm state if it has not been loaded", async () => {
      const gate = await Gate.createBang();

      await Gate.select("id").where({ id: gate.id }).first();
    });
  });
});

describe("subclasses", () => {
  it("should have the same states as its parent class", () => {
    expect(names(DerivateNewDsl.aasm().states)).toEqual(names(SimpleNewDsl.aasm().states));
  });

  it("should have the same events as its parent class", () => {
    expect(names(DerivateNewDsl.aasm().events)).toEqual(names(SimpleNewDsl.aasm().events));
  });

  it("should have the same column as its parent even for the new dsl", () => {
    expect(SimpleNewDsl.aasm().attributeName()).toBe("status");
    expect(DerivateNewDsl.aasm().attributeName()).toBe("status");
  });
});

describe("named scopes with the new DSL", () => {
  describe("Does not already respond_to? the scope name", () => {
    it("should add a scope for each state", () => {
      expect(rbObjRespondTo(SimpleNewDsl, "unknownScope")).toBe(true);
      expect(rbObjRespondTo(SimpleNewDsl, "anotherUnknownScope")).toBe(true);

      expect(statics(SimpleNewDsl).unknownScope()).toBeInstanceOf(Relation);
      expect(statics(SimpleNewDsl).anotherUnknownScope()).toBeInstanceOf(Relation);
    });
  });

  describe("Already respond_to? the scope name", () => {
    it("should not add a scope", () => {
      expect(rbObjRespondTo(SimpleNewDsl, "new")).toBe(false);
      expect(new SimpleNewDsl().constructor).toBe(SimpleNewDsl);
    });
  });

  describe("For a descendant of an abstract model", () => {
    it("should add the scope without the table_name", () => {
      expect(rbObjRespondTo(ImplementedAbstractClassDsl, "unknownScope")).toBe(true);
      expect(rbObjRespondTo(ImplementedAbstractClassDsl, "anotherUnknownScope")).toBe(true);

      expect(statics(ImplementedAbstractClassDsl).unknownScope()).toBeInstanceOf(Relation);
      expect(statics(ImplementedAbstractClassDsl).anotherUnknownScope()).toBeInstanceOf(Relation);
    });
  });

  it("does not create scopes if requested", () => {
    expect(rbObjRespondTo(NoScope, "pending")).toBe(false);
  });

  describe("result of scope", () => {
    let dsl2: any;

    beforeEach(async () => {
      await SimpleNewDsl.createBang({ status: "new" });
      dsl2 = await SimpleNewDsl.createBang({ status: "unknown_scope" });
    });

    afterEach(async () => {
      await SimpleNewDsl.destroyAll();
    });

    it("created scope works as where(name: :scope_name)", async () => {
      expect((await statics(SimpleNewDsl).unknownScope()).map(({ id }: any) => id)).toEqual([
        dsl2.id,
      ]);
    });
  });
});

describe("direct assignment", () => {
  it("is allowed by default", async () => {
    const obj = await NoScope.create();
    expect(obj.aasm_state).toBe("pending");

    obj.aasm_state = "running";
    expect(obj.aasm_state).toBe("running");
  });

  it("is forbidden if configured", async () => {
    const obj = await NoDirectAssignment.create();
    expect(obj.aasm_state).toBe("pending");

    expect(() => (obj.aasm_state = "running")).toThrow(NoDirectAssignmentError);
    expect(obj.aasm_state).toBe("pending");
  });

  it("can be turned off and on again", async () => {
    const obj = await NoDirectAssignment.create();
    expect(obj.aasm_state).toBe("pending");

    expect(() => (obj.aasm_state = "running")).toThrow(NoDirectAssignmentError);
    expect(obj.aasm_state).toBe("pending");

    NoDirectAssignment.aasm().stateMachine.config.noDirectAssignment = false;
    obj.aasm_state = "running";
    expect(obj.aasm_state).toBe("running");

    NoDirectAssignment.aasm().stateMachine.config.noDirectAssignment = true;
    expect(() => (obj.aasm_state = "pending")).toThrow(NoDirectAssignmentError);
    expect(obj.aasm_state).toBe("running");
  });
});

describe("initial states", () => {
  it("should support conditions", () => {
    expect(new Thief({ skilled: true }).aasm().currentState).toBe("rich");
    expect(new Thief({ skilled: false }).aasm().currentState).toBe("jailed");
  });
});

describe("transitions with persistence", () => {
  it("should work for valid models", async () => {
    const validObject = await Validator.create({ name: "name" });
    expect(validObject.isSleeping()).toBe(true);
    validObject.status = "running";
    expect(validObject.isRunning()).toBe(true);
  });

  it("should not store states for invalid models", async () => {
    const validator = await Validator.create({ name: "name" });
    expect(await validator.isValid()).toBe(true);
    expect(validator.isSleeping()).toBe(true);

    validator.name = null;
    expect(await validator.isValid()).toBe(false);
    await expect(validator.runBang()).rejects.toThrow(RecordInvalid);
    expect(validator.isSleeping()).toBe(true);

    await validator.reload();
    expect(validator.isRunning()).toBe(false);
    expect(validator.isSleeping()).toBe(true);

    validator.name = "another name";
    expect(await validator.isValid()).toBe(true);
    expect(await validator.runBang()).toBeTruthy();
    expect(validator.isRunning()).toBe(true);

    await validator.reload();
    expect(validator.isRunning()).toBe(true);
    expect(validator.isSleeping()).toBe(false);
  });

  it("should not store states for invalid models silently if configured", async () => {
    const validator = await SilentPersistor.create({ name: "name" });
    expect(await validator.isValid()).toBe(true);
    expect(validator.isSleeping()).toBe(true);

    validator.name = null;
    expect(await validator.isValid()).toBe(false);
    expect(await validator.runBang()).toBeFalsy();
    expect(validator.isSleeping()).toBe(true);

    await validator.reload();
    expect(validator.isRunning()).toBe(false);
    expect(validator.isSleeping()).toBe(true);

    validator.name = "another name";
    expect(await validator.isValid()).toBe(true);
    expect(await validator.runBang()).toBeTruthy();
    expect(validator.isRunning()).toBe(true);

    await validator.reload();
    expect(validator.isRunning()).toBe(true);
    expect(validator.isSleeping()).toBe(false);
  });

  it("should store states for invalid models if configured", async () => {
    let persistor = await InvalidPersistor.create({ name: "name" });
    expect(await persistor.isValid()).toBe(true);
    expect(persistor.isSleeping()).toBe(true);

    persistor.name = null;
    expect(await persistor.isValid()).toBe(false);
    expect(await persistor.runBang()).toBeTruthy();
    expect(persistor.isRunning()).toBe(true);

    persistor = await InvalidPersistor.find(persistor.id);
    await persistor.isValid();
    expect(await persistor.isValid()).toBe(true);
    expect(persistor.isRunning()).toBe(true);
    expect(persistor.isSleeping()).toBe(false);

    await persistor.reload();
    expect(persistor.isRunning()).toBe(true);
    expect(persistor.isSleeping()).toBe(false);
  });

  let worker: any;

  beforeEach(async () => {
    worker = await Worker.createBang({ name: "worker", status: "sleeping" });
  });

  describe("pessimistic locking", () => {
    describe("no lock", () => {
      it("should not invoke lock!", async () => {
        const transactor = await NoLockTransactor.createBang({
          name: "no_lock_transactor",
          worker,
        });
        expect(transactor).not.toReceive("lockBang");
        await transactor.runBang();
      });
    });

    describe("a default lock", () => {
      it("should invoke lock! with true", async () => {
        const transactor = await LockTransactor.createBang({ name: "lock_transactor", worker });
        expect(transactor).toReceive("lockBang", { with: [true], callOriginal: true });
        await transactor.runBang();
      });
    });

    describe("a FOR UPDATE NOWAIT lock", () => {
      it("should invoke lock! with FOR UPDATE NOWAIT", async () => {
        const transactor = await LockNoWaitTransactor.createBang({
          name: "lock_no_wait_transactor",
          worker,
        });
        expect(transactor).toReceive("lockBang", {
          with: ["FOR UPDATE NOWAIT"],
          callOriginal: true,
        });
        await transactor.runBang();
      });
    });
  });

  describe("without transactions", () => {
    it("should not rollback all changes", async () => {
      const noTransactor = await NoTransactor.createBang({ name: "transactor", worker });
      expect(noTransactor.isSleeping()).toBe(true);
      expect(worker.status).toBe("sleeping");

      await expect(noTransactor.runBang()).rejects.toThrow("failed on purpose");
      expect(noTransactor.isRunning()).toBe(true);
      expect((await worker.reload()).status).toBe("running");
    });
  });

  describe("transactions", () => {
    let transactor: any;

    beforeEach(async () => {
      transactor = await Transactor.createBang({ name: "transactor", worker });
    });

    it("should rollback all changes", async () => {
      expect(transactor.isSleeping()).toBe(true);
      expect(worker.status).toBe("sleeping");

      await expect(transactor.runBang()).rejects.toThrow("failed on purpose");
      expect(transactor.isRunning()).toBe(true);
      expect((await worker.reload()).status).toBe("sleeping");
    });

    describe("nested transactions", () => {
      it("should rollback all changes in nested transaction", async () => {
        expect(transactor.isSleeping()).toBe(true);
        expect(worker.status).toBe("sleeping");

        await Worker.transaction(async () => {
          await expect(transactor.runBang()).rejects.toThrow("failed on purpose");
        });

        expect(transactor.isRunning()).toBe(true);
        expect((await worker.reload()).status).toBe("sleeping");
      });

      it("should only rollback changes in the main transaction not the nested one", async () => {
        StateMachineStore.fetch(Transactor)!.machine("default")!.config.requiresNewTransaction =
          false;

        expect(transactor.isSleeping()).toBe(true);
        expect(worker.status).toBe("sleeping");

        await Worker.transaction(async () => {
          await expect(transactor.runBang()).rejects.toThrow("failed on purpose");
        });

        expect(transactor.isRunning()).toBe(true);
        expect((await worker.reload()).status).toBe("running");
      });
    });

    describe("after_commit callback", () => {
      it("should fire :after_commit if transaction was successful", async () => {
        const validator = await Validator.create({ name: "name" });
        expect(validator.isSleeping()).toBe(true);

        await validator.runBang();
        expect(validator.isRunning()).toBe(true);
        expect(validator.name).toBe("name changed");

        await validator.sleepBang("sleeper");
        expect(validator.isSleeping()).toBe(true);
        expect(validator.name).toBe("sleeper");
      });

      it("should not fire :after_commit if transaction failed", async () => {
        const validator = await Validator.create({ name: "name" });
        await expect(validator.failBang()).rejects.toThrow("failed on purpose");
        expect(validator.name).toBe("name");
      });

      it("should not fire :after_commit if validation failed when saving object", async () => {
        const validator = await Validator.create({ name: "name" });
        validator.invalid = true;
        const err = await validator.runBang().catch((e: unknown) => e);
        expect(err).toBeInstanceOf(RecordInvalid);
        expect(err.message).toBe("Invalid record");
        expect(validator.isSleeping()).toBe(true);
        expect(validator.name).toBe("name");
      });

      it("should not fire if not saving", async () => {
        const validator = await Validator.create({ name: "name" });
        expect(validator.isSleeping()).toBe(true);
        await validator.run();
        expect(validator.isRunning()).toBe(true);
        expect(validator.name).toBe("name");
      });

      describe("nested transaction", () => {
        it("should fire :after_commit if root transaction was successful", async () => {
          const validator = await Validator.create({ name: "name" });
          expect(validator.isSleeping()).toBe(true);

          await validator.transaction(async () => {
            await validator.runBang();
            expect(validator.name).toBe("name");
            expect(validator.isRunning()).toBe(true);
          });

          expect(validator.name).toBe("name changed");
          expect((await validator.reload()).isRunning()).toBe(true);
        });

        it("should not fire :after_commit if root transaction failed", async () => {
          const validator = await Validator.create({ name: "name" });
          expect(validator.isSleeping()).toBe(true);

          await validator.transaction(async () => {
            await validator.runBang();
            expect(validator.name).toBe("name");
            expect(validator.isRunning()).toBe(true);

            throw new Rollback();
          });

          expect(validator.name).toBe("name");
          expect((await validator.reload()).isSleeping()).toBe(true);
        });
      });
    });

    describe("callbacks for the new DSL", () => {
      it("be called in order", async () => {
        const callback = await ActiveRecordCallback.create();
        void callback.aasm().currentState;

        expect(callback).toReceive("beforeAllEvents", { ordered: true });
        expect(callback).toReceive("beforeEvent", { ordered: true });
        expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
        expect(callback).toReceive("transitionGuard", { ordered: true, returns: true });
        expect(callback).toReceive("beforeExitOpen", { ordered: true });
        expect(callback).toReceive("exitOpen", { ordered: true });
        expect(callback).toReceive("afterAllTransitions", { ordered: true });
        expect(callback).toReceive("afterTransition", { ordered: true });
        expect(callback).toReceive("beforeEnterClosed", { ordered: true });
        expect(callback).toReceive("enterClosed", { ordered: true });
        expect(callback).toReceive("aasmWriteState", { ordered: true, returns: true });
        expect(callback).toReceive("afterExitOpen", { ordered: true });
        expect(callback).toReceive("afterEnterClosed", { ordered: true });
        expect(callback).toReceive("afterEvent", { ordered: true });
        expect(callback).toReceive("afterAllEvents", { ordered: true });
        expect(callback).toReceive("ensureEvent", { ordered: true });
        expect(callback).toReceive("ensureOnAllEvents", { ordered: true });
        expect(callback).toReceive("eventAfterCommit", { ordered: true });

        await callback.closeBang();
      });
    });

    describe("before and after transaction callbacks", () => {
      for (const eventType of ["after", "before"]) {
        describe(`${eventType}_transaction callback`, () => {
          it(`should fire :${eventType}_transaction if transaction was successful`, async () => {
            const validator = await Validator.create({ name: "name" });
            expect(validator.isSleeping()).toBe(true);

            await expect(() => validator.runBang()).toChange(
              () => validator[`${eventType}TransactionPerformedOnRun`] ?? null,
              { from: null, to: true },
            );
            expect(validator.isRunning()).toBe(true);
          });

          it(`should fire :${eventType}_transaction if transaction failed`, async () => {
            const validator = await Validator.create({ name: "name" });
            await expect(() => validator.failBang().catch(() => null)).toChange(
              () => validator[`${eventType}TransactionPerformedOnFail`] ?? null,
              { from: null, to: true },
            );
            expect(validator.isRunning()).toBe(false);
          });

          it(`should fire :${eventType}_transaction if transaction failed w/ kwarg`, async () => {
            const validator = await Validator.create({ name: "name" });
            let ignored: unknown = null;
            await expect(() =>
              validator.failWithReasonBang({ reason: "reason" }).catch((e: unknown) => {
                ignored = e;
              }),
            ).toChange(
              () => validator[`${eventType}TransactionPerformedOnFailWithReason`] ?? null,
              { from: null, to: "reason" },
            );
            expect(ignored).not.toBeInstanceOf(TypeError);
            expect(validator.isRunning()).toBe(false);
          });

          it(`should not fire :${eventType}_transaction if not saving`, async () => {
            const validator = await Validator.create({ name: "name" });
            expect(validator.isSleeping()).toBe(true);
            await expect(() => validator.run()).not.toChange(
              () => validator[`${eventType}TransactionPerformedOnRun`] ?? null,
            );
            expect(validator.isRunning()).toBe(true);
            expect(validator.name).toBe("name");
          });
        });
      }
    });

    describe("before and after all transactions callbacks", () => {
      for (const eventType of ["after", "before"]) {
        describe(`${eventType}_all_transactions callback`, () => {
          it(`should fire :${eventType}_all_transactions if transaction was successful`, async () => {
            const validator = await Validator.create({ name: "name" });
            expect(validator.isSleeping()).toBe(true);

            await expect(() => validator.runBang()).toChange(
              () => validator[`${eventType}AllTransactionsPerformed`] ?? null,
              { from: null, to: true },
            );
            expect(validator.isRunning()).toBe(true);
          });

          it(`should fire :${eventType}_all_transactions if transaction failed`, async () => {
            const validator = await Validator.create({ name: "name" });
            await expect(() => validator.failBang().catch(() => null)).toChange(
              () => validator[`${eventType}AllTransactionsPerformed`] ?? null,
              { from: null, to: true },
            );
            expect(validator.isRunning()).toBe(false);
          });

          it(`should not fire :${eventType}_all_transactions if not saving`, async () => {
            const validator = await Validator.create({ name: "name" });
            expect(validator.isSleeping()).toBe(true);
            await expect(() => validator.run()).not.toChange(
              () => validator[`${eventType}AllTransactionsPerformed`] ?? null,
            );
            expect(validator.isRunning()).toBe(true);
            expect(validator.name).toBe("name");
          });
        });
      }
    });

    describe("when not persisting", () => {
      it("should not rollback all changes", async () => {
        expect(transactor.isSleeping()).toBe(true);
        expect(worker.status).toBe("sleeping");

        await expect(transactor.run()).rejects.toThrow("failed on purpose");
        expect(transactor.isRunning()).toBe(true);
        expect((await worker.reload()).status).toBe("running");
      });

      it("should not create a database transaction", async () => {
        expect(transactor).not.toReceive("aasmTransaction");
        await expect(transactor.run()).rejects.toThrow("failed on purpose");
      });
    });
  });
});

describe("invalid states with persistence", () => {
  it("should not store states", async () => {
    const validator = await Validator.create({ name: "name" });
    validator.status = "invalid_state";
    expect(await validator.save()).toBeFalsy();
    await expect(validator.saveBang()).rejects.toThrow(RecordInvalid);

    await validator.reload();
    expect(validator.isSleeping()).toBe(true);
  });

  it("should store invalid states if configured", async () => {
    const persistor = await InvalidPersistor.create({ name: "name" });
    persistor.status = "invalid_state";
    expect(await persistor.save()).toBeTruthy();

    await persistor.reload();
    expect(persistor.status).toBe("invalid_state");
  });
});

describe("basic example with two state machines", () => {
  it("should initialise properly", () => {
    const example = new BasicActiveRecordTwoStateMachinesExample();
    expect(example.aasm("search").currentState).toBe("initialised");
    expect(example.aasm("sync").currentState).toBe("unsynced");
  });
});

describe("testing the README examples", () => {
  it("Usage", async () => {
    const job = new ReadmeJob();

    expect(job.isSleeping()).toBe(true);
    expect(await job.mayRun()).toBe(true);

    await job.run();

    expect(job.isRunning()).toBe(true);
    expect(job.isSleeping()).toBe(false);
    expect(await job.mayRun()).toBe(false);

    await expect(job.run()).rejects.toThrow(InvalidTransition);
  });
});

describe("testing the instance_level skip validation with _without_validation method", () => {
  let example: any;

  beforeEach(async () => {
    example = new InstanceLevelSkipValidationExample({ state: "new" });
    await example.save({ validate: false });
  });

  it("should be able to change the state with invalid record", async () => {
    expect(await example.isValid()).toBeFalsy();
    await expect(example.completeBang()).rejects.toThrow(RecordInvalid);
    expect(await example.completeWithoutValidationBang()).toBeTruthy();
    expect(example.state).toBe("complete");
  });

  it("shouldn't affect the behaviour of existing method after calling _without_validation! method", async () => {
    await expect(example.setDraftBang()).rejects.toThrow(RecordInvalid);
    expect(await example.setDraftWithoutValidationBang()).toBeTruthy();
    expect(example.state).toBe("draft");
    await expect(example.completeBang()).rejects.toThrow(RecordInvalid);
  });
});

describe("testing the timestamps option", () => {
  let example: any;

  beforeEach(async () => {
    example = await TimestampExample.createBang();
  });

  it("should update existing timestamp columns", async () => {
    expect((await example.reload()).opened_at).toBeNull();
    await example.openBang();
    expect((await example.reload()).opened_at).toBeInstanceOf(Time);
  });

  it("should not fail if there is no corresponding timestamp column", async () => {
    await expect(() => example.closeBang()).toChange(
      async () => (await example.reload()).aasm_state,
    );
  });
});
