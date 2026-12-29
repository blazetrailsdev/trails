import type { Base as ActiveRecordBase } from "@blazetrails/activerecord";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { extend, include, included, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { camelized, rbFSend, rbModToS, rbObjClass, rtest } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { AASMClass } from "../namespaces.js";
import { StateMachineStore } from "../state-machine-store.js";
import { Base } from "./base.js";
import { ORM, type ORMRecord } from "./orm.js";

type RecordClass = AASMClass & typeof ActiveRecordBase;
interface PersistenceMethods extends ORMRecord {
  aasmEnum(name?: string): string | null;
  aasmColumnLooksLikeEnum(name?: string): boolean;
  aasmGuessEnumMethod(name?: string): string;
  isAasmColumnIsBlank(stateMachineName: string): boolean;
  isAasmInvalidState(stateMachineName: string): boolean;
}
type PersistenceRecord = ActiveRecordBase & PersistenceMethods;

export const ClassMethods = {
  aasmCreateScope(this: RecordClass, stateMachineName: string, scopeName: string): void {
    const conditions = { [this.aasm(stateMachineName).attributeName()]: scopeName };
    this.scope(camelized(scopeName), function () {
      return this.where({ [(this.model as RecordClass).tableName as string]: conditions });
    });
  },
};

export const InstanceMethods = {
  /** @internal */
  async aasmExecuteAfterCommit(this: PersistenceRecord, block: () => Promise<void>): Promise<void> {
    await (rbObjClass(this) as RecordClass).currentTransaction().afterCommit(block);
  },

  /** @internal */
  aasmRaiseInvalidRecord(this: PersistenceRecord): never {
    const RecordInvalid = constGet(Object, "ActiveRecord::RecordInvalid") as new (
      record: object,
    ) => Error;
    throw new RecordInvalid(this);
  },

  /** @internal */
  async aasmSave(this: PersistenceRecord): Promise<boolean | undefined> {
    return this.save();
  },

  /** @internal */
  async aasmUpdateColumn(
    this: PersistenceRecord,
    attributeName: string,
    value: unknown,
  ): Promise<boolean> {
    const klass = rbObjClass(this) as RecordClass;
    return (
      (await klass
        .unscoped()
        .where({ [klass.primaryKey as string]: this.id })
        .updateAll({ [attributeName]: value })) === 1
    );
  },

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  aasmReadAttribute(this: PersistenceRecord, name: string): unknown {
    return this.readAttribute(name);
  },

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  aasmWriteAttribute(this: PersistenceRecord, name: string, value: unknown): unknown {
    return this.writeAttribute(name, value);
  },

  /** @internal */
  async aasmTransaction<T>(
    this: PersistenceRecord,
    requiresNew: boolean | null,
    requiresLock: boolean | string | null,
    block: () => Promise<T>,
  ): Promise<T | undefined> {
    return (rbObjClass(this) as RecordClass).transaction(
      async () => {
        if (requiresLock != null && requiresLock !== false) await this.lockBang(requiresLock);
        return block();
      },
      { requiresNew: requiresNew ?? undefined },
    );
  },

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  aasmEnum(this: PersistenceRecord, name = "default"): string | null {
    const { config } = StateMachineStore.fetch(rbObjClass(this), true).machine(name)!;
    switch (config.enum) {
      case false:
        return null;
      case true:
        return this.aasmGuessEnumMethod(name);
      case null:
        return this.aasmColumnLooksLikeEnum(name) ? this.aasmGuessEnumMethod(name) : null;
      default:
        return config.enum;
    }
  },

  /** @internal */
  aasmColumnLooksLikeEnum(this: PersistenceRecord, name = "default"): boolean {
    const columnName = (rbObjClass(this) as RecordClass).aasm(name).attributeName();
    const column = (rbObjClass(this) as RecordClass).columnsHash()[columnName];
    if (column === undefined) {
      throw new NoMethodError(`undefined method '${columnName}' for ${rbModToS(rbObjClass(this))}`);
    }
    return column.type === "integer";
  },

  /** @internal */
  aasmGuessEnumMethod(this: PersistenceRecord, name = "default"): string {
    const { pluralize } = constGet(Object, "ActiveSupport::Inflector") as {
      pluralize(word: string): string;
    };
    return pluralize((rbObjClass(this) as RecordClass).aasm(name).attributeName());
  },

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  aasmRawAttributeValue(this: PersistenceRecord, state: string, name = "default"): unknown {
    const enumName = this.aasmEnum(name);
    if (rtest(enumName)) {
      return hashAref(rbFSend(rbObjClass(this), enumName) as object, state);
    } else {
      return rbCallSuper(this, InstanceMethods.aasmRawAttributeValue, state, name);
    }
  },

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  aasmEnsureInitialState(this: PersistenceRecord): void {
    for (const stateMachineName of StateMachineStore.fetch(rbObjClass(this), true).machineNames) {
      if (this.isAasmColumnIsBlank(stateMachineName)) {
        this.aasm(stateMachineName).enterInitialState();
      }
    }
  },

  /** @internal */
  isAasmColumnIsBlank(this: PersistenceRecord, stateMachineName: string): boolean {
    const attributeName = (rbObjClass(this) as RecordClass).aasm(stateMachineName).attributeName();
    if (!this.attributeNames().includes(attributeName)) return false;
    const value = rbFSend(this, attributeName);
    return typeof value === "string" ? value === "" : !rtest(value);
  },

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  aasmValidateStates(this: PersistenceRecord): void {
    for (const stateMachineName of StateMachineStore.fetch(rbObjClass(this), true).machineNames) {
      if (!rtest(this.aasmSkippingValidations(stateMachineName))) {
        if (this.isAasmInvalidState(stateMachineName)) {
          this.errors.add(
            StateMachineStore.fetch(rbObjClass(this), true).machine(stateMachineName)!.config
              .column!,
            "is invalid",
          );
        }
      }
    }
  },

  /** @internal */
  isAasmInvalidState(this: PersistenceRecord, stateMachineName: string): boolean {
    const { currentState } = this.aasm(stateMachineName);
    return (
      currentState !== null &&
      !this.aasm(stateMachineName)
        .states()
        .some((state) => state.equals(currentState))
    );
  },
};

export const ActiveRecordPersistence = {
  [included](base: RecordClass): void {
    include(base, Base);
    include(base, ORM);
    include(base, InstanceMethods);
    extend(base, ClassMethods);

    base.afterInitialize(":aasmEnsureInitialState");

    base.validate(":aasmValidateStates");
  },
};
Object.defineProperties(ActiveRecordPersistence, {
  ClassMethods: { value: ClassMethods },
  InstanceMethods: { value: InstanceMethods },
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ActiveRecordPersistence, null, "AASM::Persistence::ActiveRecordPersistence"],
  [() => ClassMethods, null, "AASM::Persistence::ActiveRecordPersistence::ClassMethods"],
  [() => InstanceMethods, null, "AASM::Persistence::ActiveRecordPersistence::InstanceMethods"],
]);
