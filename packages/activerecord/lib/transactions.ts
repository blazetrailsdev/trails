import { loadSerializedAttributes } from "./type/serialized.js";
import type { AbstractModel, Base } from "./base.js";
import type { Transaction } from "./transaction.js";

import {
  ArgumentError,
  Model,
  type AttributeSet,
  type CallbackObject,
} from "@blazetrails/activemodel";
import {
  extractOptionsBang,
  included,
  IsolatedExecutionState,
  kernelArray,
  type CallbackChain,
  type Callbacks,
  type Extended,
  type FilterListEntry,
} from "@blazetrails/activesupport";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import type { TouchArgs } from "./timestamp.js";
import { Rollback, TransactionIsolationError } from "./errors.js";
import type { ConnectionPool } from "./connection-adapters/abstract/connection-pool.js";
export { Rollback };

import { transaction as dbTransaction } from "./connection-adapters/abstract/database-statements.js";
import {
  defaultTransactionIsolationLevel,
  runAfterTransactionCallbacksInOrderDefined,
} from "./active-record.js";

type TransactionAction = "create" | "update" | "destroy";

/** @internal */
export interface TransactionRecordState {
  id: unknown;
  newRecord: boolean;
  previouslyNewRecord: boolean;
  destroyed: boolean;
  attributes: AttributeSet;
  frozen: boolean;
  level: number;
}

type TransactionsRecord = Omit<
  Base,
  | "_committedAlreadyCalled"
  | "_newRecordBeforeLastCommit"
  | "_triggerUpdateCallback"
  | "_triggerDestroyCallback"
> & {
  _newRecord: boolean;
  _previouslyNewRecord: boolean;
  _destroyed: boolean;
  _attributes: AttributeSet;
  _mutationsFromDatabase?: unknown;
  _mutationsBeforeLastSave?: unknown;
  _startTransactionState?: TransactionRecordState | null;
  _committedAlreadyCalled?: boolean | null;
  _newRecordBeforeLastCommit?: boolean | null;
  _triggerUpdateCallback?: boolean | null;
  _triggerDestroyCallback?: boolean | null;
};

export async function transaction<R>(
  this: AbstractModel,
  fn: (tx: Transaction) => Promise<R> | R,
  options: { isolation?: string; requiresNew?: boolean; joinable?: boolean } = {},
): Promise<R | undefined> {
  return this.withConnection((connection) =>
    (connection.pool as ConnectionPool).withPoolTransactionIsolationLevel(
      defaultTransactionIsolationLevel(),
      connection.isTransactionOpen(),
      () =>
        dbTransaction.call(
          connection as any,
          fn as (tx?: unknown) => Promise<R>,
          options,
        ) as Promise<R | undefined>,
    ),
  );
}

/** @inventedArm fork — PERMANENT */
export function withPoolTransactionIsolationLevel<T>(
  this: AbstractModel,
  isolationLevel: string | null,
  block: () => T,
): T {
  return IsolatedExecutionState.fork(
    `activerecord_pool_transaction_isolation_level_${this.connectionPool().dbConfig.name}`,
    () => {
      let oldLevel: string | null = null;
      return rbEnsure(
        () => {
          if (this.currentTransaction().isOpen()) {
            throw new TransactionIsolationError(
              "cannot set default isolation level while transaction is open",
            );
          }

          oldLevel = this.connectionPool().poolTransactionIsolationLevel;
          this.connectionPool().poolTransactionIsolationLevel = isolationLevel;
          return block();
        },
        () => {
          this.connectionPool().poolTransactionIsolationLevel = oldLevel;
        },
      );
    },
  );
}

export function poolTransactionIsolationLevel(this: AbstractModel): string | null {
  return this.connectionPool().poolTransactionIsolationLevel;
}

type CallbackFn = (...args: any[]) => any;

type TransactionCallbackFilter<T extends AbstractModel> =
  ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>) | CallbackObject | string;
type TransactionCallbackArgs<T extends AbstractModel> = (
  TransactionCallbackFilter<T> | CallbackOptions
)[];
type CallbackOptions = {
  on?: string | string[];
  if?: CallbackFn | CallbackFn[];
  unless?: CallbackFn | CallbackFn[];
  prepend?: boolean;
};

export const Transactions = {
  [included](base: typeof Model): void {
    (base as typeof Model & Extended<typeof Callbacks.ClassMethods>).defineCallbacks(
      "commit",
      "rollback",
      "before_commit",
      { scope: ["kind", "name"] },
    );
  },
  committedBang,
  rolledbackBang,
  isTriggerTransactionalCallbacks,
  withTransactionReturningStatus,
  addToTransaction,
  hasTransactionalCallbacks,
  _committedAlreadyCalled,
  _triggerUpdateCallback,
  _triggerDestroyCallback,
  clearTransactionRecordState,
  rememberTransactionRecordState,
  restoreTransactionRecordState,
  isTransactionIncludeAnyAction,
};

export function beforeCommit<T extends AbstractModel>(
  this: T,
  ...args: TransactionCallbackArgs<T>
): unknown[] {
  setOptionsForCallbacksBang("before", args);
  return setCallback.call(this, "before_commit", "before", ...args);
}

export function afterCommit<T extends AbstractModel>(
  this: T,
  ...args: TransactionCallbackArgs<T>
): unknown[] {
  setOptionsForCallbacksBang("after", args);
  return setCallback.call(this, "commit", "after", ...args);
}

export function afterSaveCommit<T extends AbstractModel>(
  this: T,
  ...args: TransactionCallbackArgs<T>
): unknown[] {
  setOptionsForCallbacksBang("after", args, { on: ["create", "update"] });
  return setCallback.call(this, "commit", "after", ...args);
}

export function afterCreateCommit<T extends AbstractModel>(
  this: T,
  ...args: TransactionCallbackArgs<T>
): unknown[] {
  setOptionsForCallbacksBang("after", args, { on: "create" });
  return setCallback.call(this, "commit", "after", ...args);
}

export function afterUpdateCommit<T extends AbstractModel>(
  this: T,
  ...args: TransactionCallbackArgs<T>
): unknown[] {
  setOptionsForCallbacksBang("after", args, { on: "update" });
  return setCallback.call(this, "commit", "after", ...args);
}

export function afterDestroyCommit<T extends AbstractModel>(
  this: T,
  ...args: TransactionCallbackArgs<T>
): unknown[] {
  setOptionsForCallbacksBang("after", args, { on: "destroy" });
  return setCallback.call(this, "commit", "after", ...args);
}

export function afterRollback<T extends AbstractModel>(
  this: T,
  ...args: TransactionCallbackArgs<T>
): unknown[] {
  setOptionsForCallbacksBang("after", args);
  return setCallback.call(this, "rollback", "after", ...args);
}

export function setCallback<T extends AbstractModel>(
  this: T,
  name: string,
  ...filterList: FilterListEntry<any>[]
): ReturnType<(typeof Model)["setCallback"]> {
  const block = rbBlockGivenP(filterList[filterList.length - 1]) ? [filterList.pop()] : [];
  const extracted = extractOptionsBang(filterList);
  const rest = filterList;
  const options = { ...extracted } as Record<string, unknown>;

  if ((name === "commit" || name === "rollback") && rtest(options.on)) {
    const fireOn = kernelArray(options.on) as string[];
    assertValidTransactionAction(fireOn);
    options.if = [
      (record: Base): boolean => isTransactionIncludeAnyAction.call(record, fireOn),
      ...kernelArray(options.if),
    ];
  }
  delete options.on;

  return (
    Model.setCallback as (
      this: T,
      name: string,
      ...args: unknown[]
    ) => ReturnType<(typeof Model)["setCallback"]>
  ).call(this, name, ...rest, options, ...block);
}

export async function beforeCommittedBang(this: Base): Promise<void> {
  await this._runBeforeCommitCallbacks();
}

export async function committedBang(
  this: TransactionsRecord,
  { shouldRunCallbacks = true }: { shouldRunCallbacks?: boolean } = {},
): Promise<void> {
  this._startTransactionState = null;
  try {
    if (shouldRunCallbacks && isTriggerTransactionalCallbacks.call(this)) {
      this._committedAlreadyCalled = true;
      await this._runCommitCallbacks();
    }
  } finally {
    this._committedAlreadyCalled = false;
    this._triggerUpdateCallback = false;
    this._triggerDestroyCallback = false;
  }
}

export async function rolledbackBang(
  this: TransactionsRecord,
  {
    forceRestoreState = false,
    shouldRunCallbacks = true,
  }: { forceRestoreState?: boolean; shouldRunCallbacks?: boolean } = {},
): Promise<void> {
  try {
    if (shouldRunCallbacks && isTriggerTransactionalCallbacks.call(this)) {
      await this._runRollbackCallbacks();
    }
  } finally {
    this.restoreTransactionRecordState(forceRestoreState);
    clearTransactionRecordState.call(this);
    if (forceRestoreState) {
      this._startTransactionState = null;
      this._triggerUpdateCallback = false;
      this._triggerDestroyCallback = false;
    }
  }
}

/** @internal */
export function rememberTransactionRecordState(this: TransactionsRecord): void {
  this._startTransactionState ||= {
    id: this.id,
    newRecord: this._newRecord,
    previouslyNewRecord: this._previouslyNewRecord,
    destroyed: this._destroyed,
    attributes: this._attributes,
    frozen: this.isFrozen(),
    level: 0,
  };
  this._startTransactionState.level += 1;

  if (this._committedAlreadyCalled) {
    this._newRecordBeforeLastCommit = false;
  } else {
    this._newRecordBeforeLastCommit = this._startTransactionState.newRecord;
  }
}

/** @internal */
export function restoreTransactionRecordState(
  this: TransactionsRecord,
  forceRestoreState = false,
): void {
  const restoreState = this._startTransactionState;
  if (restoreState) {
    if (forceRestoreState || restoreState.level <= 1) {
      this._newRecord = restoreState.newRecord;
      this._previouslyNewRecord = restoreState.previouslyNewRecord;
      this._destroyed = restoreState.destroyed;
      this._attributes = restoreState.attributes.map((attr) => {
        const value = this._attributes.fetchValue(attr.name!);
        if (attr.value() !== value) attr = attr.withValueFromUser(value);
        return attr;
      });
      this._mutationsFromDatabase = null;
      this._mutationsBeforeLastSave = null;
      const ctor = this.constructor;
      const primaryKey = ctor.primaryKey;
      if (ctor.isCompositePrimaryKey()) {
        const cols = primaryKey as string[];
        const savedId = restoreState.id as unknown[];
        if (cols.some((col, i) => this._attributes.fetchValue(col) !== savedId[i])) {
          cols.forEach((col, i) => {
            this._attributes.writeFromUser(col, savedId[i]);
          });
        }
      } else {
        if (this._attributes.fetchValue(primaryKey as string) !== restoreState.id) {
          this._attributes.writeFromUser(primaryKey as string, restoreState.id);
        }
      }

      if (restoreState.frozen) this._attributes.freeze();
    }
  }
}

export function destroy<T>(this: Base, superFn: () => Promise<T>): Promise<T> {
  return withTransactionReturningStatus.call(this, superFn) as Promise<T>;
}

/**
 * @inventedArm ensureSchemaLoaded — PERMANENT
 * @inventedArm loadSerializedAttributes — PERMANENT
 * @inventedArm if — PERMANENT
 * @inventedArm reverseMergeBang — PERMANENT
 */
export async function save<T>(this: Base, superFn: () => Promise<T>): Promise<T> {
  const klass = this.constructor;
  await klass.ensureSchemaLoaded();
  if (this.isNewRecord() && this._builtBeforeSchemaLoad === true) {
    this._builtBeforeSchemaLoad = false;
    this._attributes.reverseMergeBang(klass._defaultAttributes().deepDup());
  }
  await loadSerializedAttributes(this);
  return withTransactionReturningStatus.call(this, superFn) as Promise<T>;
}

/**
 * @inventedArm ensureSchemaLoaded — PERMANENT
 * @inventedArm loadSerializedAttributes — PERMANENT
 * @inventedArm if — PERMANENT
 * @inventedArm reverseMergeBang — PERMANENT
 */
export async function saveBang<T>(this: Base, superFn: () => Promise<T>): Promise<T> {
  const klass = this.constructor;
  await klass.ensureSchemaLoaded();
  if (this.isNewRecord() && this._builtBeforeSchemaLoad === true) {
    this._builtBeforeSchemaLoad = false;
    this._attributes.reverseMergeBang(klass._defaultAttributes().deepDup());
  }
  await loadSerializedAttributes(this);
  return withTransactionReturningStatus.call(this, superFn) as Promise<T>;
}

export function touch(this: Base, ...names: TouchArgs): Promise<boolean> {
  return withTransactionReturningStatus.call(
    this,
    () => rbCallSuper(this, touch, ...names) as Promise<boolean>,
  ) as Promise<boolean>;
}

export async function withTransactionReturningStatus<T>(
  this: Base,
  fn: () => Promise<T>,
): Promise<T> {
  return this.constructor.withConnection((connection) =>
    (connection.pool as ConnectionPool).withPoolTransactionIsolationLevel(
      defaultTransactionIsolationLevel(),
      connection.isTransactionOpen(),
      async () => {
        let status: T;
        const ensureFinalize = !connection.isTransactionOpen();

        await dbTransaction.call(connection as any, async () => {
          await addToTransaction.call(this, ensureFinalize || hasTransactionalCallbacks.call(this));
          rememberTransactionRecordState.call(this);

          status = await fn();
          if (status === false || status == null) throw new Rollback();
        });
        this._lastTransactionReturnStatus = status!;
        return status!;
      },
    ),
  );
}

export function isTriggerTransactionalCallbacks(this: TransactionsRecord): boolean {
  const newBeforeLastCommit = this._newRecordBeforeLastCommit === true;
  const triggerUpdate = this._triggerUpdateCallback === true;
  const triggerDestroy = this._triggerDestroyCallback === true;
  return (
    ((newBeforeLastCommit || triggerUpdate) && this.isPersisted()) ||
    (triggerDestroy && this.isDestroyed())
  );
}

/** @internal */
export function _committedAlreadyCalled(this: TransactionsRecord): boolean | null {
  return this._committedAlreadyCalled ?? null;
}

/** @internal */
export function _triggerUpdateCallback(this: TransactionsRecord): boolean | null {
  return this._triggerUpdateCallback ?? null;
}

/** @internal */
export function _triggerDestroyCallback(this: TransactionsRecord): boolean | null {
  return this._triggerDestroyCallback ?? null;
}

/** @internal */
export function clearTransactionRecordState(this: TransactionsRecord): void {
  if (!this._startTransactionState) return;
  this._startTransactionState.level -= 1;
  if (this._startTransactionState.level < 1) this._startTransactionState = null;
}

/** @internal */
export function isTransactionIncludeAnyAction(
  this: TransactionsRecord,
  actions: string[],
): boolean {
  return actions.some((action) => {
    switch (action) {
      case "create":
        return this.isPersisted() && this._newRecordBeforeLastCommit === true;
      case "update":
        return (
          !(this._newRecordBeforeLastCommit || this.isDestroyed()) &&
          this._triggerUpdateCallback === true
        );
      case "destroy":
        return this._triggerDestroyCallback === true;
      default:
        return false;
    }
  });
}

/** @internal */
export async function addToTransaction(this: Base, ensureFinalize = true): Promise<void> {
  const ctor = this.constructor as any;
  await ctor.withConnection((connection: any) => {
    connection?.addTransactionRecord?.(this, ensureFinalize);
  });
}

/** @internal */
export function hasTransactionalCallbacks(this: Base): boolean {
  const self = this as unknown as Record<
    "_rollbackCallbacks" | "_commitCallbacks" | "_beforeCommitCallbacks",
    CallbackChain
  >;
  return (
    !self._rollbackCallbacks.isEmpty ||
    !self._commitCallbacks.isEmpty ||
    !self._beforeCommitCallbacks.isEmpty
  );
}

const VALID_TRANSACTION_ACTIONS = new Set(["create", "update", "destroy"]);

/** @internal */
export function setOptionsForCallbacksBang(
  position: "before" | "after",
  args: unknown[],
  enforcedOptions: Record<string, unknown> = {},
): void {
  const options = extractOptionsBang(args);
  Object.assign(enforcedOptions, enforcedPrependOption(position, options));
  Object.assign(options, enforcedOptions);

  args.push(options);

  if (rtest(options.on)) {
    const fireOn = kernelArray(options.on) as string[];
    assertValidTransactionAction(fireOn);
    options.if = [
      (record: Base): boolean => isTransactionIncludeAnyAction.call(record, fireOn),
      ...kernelArray(options.if),
    ];
  }
}

/** @internal */
function enforcedPrependOption(
  position: "before" | "after",
  options: Record<string, unknown>,
): Record<string, unknown> {
  if (position === "after" && runAfterTransactionCallbacksInOrderDefined()) {
    return { prepend: !rtest(options.prepend) };
  } else {
    return {};
  }
}

/** @internal */
function assertValidTransactionAction(actions: string[]): void {
  const invalid = actions.filter((a) => !VALID_TRANSACTION_ACTIONS.has(a));
  if (invalid.length > 0) {
    throw new ArgumentError(
      `:on conditions for after_commit and after_rollback callbacks have to be one of [:create, :destroy, :update]`,
    );
  }
}

Object.assign(Transactions, {
  beforeCommittedBang,
  touch,
});
