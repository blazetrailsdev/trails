import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjClass, rtest } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { blockArg } from "@blazetrails/ruby-compat/string/support";
import type { FireEventOptions } from "../aasm.js";
import { Base as AASMBase } from "../base.js";
import type { Configuration } from "../configuration.js";
import type { AASMClass, AASMRecord } from "../namespaces.js";
import { StateMachineStore } from "../state-machine-store.js";

/** @noRailsEquivalent PERMANENT */
export interface ORMRecord extends AASMRecord {
  aasmSave(): Promise<boolean | undefined>;
  aasmRaiseInvalidRecord(): void;
  aasmUpdateColumn(attributeName: string, value: unknown): Promise<boolean>;
  /** @returnsUnknown PERMANENT */
  aasmReadAttribute(name: string): unknown;
  /** @returnsUnknown PERMANENT */
  aasmWriteAttribute(name: string, value: unknown): unknown;
  aasmTransaction<T>(
    requiresNew: boolean | null,
    requiresLock: boolean | string | null,
    block: () => Promise<T>,
  ): Promise<T | undefined>;
  isAasmSupportsTransactions(): boolean;
  aasmExecuteAfterCommit(block: () => Promise<void>): Promise<void>;
  /** @returnsUnknown PERMANENT */
  aasmWriteStateAttribute(state: string, name?: string): unknown;
  /** @returnsUnknown PERMANENT */
  aasmRawAttributeValue(state: string, name?: string): unknown;
  aasmRollback(name: string, oldValue: unknown): false;
  aasmWhinyPersistence(stateMachineName: string): boolean | null;
  aasmSkippingValidations(stateMachineName: string): boolean | null;
  isUseTransactions(stateMachineName: string): boolean | null;
  isRequiresNew(stateMachineName: string): boolean | null;
  isRequiresLock(stateMachineName: string): boolean | string | null;
}

export const ORM = {
  async aasmWriteState(
    this: ORMRecord,
    state: string,
    name = "default",
  ): Promise<boolean | undefined> {
    const attributeName = (this.constructor as AASMClass).aasm(name).attributeName();
    const oldValue = this.aasmReadAttribute(attributeName);
    this.aasmWriteStateAttribute(state, name);

    const success = this.aasmSkippingValidations(name)
      ? await this.aasmUpdateColumn(attributeName, this.aasmRawAttributeValue(state, name))
      : await this.aasmSave();

    if (!rtest(success)) {
      this.aasmRollback(name, oldValue);
      if (this.aasmWhinyPersistence(name)) this.aasmRaiseInvalidRecord();
    }

    return success;
  },

  /** @returnsUnknown PERMANENT */
  aasmWriteStateWithoutPersistence(this: ORMRecord, state: string, name = "default"): unknown {
    return this.aasmWriteStateAttribute(state, name);
  },

  /** @internal */
  async aasmSave(): Promise<boolean | undefined> {
    throw new RuntimeError("Define #aasm_save_without_error in the AASM Persistence class.");
  },

  /** @internal */
  aasmRaiseInvalidRecord(): void {
    throw new RuntimeError("Define #aasm_raise_invalid_record in the AASM Persistence class.");
  },

  /** @internal */
  async aasmUpdateColumn(_attributeName: string, _value: unknown): Promise<boolean> {
    throw new RuntimeError("Define #aasm_update_column in the AASM Persistence class.");
  },

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  aasmReadAttribute(_name: string): unknown {
    throw new RuntimeError("Define #aasm_read_attribute the AASM Persistence class.");
  },

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  aasmWriteAttribute(_name: string, _value: unknown): unknown {
    throw new RuntimeError("Define #aasm_write_attribute in the AASM Persistence class.");
  },

  /** @internal */
  async aasmTransaction<T>(
    _requiresNew: boolean | null,
    _requiresLock: boolean | string | null,
    _block: () => Promise<T>,
  ): Promise<T | undefined> {
    throw new RuntimeError("Define #aasm_transaction the AASM Persistence class.");
  },

  /** @internal */
  isAasmSupportsTransactions(): boolean {
    return true;
  },

  /** @internal */
  async aasmExecuteAfterCommit(block: () => Promise<void>): Promise<void> {
    await block();
  },

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  aasmWriteStateAttribute(this: ORMRecord, state: string, name = "default"): unknown {
    return this.aasmWriteAttribute(
      (this.constructor as AASMClass).aasm(name).attributeName(),
      this.aasmRawAttributeValue(state, name),
    );
  },

  /** @internal */
  aasmRawAttributeValue(state: string, _name = "default"): string {
    return state;
  },

  /** @internal */
  aasmRollback(this: ORMRecord, name: string, oldValue: unknown): false {
    this.aasmWriteAttribute((this.constructor as AASMClass).aasm(name).attributeName(), oldValue);
    return false;
  },

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  aasmWhinyPersistence(this: ORMRecord, stateMachineName: string): boolean | null {
    return StateMachineStore.fetch(rbObjClass(this), true).machine(stateMachineName)!.config
      .whinyPersistence;
  },

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  aasmSkippingValidations(this: ORMRecord, stateMachineName: string): boolean | null {
    const { config } = StateMachineStore.fetch(rbObjClass(this), true).machine(stateMachineName)!;
    return (
      (Fiber.get<ReadonlySet<Configuration>>(AASMBase.SKIP_VALIDATION_KEY)?.has(config) ?? false) ||
      config.skipValidationOnSave
    );
  },

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  isUseTransactions(this: ORMRecord, stateMachineName: string): boolean | null {
    return StateMachineStore.fetch(rbObjClass(this), true).machine(stateMachineName)!.config
      .useTransactions;
  },

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  isRequiresNew(this: ORMRecord, stateMachineName: string): boolean | null {
    return StateMachineStore.fetch(rbObjClass(this), true).machine(stateMachineName)!.config
      .requiresNewTransaction;
  },

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  isRequiresLock(this: ORMRecord, stateMachineName: string): boolean | string | null {
    return StateMachineStore.fetch(rbObjClass(this), true).machine(stateMachineName)!.config
      .requiresLock;
  },

  /** @internal */
  async aasmFireEvent(
    this: ORMRecord,
    stateMachineName: string,
    name: string,
    options: FireEventOptions,
    ...args: unknown[] | [...unknown[], () => unknown]
  ): Promise<boolean> {
    let block: ReturnType<typeof blockArg>[1];
    [args, block] = blockArg(args);
    const superFn = (): Promise<boolean> =>
      rbCallSuper(
        this,
        ORM.aasmFireEvent,
        stateMachineName,
        name,
        options,
        ...args,
        ...(block ? [block] : []),
      ) as Promise<boolean>;
    if (!(this.isAasmSupportsTransactions() && options.persist)) return superFn();

    const event = (this.constructor as AASMClass).aasm(stateMachineName).stateMachine.events[name];
    await event.fireCallbacks("beforeTransaction", this, ...args);
    await event.fireGlobalCallbacks("beforeAllTransactions", this, ...args);

    try {
      const success =
        options.persist && rtest(this.isUseTransactions(stateMachineName))
          ? await this.aasmTransaction(
              this.isRequiresNew(stateMachineName),
              this.isRequiresLock(stateMachineName),
              superFn,
            )
          : await superFn();

      if (
        success &&
        Object.keys(event.options).some((key) => ["afterCommit", "afterAllCommits"].includes(key))
      ) {
        await this.aasmExecuteAfterCommit(async () => {
          await event.fireCallbacks("afterCommit", this, ...args);
          await event.fireGlobalCallbacks("afterAllCommits", this, ...args);
        });
      }

      return success as boolean;
    } finally {
      await event.fireCallbacks("afterTransaction", this, ...args);
      await event.fireGlobalCallbacks("afterAllTransactions", this, ...args);
    }
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ORM, null, "AASM::Persistence::ORM"]]);
