import type { Base } from "../base.js";
import type { Relation, RelationName } from "../relation.js";
import type { AbstractAdapter as DatabaseAdapter } from "../connection-adapters/abstract-adapter.js";
import type { SerializeOptions } from "@blazetrails/activemodel";
import {
  type RenameKeyOptions,
  Concern,
  Delegation as ActiveSupportDelegation,
  inGroups,
  inGroupsOf,
  publicInstanceMethods,
  split,
  toSentence,
  without,
  type XmlBuilder,
} from "@blazetrails/activesupport";
import { toFs, toXml } from "@blazetrails/activesupport/core-ext/array/conversions";
import { NotImplementedError } from "../errors.js";
import { ARRAY_METHOD_TABLE, arySlice } from "@blazetrails/ruby-compat/array";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { Module, extend, include, constSet } from "@blazetrails/ruby-compat/include";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import {
  rbFSend,
  rbClassSuperclass,
  rbModName,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import type { Psych } from "@blazetrails/ruby-compat/psych";
import { ActiveRecord, Associations } from "../namespaces.js";

type FamilyCtor = new (...args: any[]) => any;

export function delegatedClasses(): FamilyCtor[] {
  return [
    ActiveRecord.Relation,
    Associations.CollectionProxy,
    ActiveRecord.AssociationRelation,
    ActiveRecord.DisableJoinsAssociationRelation,
  ];
}

let _uncacheableMethods: Set<string> | undefined;

/** @missingRailsArgs public_instance_methods — PERMANENT */
export function uncacheableMethods(): Set<string> {
  return (_uncacheableMethods ??= Object.freeze(
    new Set(
      without(
        delegatedClasses().flatMap((klass) => publicInstanceMethods(klass)),
        ...publicInstanceMethods(ActiveRecord.Relation),
      ),
    ),
  ));
}

const _relationDelegateCache = new WeakMap<typeof Base, Map<FamilyCtor, FamilyCtor>>();

export class DelegateCache {
  static delegateBaseMethods = true;

  /** @inventedArm if — PERMANENT */
  static relationDelegateClass(this: typeof Base, klass: FamilyCtor): FamilyCtor {
    if (!_relationDelegateCache.get(this)?.has(klass)) {
      DelegateCache.initializeRelationDelegateCache.call(this);
    }
    return _relationDelegateCache.get(this)!.get(klass)!;
  }

  static initializeRelationDelegateCache(this: typeof Base): void {
    const cache = new Map<FamilyCtor, FamilyCtor>();
    _relationDelegateCache.set(this, cache);
    for (const klass of delegatedClasses()) {
      const delegate = class extends klass {} as FamilyCtor;
      include(delegate, ClassSpecificRelation);
      DelegateCache.includeRelationMethods.call(this, delegate);
      const mangledName = rbModName(klass)!.replaceAll("::", "_");
      constSet(this, mangledName, delegate);

      cache.set(klass, delegate);
    }
  }

  static generateRelationMethod(this: typeof Base, method: string): void {
    this.generatedRelationMethods().generateMethod(method);
  }

  /** @internal */
  static includeRelationMethods(this: typeof Base, delegate: FamilyCtor): void {
    if (!this.isBaseClass()) {
      DelegateCache.includeRelationMethods.call(
        Object.getPrototypeOf(this) as typeof Base,
        delegate,
      );
    }
    include(delegate, this.generatedRelationMethods());
  }

  /** @internal */
  static generatedRelationMethods(this: typeof Base): GeneratedRelationMethods {
    return (rbObjIvarGet(this, "@generated_relation_methods") ??
      rbObjIvarSet(
        this,
        "@generated_relation_methods",
        ((mod) => {
          constSet(this, "GeneratedRelationMethods", mod);
          return mod;
        })(new GeneratedRelationMethods()),
      )) as GeneratedRelationMethods;
  }
}

export class GeneratedRelationMethods extends Module {
  static MUTEX = new Mutex();

  /** @inventedArm if — PERMANENT */
  generateMethod(method: string): void {
    let raised = false;
    const synchronized = GeneratedRelationMethods.MUTEX.synchronize(() => {
      if (raised) return;
      if (this.isMethodDefined(method)) return;

      if (
        /^[a-zA-Z_]\w*[!?]?$/.test(method) &&
        !ActiveSupportDelegation.RESERVED_METHOD_NAMES.has(String(method))
      ) {
        this.moduleEval((mod) => {
          mod[method] = function (this: any, ...args: any[]) {
            return this.scoping(() => this._model[method](...args));
          };
        });
      } else {
        this.defineMethod(method, function (this: any, ...args: any[]) {
          return this.scoping(() => rbFSend(this._model, method, ...args));
        });
      }
    });
    if (synchronized instanceof Promise) {
      raised = true;
      throw new ThreadError("deadlock; synchronize contended in a synchronous caller");
    }
  }
}

export const ClassMethods = {
  get name(): string | null {
    return rbModName(rbClassSuperclass(this as object)!);
  },
};

export function methodMissing(this: Relation<Base>, method: string, ...args: unknown[]): unknown {
  const model: typeof Base = this.model;
  if (rbObjRespondTo(model, method)) {
    if (!DelegateCache.delegateBaseMethods && rbObjRespondTo(ActiveRecord.Base, method)) {
      // @nie disposition=TODO
      throw new NotImplementedError(
        "Active Record code shouldn't rely on association delegation into ActiveRecord::Base methods",
      );
    } else if (!uncacheableMethods().has(method)) {
      model.generateRelationMethod(method);
    }

    return this.scoping(() =>
      method in model
        ? (model as any)[method](...args)
        : (model as any).methodMissing(method, ...args),
    );
  } else {
    throw new NoMethodError(
      `undefined method '${method}' for an instance of ${this.constructor.name}`,
    );
  }
}

export const ClassSpecificRelation = {
  ClassMethods,
  methodMissing,
};
extend(ClassSpecificRelation, Concern);

export function create(this: FamilyCtor, model: typeof Base, ...args: any[]): any {
  return new (relationClassFor.call(this, model))(model, ...args);
}

/** @internal */
export function relationClassFor(this: FamilyCtor, model: typeof Base): FamilyCtor {
  return DelegateCache.relationDelegateClass.call(model, this);
}

export interface DelegationHost {
  readonly model: typeof Base;
  readonly isLoaded: boolean;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _isRecordsSynchronous: boolean;
  readonly proxyAssociation?: { loadTarget(): unknown };
  readonly target?: Base[];
  /** @internal */
  _records?: Base[];
  records(): Promise<Base[]>;
}

type RecordDelegate = (records: Base[], ...args: any[]) => unknown;
type GroupFill = Base | null | false;
export type GroupedRecords = GroupFill[][];
export type ToSentenceOptions = {
  wordsConnector?: string;
  twoWordsConnector?: string;
  lastWordConnector?: string;
};

export type ToXmlOptions = SerializeOptions &
  RenameKeyOptions & {
    root?: string;
    children?: string;
    skipTypes?: boolean;
    skipInstruct?: boolean;
  };

const RECORD_DELEGATES: Record<string, RecordDelegate> = {
  length: (records) => records.length,
  join: (records, separator?: string) => records.join(separator),
  at: (records, ...args: [index: number | Range<number>, length?: number]) =>
    arySlice(records, ...args),
  intersection: fetch(ARRAY_METHOD_TABLE, "intersection"),
  union: fetch(ARRAY_METHOD_TABLE, "union"),
  plus: fetch(ARRAY_METHOD_TABLE, "plus"),
  difference: fetch(ARRAY_METHOD_TABLE, "difference"),
  isIntersect: fetch(ARRAY_METHOD_TABLE, "isIntersect"),
  reverse: (records) => [...records].reverse(),
  compact: fetch(ARRAY_METHOD_TABLE, "compact"),
  index: fetch(ARRAY_METHOD_TABLE, "index"),
  rindex: fetch(ARRAY_METHOD_TABLE, "rindex"),
  sample: fetch(ARRAY_METHOD_TABLE, "sample"),
  rotate: fetch(ARRAY_METHOD_TABLE, "rotate"),
  shuffle: fetch(ARRAY_METHOD_TABLE, "shuffle"),
  slice: (records, ...args: [index: number | Range<number>, length?: number]) =>
    arySlice(records, ...args),
  split: (records, valueOrFn: Base | ((record: Base) => boolean)) => split(records, valueOrFn),
  inGroups: (records, number: number, fillWith: Base | null | false = null) =>
    inGroups(records, number, fillWith),
  inGroupsOf: (records, number: number, fillWith: Base | null | false = null) =>
    inGroupsOf(records, number, fillWith),
  toSentence: (
    records,
    options?: { wordsConnector?: string; twoWordsConnector?: string; lastWordConnector?: string },
  ) => toSentence(records, options),
  asJson: (records, options?: SerializeOptions) =>
    records.map((record) =>
      (record as unknown as { asJson(o?: SerializeOptions): unknown }).asJson(options),
    ),
  toFs: (records, format?: string) => toFs(records, format),
  toXml: (records, options?: ToXmlOptions, block?: (builder: XmlBuilder) => void) =>
    toXml(records, options, block),
  encodeWith: (records, coder: Psych.Coder) => rbFSend(records, "encodeWith", coder),
};
RECORD_DELEGATES.toFormattedS = RECORD_DELEGATES.toFs;

class ImplicitCountError extends globalThis.TypeError {}

export class Delegation {
  respondToMissing(this: any, method: string, _: boolean): boolean {
    return rbObjRespondTo(this.model, method);
  }

  length(this: DelegationHost): number | Promise<number> {
    return withRecords(this, (records) => RECORD_DELEGATES.length(records) as number);
  }

  each(this: DelegationHost, fn: (record: Base) => unknown): Base[] | Promise<Base[]> {
    return withRecords(this, (records): Base[] | Promise<Base[]> => {
      for (let i = 0; i < records.length; i++) {
        const yielded = fn(records[i]);
        if (typeof (yielded as PromiseLike<unknown> | null)?.then === "function") {
          return (async () => {
            await yielded;
            for (i++; i < records.length; i++) await fn(records[i]);
            return records;
          })();
        }
      }
      return records;
    }) as Base[] | Promise<Base[]>;
  }

  join(this: DelegationHost, separator?: string): string | Promise<string> {
    return withRecords(this, (records) => RECORD_DELEGATES.join(records, separator) as string);
  }

  isIntersect(this: DelegationHost, other: Base[]): boolean | Promise<boolean> {
    return withRecords(this, (records) => RECORD_DELEGATES.isIntersect(records, other) as boolean);
  }

  at(
    this: DelegationHost,
    ...args: [index: number | Range<number>, length?: number]
  ): Base | Base[] | null | Promise<Base | Base[] | null> {
    return withRecords(
      this,
      (records) => RECORD_DELEGATES.at(records, ...args) as Base | Base[] | null,
    );
  }

  intersection(this: DelegationHost, other: Base[]): Base[] | Promise<Base[]> {
    return withRecords(this, (records) => RECORD_DELEGATES.intersection(records, other) as Base[]);
  }

  union(this: DelegationHost, other: Base[]): Base[] | Promise<Base[]> {
    return withRecords(this, (records) => RECORD_DELEGATES.union(records, other) as Base[]);
  }

  plus(this: DelegationHost, other: Base[]): Base[] | Promise<Base[]> {
    return withRecords(this, (records) => RECORD_DELEGATES.plus(records, other) as Base[]);
  }

  difference(this: DelegationHost, other: Base[]): Base[] | Promise<Base[]> {
    return withRecords(this, (records) => RECORD_DELEGATES.difference(records, other) as Base[]);
  }

  reverse(this: DelegationHost): Base[] | Promise<Base[]> {
    return withRecords(this, (records) => RECORD_DELEGATES.reverse(records) as Base[]);
  }

  compact(this: DelegationHost): Base[] | Promise<Base[]> {
    return withRecords(this, (records) => RECORD_DELEGATES.compact(records) as Base[]);
  }

  index(
    this: DelegationHost,
    v: Base | ((record: Base) => unknown),
  ): number | null | Promise<number | null> {
    return withRecords(this, (records) => RECORD_DELEGATES.index(records, v) as number | null);
  }

  rindex(
    this: DelegationHost,
    v: Base | ((record: Base) => unknown),
  ): number | null | Promise<number | null> {
    return withRecords(this, (records) => RECORD_DELEGATES.rindex(records, v) as number | null);
  }

  sample(this: DelegationHost, n?: number): Base | Base[] | null | Promise<Base | Base[] | null> {
    return withRecords(
      this,
      (records) => RECORD_DELEGATES.sample(records, n) as Base | Base[] | null,
    );
  }

  rotate(this: DelegationHost, count = 1): Base[] | Promise<Base[]> {
    return withRecords(this, (records) => RECORD_DELEGATES.rotate(records, count) as Base[]);
  }

  shuffle(this: DelegationHost): Base[] | Promise<Base[]> {
    return withRecords(this, (records) => RECORD_DELEGATES.shuffle(records) as Base[]);
  }

  split(this: DelegationHost, v: Base | ((record: Base) => boolean)): Base[][] | Promise<Base[][]> {
    return withRecords(this, (records) => RECORD_DELEGATES.split(records, v) as Base[][]);
  }

  inGroups(
    this: DelegationHost,
    n: number,
    fill: GroupFill = null,
  ): GroupedRecords | Promise<GroupedRecords> {
    return withRecords(
      this,
      (records) => RECORD_DELEGATES.inGroups(records, n, fill) as GroupedRecords,
    );
  }

  inGroupsOf(
    this: DelegationHost,
    n: number,
    fill: GroupFill = null,
  ): GroupedRecords | Promise<GroupedRecords> {
    return withRecords(
      this,
      (records) => RECORD_DELEGATES.inGroupsOf(records, n, fill) as GroupedRecords,
    );
  }

  toSentence(this: DelegationHost, options?: ToSentenceOptions): string | Promise<string> {
    return withRecords(this, (records) => RECORD_DELEGATES.toSentence(records, options) as string);
  }

  asJson(this: DelegationHost, options?: SerializeOptions): unknown[] | Promise<unknown[]> {
    const hashes = withRecords(
      this,
      (records) => RECORD_DELEGATES.asJson(records, options) as unknown[],
    );
    if (options?.include == null) return hashes;
    return Promise.resolve(hashes).then((resolved) => Promise.all(resolved));
  }

  toFs(this: DelegationHost, format?: string): string | Promise<string> {
    return withRecords(this, (records) => RECORD_DELEGATES.toFs(records, format) as string);
  }

  toFormattedS(this: DelegationHost, format?: string): string | Promise<string> {
    return withRecords(this, (records) => RECORD_DELEGATES.toFormattedS(records, format) as string);
  }

  slice(
    this: DelegationHost,
    ...args: [index: number | Range<number>, length?: number]
  ): Base | Base[] | null | Promise<Base | Base[] | null> {
    return withRecords(
      this,
      (records) => RECORD_DELEGATES.slice(records, ...args) as Base | Base[] | null,
    );
  }

  toXml(
    this: DelegationHost,
    options?: ToXmlOptions,
    block?: (builder: XmlBuilder) => void,
  ): string | Promise<string> {
    return withRecords(
      this,
      (records) => RECORD_DELEGATES.toXml(records, options, block) as string,
    );
  }

  encodeWith(this: DelegationHost, coder: Psych.Coder): void | Promise<void> {
    return withRecords(this, (records) => {
      RECORD_DELEGATES.encodeWith(records, coder);
    });
  }

  get connection(): Promise<DatabaseAdapter | null> {
    return (this as unknown as DelegationHost).model.connection;
  }

  get primaryKey(): string | string[] {
    return (this as unknown as DelegationHost).model.primaryKey;
  }

  get tableName(): string | null {
    return (this as unknown as DelegationHost).model.tableName;
  }

  withConnection<R>(
    this: DelegationHost,
    fn: (conn: DatabaseAdapter) => R | Promise<R>,
    options?: { preventPermanentCheckout?: boolean; checkoutTimeout?: number },
  ): Promise<R> {
    return this.model.withConnection(fn, options);
  }

  transaction<R>(
    this: DelegationHost,
    fn: (tx: unknown) => Promise<R>,
    options?: { isolation?: string; requiresNew?: boolean; joinable?: boolean },
  ): Promise<R | undefined> {
    return this.model.transaction(fn, options);
  }

  sanitizeSqlLike(this: DelegationHost, value: string, escapeChar?: string): string {
    return this.model.sanitizeSqlLike(value, escapeChar);
  }

  unscoped(this: DelegationHost) {
    return this.model.unscoped();
  }

  get name(): RelationName {
    return (this as unknown as DelegationHost).model.name;
  }
}

Object.defineProperty(Delegation.prototype.length, Symbol.toPrimitive, {
  value: (): never => {
    throw new ImplicitCountError(
      "`length` is a method on a collection, not a property: it reads as a function, " +
        "not a count. Call `await collection.length()`, or `await collection.size()` " +
        "for the count Rails' `size` gives.",
    );
  },
  configurable: true,
});

function withRecords<R>(host: DelegationHost, fn: (records: Base[]) => R): R | Promise<R> {
  if (!host._isRecordsSynchronous) return host.records().then((records) => fn([...records]));
  if (!host.isLoaded) host.proxyAssociation!.loadTarget();
  return fn([...(host.target ?? host._records ?? [])]);
}
