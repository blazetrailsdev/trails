import type { AbstractModel, Base } from "./base.js";
import type { CallbackConditions, CallbackObject } from "@blazetrails/activemodel";
import { RecordNotDestroyed } from "./errors.js";
import { include, included } from "@blazetrails/activesupport";
import { Callbacks as ActiveModelCallbacks, ValidationsCallbacks } from "@blazetrails/activemodel";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import type { TouchArgs } from "./timestamp.js";
import { _createRecord as counterCacheCreateRecord } from "./counter-cache.js";
import { _createRecord as lockingCreateRecord } from "./locking/optimistic.js";
import { _createRecord as encryptableRecordCreateRecord } from "./encryption/encryptable-record.js";
import { recordUpdateTimestamps } from "./timestamp.js";
import { _createRecord as persistenceCreateRecord, Persistence } from "./persistence.js";
import {
  _createRecord as dirtyCreateRecord,
  _updateRecord as dirtyUpdateRecord,
} from "./attribute-methods/dirty.js";

type ModelCtor = typeof Base;

export const Callbacks = {
  [included](base: ModelCtor): void {
    include(base, ValidationsCallbacks);

    base.defineModelCallbacks("initialize", "find", { only: "after", strict: "sync" });
    base.defineModelCallbacks("touch", { only: "after" });
    base.defineModelCallbacks("save", "create", "update", "destroy");
  },
};

export interface ClassMethods {
  afterInitialize: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  afterFind: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  afterTouch: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  beforeSave: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  aroundSave: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>, proceed: () => void | Promise<void>) => void | Promise<void>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  afterSave: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  beforeCreate: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  aroundCreate: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>, proceed: () => void | Promise<void>) => void | Promise<void>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  afterCreate: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  beforeUpdate: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  aroundUpdate: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>, proceed: () => void | Promise<void>) => void | Promise<void>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  afterUpdate: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  beforeDestroy: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  aroundDestroy: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>, proceed: () => void | Promise<void>) => void | Promise<void>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;

  afterDestroy: <T extends AbstractModel>(
    this: T,
    fn:
      | ((record: InstanceType<T>) => void | boolean | Promise<void | boolean>)
      | CallbackObject
      | string,
    conditions?: CallbackConditions<InstanceType<T>>,
  ) => void;
}

export const ClassMethods = {};
include(ClassMethods, ActiveModelCallbacks);

export async function destroy<T>(this: any, superFn: () => Promise<T>): Promise<T | boolean> {
  this._destroyCallbackAlreadyCalled ||= false;
  if (this._destroyCallbackAlreadyCalled) return true;
  this._destroyCallbackAlreadyCalled = true;
  try {
    return (await this._runDestroyCallbacks(superFn)) as T | boolean;
  } catch (e) {
    if (!(e instanceof RecordNotDestroyed)) throw e;
    this._associationDestroyException = e;
    return false;
  } finally {
    this._destroyCallbackAlreadyCalled = false;
  }
}

export function touch(this: Base, ...names: TouchArgs): Promise<boolean> {
  return this._runTouchCallbacks(() => rbCallSuper(this, touch, ...names)) as Promise<boolean>;
}

export function incrementBang<T>(
  this: Base,
  attribute: string,
  by: number = 1,
  options: { touch?: unknown } = {},
): Promise<T> {
  return rtest(options.touch)
    ? (this._runTouchCallbacks(() =>
        rbCallSuper(this, incrementBang, attribute, by, options),
      ) as Promise<T>)
    : (rbCallSuper(this, incrementBang, attribute, by, options) as Promise<T>);
}

/** @internal */
export function createOrUpdate(this: Base, superFn: () => Promise<boolean>): Promise<boolean> {
  return this._runSaveCallbacks(superFn) as Promise<boolean>;
}

/** @internal */
export async function _createRecord(
  this: any,
  attributeNames?: string[],
  block?: (record: any) => void,
): Promise<unknown> {
  return await this._runCreateCallbacks(() =>
    dirtyCreateRecord.call(this, attributeNames, (names: string[]) =>
      encryptableRecordCreateRecord.call(
        this,
        names,
        (encryptedNames: string[]) =>
          lockingCreateRecord.call(this, encryptedNames, (lockedNames: string[]) =>
            counterCacheCreateRecord.call(this, lockedNames, (names2: string[]) =>
              persistenceCreateRecord.call(this, names2, block),
            ),
          ) as Promise<unknown>,
      ),
    ),
  );
}

/** @internal */
export async function _updateRecord(
  this: any,
  attributeNames?: string[],
  block?: (record: any) => void,
): Promise<unknown> {
  return await this._runUpdateCallbacks(() =>
    recordUpdateTimestamps.call(this, () =>
      dirtyUpdateRecord.call(this, attributeNames, (names: string[]) =>
        Persistence._updateRecord.call(this, names, block),
      ),
    ),
  );
}

Object.assign(Callbacks, {
  touch,
  incrementBang,
});
