/* eslint-disable @typescript-eslint/no-explicit-any */
import { RecordInvalid, Relation } from "@blazetrails/activerecord";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  InvalidTransition,
  NoDirectAssignmentError,
  StateMachineStore,
} from "../../../lib/aasm.js";
import { ComplexActiveRecordExample } from "../../models/active-record/complex-active-record-example.js";
import { MultipleDerivateNewDsl } from "../../models/active-record/derivate-new-dsl.js";
import { MultipleGate } from "../../models/active-record/gate.js";
import { MultipleInvalidPersistor } from "../../models/active-record/invalid-persistor.js";
import { MultipleNamespaced } from "../../models/active-record/namespaced.js";
import { MultipleNoDirectAssignment } from "../../models/active-record/no-direct-assignment.js";
import { MultipleNoScope } from "../../models/active-record/no-scope.js";
import { MultipleSilentPersistor } from "../../models/active-record/silent-persistor.js";
import { MultipleSimpleNewDsl } from "../../models/active-record/simple-new-dsl.js";
import { MultipleThief } from "../../models/active-record/thief.js";
import { MultipleTransactor } from "../../models/active-record/transactor.js";
import { MultipleValidator } from "../../models/active-record/validator.js";
import { MultipleWithEnum } from "../../models/active-record/with-enum.js";
import { MultipleWithEnumWithoutColumn } from "../../models/active-record/with-enum-without-column.js";
import { MultipleWithFalseEnum } from "../../models/active-record/with-false-enum.js";
import { MultipleWithTrueEnum } from "../../models/active-record/with-true-enum.js";
import { Worker } from "../../models/active-record/worker.js";
import { double } from "../../support/double.js";
import { useTranslations } from "../../support/locales.js";
import { names } from "../../support/names.js";
import "../../support/receive.js";
import { loadSchema } from "../../support/schema.js";
import { statics } from "../../support/statics.js";
import "../../test-helper.js";

loadSchema(
  ComplexActiveRecordExample,
  MultipleDerivateNewDsl,
  MultipleGate,
  MultipleInvalidPersistor,
  MultipleNamespaced,
  MultipleNoDirectAssignment,
  MultipleNoScope,
  MultipleSilentPersistor,
  MultipleSimpleNewDsl,
  MultipleThief,
  MultipleTransactor,
  MultipleValidator,
  MultipleWithEnum,
  MultipleWithEnumWithoutColumn,
  MultipleWithFalseEnum,
  MultipleWithTrueEnum,
  Worker,
);
useTranslations("en");

describe("instance methods", () => {
  let gate: any;

  beforeEach(() => {
    gate = new MultipleGate();
  });

  function attributeName(klass: any, name: string): void {
    const base = klass.aasm("left");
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
    expect(gate).toRespondTo("aasmReadState");
    expect(gate).toRespondTo("aasmWriteState");
    expect(gate).toRespondTo("aasmWriteStateWithoutPersistence");
  });

  describe("aasm_column_looks_like_enum", () => {
    const columnName = "value";

    function useColumn(type: string): void {
      beforeEach(() => {
        attributeName(MultipleGate, columnName);
        const { columnsHash } = MultipleGate;
        (MultipleGate as any).columnsHash = () => ({ [columnName]: { type } });
        restores.push(() => {
          (MultipleGate as any).columnsHash = columnsHash;
        });
      });
    }

    describe("when AASM column has integer type", () => {
      useColumn("integer");

      it("returns true", () => {
        expect(gate.aasmColumnLooksLikeEnum("left")).toBeTruthy();
      });
    });

    describe("when AASM column has string type", () => {
      useColumn("string");

      it("returns false", () => {
        expect(gate.aasmColumnLooksLikeEnum("left")).toBeFalsy();
      });
    });
  });

  describe("aasm_guess_enum_method", () => {
    beforeEach(() => {
      attributeName(MultipleGate, "value");
    });

    it("pluralizes AASM column name", () => {
      expect(gate.aasmGuessEnumMethod("left")).toBe("values");
    });
  });

  describe("aasm_enum", () => {
    describe("when AASM enum setting contains an explicit enum method name", () => {
      it("returns whatever value was set in AASM config", () => {
        expect(new MultipleWithEnum().aasmEnum("left")).toBe("test");
      });
    });

    describe("when AASM enum setting is simply set to true", () => {
      it("infers enum method name from pluralized column name", () => {
        attributeName(MultipleWithTrueEnum, "value");
        const withTrueEnum = new MultipleWithTrueEnum();
        expect(withTrueEnum.aasmEnum("left")).toBe("values");
      });
    });

    describe("when AASM enum setting is explicitly disabled", () => {
      it("returns nil", () => {
        expect(new MultipleWithFalseEnum().aasmEnum("left")).toBeNull();
      });
    });

    describe("when AASM enum setting is not enabled", () => {
      beforeEach(() => {
        attributeName(MultipleGate, "value");
      });

      describe("when AASM column looks like enum", () => {
        beforeEach(() => {
          gate.aasmColumnLooksLikeEnum = () => true;
        });

        it("infers enum method name from pluralized column name", () => {
          expect(gate.aasmEnum("left")).toBe("values");
        });
      });

      describe("when AASM column doesn't look like enum'", () => {
        beforeEach(() => {
          gate.aasmColumnLooksLikeEnum = () => false;
        });

        it("returns nil, as we're not using enum", () => {
          expect(gate.aasmEnum("left")).toBeNull();
        });
      });
    });

    describe("when AASM enum setting is not enabled and aasm column not present", () => {
      it("should raise an error for transitions", async () => {
        const multipleWithEnumWithoutColumn = new MultipleWithEnumWithoutColumn();
        const view = multipleWithEnumWithoutColumn.view("left");
        await expect(view).rejects.toThrow(NoMethodError);
        await expect(view).rejects.toThrow(/undefined method .status./);
      });
    });
  });

  describe("when AASM is configured to use enum", () => {
    const stateSym = "running";
    const stateCode = 2;
    const enumName = "states";

    beforeEach(() => {
      gate.aasmEnum = () => enumName;
      (MultipleGate as any).states = () => ({ [stateSym]: stateCode });
      restores.push(() => {
        delete (MultipleGate as any).states;
      });
    });

    describe("aasm_write_state", () => {
      describe("when AASM is configured to skip validations on save", () => {
        beforeEach(() => {
          gate.aasmSkippingValidations = () => true;
        });

        function stub(name: string, value: unknown): void {
          Object.defineProperty(MultipleGate, name, { value: () => value, configurable: true });
          restores.push(() => {
            delete (MultipleGate as any)[name];
          });
        }

        it("passes state code instead of state symbol to update_all", async () => {
          const obj = double({ updateAll: 1 });
          obj.where = () => obj;
          stub("unscoped", obj);
          expect(obj).toReceive("updateAll", { with: [{ aasm_state: stateCode }], returns: 1 });

          await gate.aasmWriteState(stateSym, "left");
        });
      });

      describe("when AASM is not skipping validations", () => {
        it("delegates state update to the helper method", async () => {
          gate.save = async () => true;
          expect(gate).toReceive("aasmWriteStateAttribute", { with: [stateSym, "left"] });
          expect(gate).not.toReceive("writeAttribute");

          await gate.aasmWriteState(stateSym, "left");
        });
      });
    });

    describe("aasm_write_state_without_persistence", () => {
      it("delegates state update to the helper method", () => {
        expect(gate).toReceive("aasmWriteStateAttribute", { with: [stateSym, "left"] });
        expect(gate).not.toReceive("writeAttribute");

        gate.aasmWriteStateWithoutPersistence(stateSym, "left");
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
      expect(gate).toReceive("aasmRawAttributeValue", { with: [sym, "left"], returns: value });
      gate.aasmWriteStateAttribute(sym, "left");
    });

    it("writes attribute to the model", () => {
      gate.aasmRawAttributeValue = () => value;
      expect(gate).toReceive("writeAttribute", { with: ["aasm_state", value] });
      gate.aasmWriteStateAttribute(sym, "left");
    });
  });

  it("should return the initial state when new and the aasm field is nil", () => {
    expect(gate.aasm("left").currentState).toBe("opened");
  });

  it("should return the aasm column when new and the aasm field is not nil", () => {
    gate.aasm_state = "closed";
    expect(gate.aasm("left").currentState).toBe("closed");
  });

  it("should return the aasm column when not new and the aasm.attribute_name is not nil", () => {
    gate.isNewRecord = () => false;
    gate.aasm_state = "state";
    expect(gate.aasm("left").currentState).toBe("state");
  });

  it("should allow a nil state", () => {
    gate.isNewRecord = () => false;
    gate.aasm_state = null;
    expect(gate.aasm("left").currentState).toBeNull();
  });

  describe("on initialization", () => {
    it("should initialize the aasm state", () => {
      expect(new MultipleGate().aasm_state).toBe("opened");
      expect(new MultipleGate().aasm("left").currentState).toBe("opened");
    });

    it("should not initialize the aasm state if it has not been loaded", async () => {
      const gate = await MultipleGate.createBang();

      await MultipleGate.select("id").where({ id: gate.id }).first();
    });
  });
});

describe("subclasses", () => {
  it("should have the same states as its parent class", () => {
    expect(names(MultipleDerivateNewDsl.aasm("left").states)).toEqual(
      names(MultipleSimpleNewDsl.aasm("left").states),
    );
  });

  it("should have the same events as its parent class", () => {
    expect(names(MultipleDerivateNewDsl.aasm("left").events)).toEqual(
      names(MultipleSimpleNewDsl.aasm("left").events),
    );
  });

  it("should have the same column as its parent even for the new dsl", () => {
    expect(MultipleSimpleNewDsl.aasm("left").attributeName()).toBe("status");
    expect(MultipleDerivateNewDsl.aasm("left").attributeName()).toBe("status");
  });
});

describe("named scopes with the new DSL", () => {
  describe("Does not already respond_to? the scope name", () => {
    it("should add a scope for each state", () => {
      expect(MultipleSimpleNewDsl).toRespondTo("unknownScope");
      expect(MultipleSimpleNewDsl).toRespondTo("anotherUnknownScope");

      expect(statics(MultipleSimpleNewDsl).unknownScope() instanceof Relation).toBeTruthy();
      expect(statics(MultipleSimpleNewDsl).anotherUnknownScope() instanceof Relation).toBeTruthy();
    });
  });

  describe("Already respond_to? the scope name", () => {
    it("should not add a scope", () => {
      expect(MultipleSimpleNewDsl).not.toRespondTo("new");
      expect(new MultipleSimpleNewDsl().constructor).toBe(MultipleSimpleNewDsl);
    });
  });

  it("does not create scopes if requested", () => {
    expect(MultipleNoScope).not.toRespondTo("pending");
  });

  describe("result of scope", () => {
    let dsl2: any;

    beforeEach(async () => {
      await MultipleSimpleNewDsl.createBang({ status: "new" });
      dsl2 = await MultipleSimpleNewDsl.createBang({ status: "unknown_scope" });
    });

    afterEach(async () => {
      await MultipleSimpleNewDsl.destroyAll();
    });

    it("created scope works as where(name: :scope_name)", async () => {
      expect((await statics(MultipleSimpleNewDsl).unknownScope()).map(({ id }: any) => id)).toEqual(
        [dsl2.id],
      );
    });
  });

  describe("when namespeced", () => {
    it("add namespaced scopes", () => {
      expect(MultipleNamespaced).toRespondTo("carUnsold");
      expect(MultipleNamespaced).toRespondTo("carSold");

      expect(statics(MultipleNamespaced).carUnsold() instanceof Relation).toBeTruthy();
      expect(statics(MultipleNamespaced).carSold() instanceof Relation).toBeTruthy();
    });

    it("add unnamespaced scopes", () => {
      expect(MultipleNamespaced).toRespondTo("unsold");
      expect(MultipleNamespaced).toRespondTo("sold");

      expect(statics(MultipleNamespaced).unsold() instanceof Relation).toBeTruthy();
      expect(statics(MultipleNamespaced).sold() instanceof Relation).toBeTruthy();
    });
  });
});

describe("direct assignment", () => {
  it("is allowed by default", async () => {
    const obj = await MultipleNoScope.create();
    expect(obj.aasm_state).toBe("pending");

    obj.aasm_state = "running";
    expect(obj.aasm_state).toBe("running");
  });

  it("is forbidden if configured", async () => {
    const obj = await MultipleNoDirectAssignment.create();
    expect(obj.aasm_state).toBe("pending");

    expect(() => (obj.aasm_state = "running")).toThrow(NoDirectAssignmentError);
    expect(obj.aasm_state).toBe("pending");
  });

  it("can be turned off and on again", async () => {
    const obj = await MultipleNoDirectAssignment.create();
    expect(obj.aasm_state).toBe("pending");

    expect(() => (obj.aasm_state = "running")).toThrow(NoDirectAssignmentError);
    expect(obj.aasm_state).toBe("pending");

    MultipleNoDirectAssignment.aasm("left").stateMachine.config.noDirectAssignment = false;
    obj.aasm_state = "running";
    expect(obj.aasm_state).toBe("running");

    MultipleNoDirectAssignment.aasm("left").stateMachine.config.noDirectAssignment = true;
    expect(() => (obj.aasm_state = "pending")).toThrow(NoDirectAssignmentError);
    expect(obj.aasm_state).toBe("running");
  });
});

describe("initial states", () => {
  it("should support conditions", () => {
    expect(new MultipleThief({ skilled: true }).aasm("left").currentState).toBe("rich");
    expect(new MultipleThief({ skilled: false }).aasm("left").currentState).toBe("jailed");
  });
});

describe("transitions with persistence", () => {
  it("should work for valid models", async () => {
    const validObject = await MultipleValidator.create({ name: "name" });
    expect(validObject.isSleeping()).toBeTruthy();
    validObject.status = "running";
    expect(validObject.isRunning()).toBeTruthy();
  });

  it("should not store states for invalid models", async () => {
    const validator = await MultipleValidator.create({ name: "name" });
    expect(await validator.isValid()).toBeTruthy();
    expect(validator.isSleeping()).toBeTruthy();

    validator.name = null;
    expect(await validator.isValid()).toBeFalsy();
    await expect(validator.runBang()).rejects.toThrow(RecordInvalid);
    expect(validator.isSleeping()).toBeTruthy();

    await validator.reload();
    expect(validator.isRunning()).toBeFalsy();
    expect(validator.isSleeping()).toBeTruthy();

    validator.name = "another name";
    expect(await validator.isValid()).toBeTruthy();
    expect(await validator.runBang()).toBeTruthy();
    expect(validator.isRunning()).toBeTruthy();

    await validator.reload();
    expect(validator.isRunning()).toBeTruthy();
    expect(validator.isSleeping()).toBeFalsy();
  });

  it("should not store states for invalid models silently if configured", async () => {
    const validator = await MultipleSilentPersistor.create({ name: "name" });
    expect(await validator.isValid()).toBeTruthy();
    expect(validator.isSleeping()).toBeTruthy();

    validator.name = null;
    expect(await validator.isValid()).toBeFalsy();
    expect(await validator.runBang()).toBeFalsy();
    expect(validator.isSleeping()).toBeTruthy();

    await validator.reload();
    expect(validator.isRunning()).toBeFalsy();
    expect(validator.isSleeping()).toBeTruthy();

    validator.name = "another name";
    expect(await validator.isValid()).toBeTruthy();
    expect(await validator.runBang()).toBeTruthy();
    expect(validator.isRunning()).toBeTruthy();

    await validator.reload();
    expect(validator.isRunning()).toBeTruthy();
    expect(validator.isSleeping()).toBeFalsy();
  });

  it("should store states for invalid models if configured", async () => {
    let persistor = await MultipleInvalidPersistor.create({ name: "name" });
    expect(await persistor.isValid()).toBeTruthy();
    expect(persistor.isSleeping()).toBeTruthy();

    persistor.name = null;
    expect(await persistor.isValid()).toBeFalsy();
    expect(await persistor.runBang()).toBeTruthy();
    expect(persistor.isRunning()).toBeTruthy();

    persistor = await MultipleInvalidPersistor.find(persistor.id);
    await persistor.isValid();
    expect(await persistor.isValid()).toBeTruthy();
    expect(persistor.isRunning()).toBeTruthy();
    expect(persistor.isSleeping()).toBeFalsy();

    await persistor.reload();
    expect(persistor.isRunning()).toBeTruthy();
    expect(persistor.isSleeping()).toBeFalsy();
  });

  let worker: any;

  beforeEach(async () => {
    worker = await Worker.createBang({ name: "worker", status: "sleeping" });
  });

  describe("transactions", () => {
    let transactor: any;

    beforeEach(async () => {
      transactor = await MultipleTransactor.createBang({ name: "transactor", worker });
    });

    it("should rollback all changes", async () => {
      expect(transactor.isSleeping()).toBeTruthy();
      expect(worker.status).toBe("sleeping");

      await expect(transactor.runBang()).rejects.toThrow("failed on purpose");
      expect(transactor.isRunning()).toBeTruthy();
      expect((await worker.reload()).status).toBe("sleeping");
    });

    describe("nested transactions", () => {
      it("should rollback all changes in nested transaction", async () => {
        expect(transactor.isSleeping()).toBeTruthy();
        expect(worker.status).toBe("sleeping");

        await Worker.transaction(async () => {
          await expect(transactor.runBang()).rejects.toThrow("failed on purpose");
        });

        expect(transactor.isRunning()).toBeTruthy();
        expect((await worker.reload()).status).toBe("sleeping");
      });

      it("should only rollback changes in the main transaction not the nested one", async () => {
        StateMachineStore.fetch(MultipleTransactor)!.machine(
          "left",
        )!.config.requiresNewTransaction = false;

        expect(transactor.isSleeping()).toBeTruthy();
        expect(worker.status).toBe("sleeping");

        await Worker.transaction(async () => {
          await expect(transactor.runBang()).rejects.toThrow("failed on purpose");
        });

        expect(transactor.isRunning()).toBeTruthy();
        expect((await worker.reload()).status).toBe("running");
      });
    });

    describe("after_commit callback", () => {
      it("should fire :after_commit if transaction was successful", async () => {
        const validator = await MultipleValidator.create({ name: "name" });
        expect(validator.isSleeping()).toBeTruthy();

        await validator.runBang();
        expect(validator.isRunning()).toBeTruthy();
        expect(validator.name).toBe("name changed");

        await validator.sleepBang("sleeper");
        expect(validator.isSleeping()).toBeTruthy();
        expect(validator.name).toBe("sleeper");
      });

      it("should not fire :after_commit if transaction failed", async () => {
        const validator = await MultipleValidator.create({ name: "name" });
        await expect(validator.failBang()).rejects.toThrow("failed on purpose");
        expect(validator.name).toBe("name");
      });

      it("should not fire if not saving", async () => {
        const validator = await MultipleValidator.create({ name: "name" });
        expect(validator.isSleeping()).toBeTruthy();
        await validator.run();
        expect(validator.isRunning()).toBeTruthy();
        expect(validator.name).toBe("name");
      });
    });

    describe("when not persisting", () => {
      it("should not rollback all changes", async () => {
        expect(transactor.isSleeping()).toBeTruthy();
        expect(worker.status).toBe("sleeping");

        await expect(transactor.run()).rejects.toThrow("failed on purpose");
        expect(transactor.isRunning()).toBeTruthy();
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
    const validator = await MultipleValidator.create({ name: "name" });
    validator.status = "invalid_state";
    expect(await validator.save()).toBeFalsy();
    await expect(validator.saveBang()).rejects.toThrow(RecordInvalid);

    await validator.reload();
    expect(validator.isSleeping()).toBeTruthy();
  });

  it("should store invalid states if configured", async () => {
    const persistor = await MultipleInvalidPersistor.create({ name: "name" });
    persistor.status = "invalid_state";
    expect(await persistor.save()).toBeTruthy();

    await persistor.reload();
    expect(persistor.status).toBe("invalid_state");
  });
});

describe("complex example", () => {
  it("works", async () => {
    const record = new ComplexActiveRecordExample();
    expect(record.aasm("left").currentState).toBe("one");
    expect(record.left).toBe("one");
    expect(record.aasm("right").currentState).toBe("alpha");
    expect(record.right).toBe("alpha");

    await record.saveBang();
    expect(record.aasm("left").currentState).toBe("one");
    expect(record.left).toBe("one");
    expect(record.aasm("right").currentState).toBe("alpha");
    expect(record.right).toBe("alpha");
    await record.reload();
    expect(record.aasm("left").currentState).toBe("one");
    expect(record.left).toBe("one");
    expect(record.aasm("right").currentState).toBe("alpha");
    expect(record.right).toBe("alpha");

    await record.incrementBang();
    expect(record.aasm("left").currentState).toBe("two");
    expect(record.left).toBe("two");
    expect(record.aasm("right").currentState).toBe("alpha");
    expect(record.right).toBe("alpha");
    await record.reload();
    expect(record.aasm("left").currentState).toBe("two");
    expect(record.left).toBe("two");
    expect(record.aasm("right").currentState).toBe("alpha");
    expect(record.right).toBe("alpha");

    await record.levelUpBang();
    expect(record.aasm("left").currentState).toBe("two");
    expect(record.left).toBe("two");
    expect(record.aasm("right").currentState).toBe("beta");
    expect(record.right).toBe("beta");
    await record.reload();
    expect(record.aasm("left").currentState).toBe("two");
    expect(record.left).toBe("two");
    expect(record.aasm("right").currentState).toBe("beta");
    expect(record.right).toBe("beta");

    await record.incrementBang();
    await expect(record.incrementBang()).rejects.toThrow(InvalidTransition);
    expect(record.aasm("left").currentState).toBe("three");
    expect(record.left).toBe("three");
    expect(record.aasm("right").currentState).toBe("beta");
    expect(record.right).toBe("beta");
    await record.reload();
    expect(record.aasm("left").currentState).toBe("three");
    expect(record.left).toBe("three");
    expect(record.aasm("right").currentState).toBe("beta");
    expect(record.right).toBe("beta");

    await record.levelUpBang();
    expect(record.aasm("left").currentState).toBe("three");
    expect(record.left).toBe("three");
    expect(record.aasm("right").currentState).toBe("gamma");
    expect(record.right).toBe("gamma");
    await record.reload();
    expect(record.aasm("left").currentState).toBe("three");
    expect(record.left).toBe("three");
    expect(record.aasm("right").currentState).toBe("gamma");
    expect(record.right).toBe("gamma");

    await record.levelDown();
    expect(record.aasm("left").currentState).toBe("three");
    expect(record.left).toBe("three");
    expect(record.aasm("right").currentState).toBe("beta");
    expect(record.right).toBe("beta");
    await record.reload();
    expect(record.aasm("left").currentState).toBe("three");
    expect(record.left).toBe("three");
    expect(record.aasm("right").currentState).toBe("gamma");
    expect(record.right).toBe("gamma");

    await record.levelDown();
    expect(record.aasm("left").currentState).toBe("three");
    expect(record.left).toBe("three");
    expect(record.aasm("right").currentState).toBe("beta");
    expect(record.right).toBe("beta");
    await record.resetBang();
    expect(record.aasm("left").currentState).toBe("one");
    expect(record.left).toBe("one");
    expect(record.aasm("right").currentState).toBe("beta");
    expect(record.right).toBe("beta");
  });
});
