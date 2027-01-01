import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbAnyToS, rbModName, rtest } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Set as RbSet } from "@blazetrails/ruby-compat/set";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { assert, asyncInspects, equal, muPp, type AsyncRelation } from "./assertions.js";

/** @noRailsEquivalent PERMANENT */
export class MockExpectationError extends Error {
  override name = "MockExpectationError";
}

interface MockCall {
  retval: unknown;
  args: unknown[];
  kwargs: Record<string, unknown>;
}

interface MockComparison {
  pair: readonly [unknown, unknown];
  answer: Thread;
  message: string;
  relations: Set<object>;
  loads: Loads;
}

interface RelationLoad {
  copy: AsyncRelation | null;
  locked: boolean;
  rows: Promise<unknown[]>;
  records: Promise<unknown[]>;
  inspected: Promise<string>;
  read: Promise<unknown>;
  settle: (() => Promise<PromiseSettledResult<unknown>[]>) | null;
}

type AsyncAssociation = NonNullable<AsyncRelation["proxyAssociation"]>;
type Loads = Map<object, RelationLoad>;

type Predicate = AsyncRelation["whereClause"]["predicates"][number];
type InnerRelation = NonNullable<Predicate["innerRelations"]>[number];
type DeferredPluck = Exclude<InnerRelation, AsyncRelation>;

const inFlight = new WeakMap<object, RelationLoad>();

function isDeferredPluck(inner: InnerRelation): inner is DeferredPluck {
  return "columnNames" in inner;
}

function isLoadedByPool(relation: AsyncRelation, pool: unknown): boolean {
  return relation.whereClause.predicates.every(({ innerRelations = [] }) =>
    innerRelations.every((inner) => {
      const innerRelation = isDeferredPluck(inner) ? inner.relation : inner;
      return innerRelation.model.connectionPool() === pool && isLoadedByPool(innerRelation, pool);
    }),
  );
}

function isPreloading(relation: AsyncRelation): boolean {
  return relation.includesValues.length > 0 || relation.preloadValues.length > 0;
}

function isPreloadedByPool(relation: AsyncRelation, pool: unknown): boolean {
  const isReadByPool = (scope: AsyncRelation) =>
    scope.model.connectionPool() === pool &&
    isLoadedByPool(scope, pool) &&
    isPreloadedByPool(scope, pool);
  const isInPool = (model: AsyncRelation["model"], associations: unknown): boolean => {
    if (Array.isArray(associations)) return associations.every((spec) => isInPool(model, spec));
    if (typeof associations === "object" && associations !== null) {
      return Object.entries(associations).every(
        ([name, nested]) =>
          isInPool(model, name) && isInPool(model._reflectOnAssociation(name)!.klass, nested),
      );
    }
    const reflection = model._reflectOnAssociation(String(associations));
    return (
      reflection !== null &&
      !reflection.isPolymorphic?.() &&
      reflection.chain.every(
        (link) =>
          isReadByPool(link.klass.scopeForAssociation()) &&
          (!link.scope ||
            (link.scope.length === 0 && isReadByPool(link.scopeFor(link.klass.unscoped())))),
      )
    );
  };
  try {
    return isInPool(relation.model, [relation.includesValues, relation.preloadValues]);
  } catch {
    return false;
  }
}

function keyNames({ left }: Predicate): string[] {
  return "expr" in left! ? left.expr.map(({ name }) => name) : [left!.name];
}

function isFilterable(relation: AsyncRelation): boolean {
  return (
    !relation.hasLimitOrOffset &&
    relation.groupValues.length === 0 &&
    relation.selectValues.length === 0 &&
    relation.whereClause.predicates.every(
      ({ constructor, innerRelations = [] }) =>
        innerRelations.length === 0 ||
        (constructor.name === "DeferredIdsIn" &&
          innerRelations.every(
            (inner) =>
              isDeferredPluck(inner) &&
              (isLoadedByPool(inner.relation, inner.relation.model.connectionPool()) ||
                isFilterable(inner.relation)),
          )),
    )
  );
}

function pluckAtCall(pluck: DeferredPluck): Promise<unknown[]> {
  const { relation } = pluck;
  if (isLoadedByPool(relation, relation.model.connectionPool())) {
    return withLock(relation, () => pluck.ids()).result;
  }
  const names = pluck.columnNames.flat();
  let ids!: Promise<unknown[]>;
  const plucked = async () =>
    ((await filterAtCall(relation)) as NonNullable<AsyncRelation["target"]>).map((record) => {
      const values = names.map((name) => record._readAttribute(name));
      return values.length === 1 ? values[0] : values;
    });
  stub(relation as AsyncRelation & { pluck: unknown }, "pluck", plucked, [], () => {
    ids = pluck.ids();
  });
  return ids;
}

async function filterAtCall(relation: AsyncRelation): Promise<unknown[]> {
  const { model, whereClause } = relation;
  const deferred = whereClause.predicates.filter(({ innerRelations }) => innerRelations?.length);
  const copy = relation.clone().skipPreloadingBang();
  const WhereClause = whereClause.constructor as new (
    predicates: Predicate[],
  ) => AsyncRelation["whereClause"];
  copy.whereClause = new WhereClause(
    whereClause.predicates.filter((predicate) => !deferred.includes(predicate)),
  );
  const loads = [
    withLock(copy, () => copy.execQueries()).result,
    ...deferred.map(async ({ innerRelations }) =>
      (await Promise.all(innerRelations!.map((inner) => pluckAtCall(inner as DeferredPluck)))).flat(
        1,
      ),
    ),
  ];
  const [records, ...ids] = await Promise.all(loads);
  return deferred.reduce(
    (records, predicate, i) => {
      const names = keyNames(predicate);
      const types = names.map((name) => model.typeForAttribute(name));
      const key = (values: unknown[]) => types.map((type, i) => type.cast(values[i]));
      const keys = new RbSet(
        ids[i].map((id) => key(names.length === 1 ? [id] : (id as unknown[]))),
      );
      return records.filter((record) => {
        const values = names.map((name) => record._readAttribute(name));
        return !values.includes(null) && keys.has(key(values));
      });
    },
    records as NonNullable<AsyncRelation["target"]>,
  );
}

function queryAtCall(copy: AsyncRelation): { locked: boolean; result: Promise<unknown[]> } {
  if (isLoadedByPool(copy, copy.model.connectionPool())) {
    return withLock(copy, () => copy.records());
  }
  if (!isFilterable(copy)) return { locked: false, result: copy.records() };
  const rows = filterAtCall(copy);
  return { locked: false, result: loadWith(copy, () => rows).then(() => copy.records()) };
}

function loadWith(
  relation: AsyncRelation,
  rows: () => Promise<unknown[]>,
  locked = false,
): Promise<unknown> {
  Object.defineProperty(relation, "withConnection", {
    configurable: true,
    value(this: AsyncRelation, block: () => Promise<unknown[]>) {
      if (this === relation) return rows();
      Reflect.deleteProperty(this, "withConnection");
      const load = () => this.withConnection(block);
      return locked ? withLock(this, load).result : load();
    },
  });
  try {
    return relation.load();
  } finally {
    Reflect.deleteProperty(relation, "withConnection");
  }
}

function associationOf(relation: AsyncRelation): AsyncAssociation | null {
  return "loadTarget" in relation ? relation.proxyAssociation! : null;
}

function readAtCall(relation: AsyncRelation): RelationLoad {
  const load = { copy: null, locked: false, settle: null } as RelationLoad;
  load.records = (async () => {
    if (relation._isRecordsSynchronous) return relation.toAry()!;
    if (relation.loaded) return [...(await relation.records())];
    const association = associationOf(relation);
    if (association?.isViolatesStrictLoading()) return relation.records();
    const memory = association ? relation.target! : [];
    const persisted = memory.filter((record) => record.isPersisted());
    const built = memory.filter((record) => !record.isPersisted());
    const copy = (association ? relation.scope!() : relation).clone().skipPreloadingBang();
    load.copy = copy;
    const { locked, result } = queryAtCall(copy);
    load.locked = locked;
    load.rows = result.then((rows) => [...rows]);
    const rows = await load.rows;
    return association ? [...association.mergeTargetLists(rows, persisted), ...built] : [...rows];
  })();
  load.inspected = load.records.then((records) => withRecords(relation, records).inspect());
  load.read = Promise.allSettled([load.records, load.inspected]);
  return load;
}

function loadAtCall(relation: AsyncRelation, loads: Loads): Promise<unknown[]> {
  const association = associationOf(relation);
  const isUnloaded =
    !relation._isRecordsSynchronous && !relation.loaded && !association?.isViolatesStrictLoading();
  const loading = isUnloaded ? loadInFlight(relation, association) : null;
  const load = (loading && inFlight.get(loading)) ?? loads.get(relation) ?? readAtCall(relation);
  loads.set(relation, load);
  if (isUnloaded && !loading) seat(relation, association, load);
  return load.records;
}

function loadInFlight(
  relation: AsyncRelation,
  association: AsyncAssociation | null,
): object | null {
  if (!association) return relation._loadResult;
  if (inFlight.has(association)) return association;
  const unloaded = new Error("not loading");
  let loading: unknown = null;
  try {
    stub(
      association as AsyncAssociation & { findTarget: unknown },
      "findTarget",
      () => {
        throw unloaded;
      },
      [],
      () => {
        loading = association.loadTarget();
      },
    );
  } catch (error) {
    if (error !== unloaded) throw error;
  }
  return loading as object | null;
}

function seat(
  relation: AsyncRelation,
  association: AsyncAssociation | null,
  load: RelationLoad,
): void {
  const { copy } = load;
  const preload = async () => {
    const records = await load.records;
    await copy!.preloadAssociations(await load.rows);
    return [...records];
  };
  const start = (records: () => Promise<unknown[]>, locked = false): Promise<unknown> => {
    let loading!: Promise<unknown>;
    if (association) {
      stub(
        association as AsyncAssociation & { findTarget: unknown },
        "findTarget",
        records,
        [],
        () => {
          loading = Promise.resolve(association.loadTarget());
        },
      );
      inFlight.set(loading, load);
    } else {
      loading = loadWith(relation, records, locked);
      if (relation._loadResult) inFlight.set(relation._loadResult, load);
    }
    return loading;
  };

  if (!copy || !isPreloading(copy)) {
    const settled = Promise.allSettled([start(async () => [...(await load.records)], load.locked)]);
    load.settle = () => settled;
  } else if (load.locked && isPreloadedByPool(copy, copy.model.connectionPool())) {
    const records = withLock(copy, preload).result;
    const settled = Promise.allSettled([start(() => records, true)]);
    load.settle = () => settled;
  } else if (association) {
    const settle = deferTarget(relation, association, load, () => start(preload));
    load.settle = () => Promise.allSettled([settle()]);
  } else {
    let loading: Promise<unknown> | undefined;
    const settle = () => {
      if (relation._loadResult === deferred) {
        relation._loadResult = null;
        loading = start(preload);
      }
      return loading ?? Promise.resolve();
    };
    const deferred = {
      then: (...args: Parameters<Promise<unknown>["then"]>) => settle().then(...args),
    } as Promise<unknown[]>;
    relation._loadResult = deferred;
    inFlight.set(deferred, load);
    load.settle = () => Promise.allSettled([settle()]);
  }
}

function deferTarget(
  relation: AsyncRelation,
  association: AsyncAssociation,
  load: RelationLoad,
  start: () => Promise<unknown>,
): () => Promise<unknown> {
  let loading: Promise<unknown> | undefined;
  const hooks: [object, string][] = [
    [association, "loadTarget"],
    [association, "reset"],
    [relation, "reset"],
  ];
  const unhook = () => {
    inFlight.delete(association);
    for (const [host, name] of hooks) Reflect.deleteProperty(host, name);
  };
  const settle = () => {
    if (inFlight.get(association) === load) {
      unhook();
      loading = start();
    }
    return loading ?? Promise.resolve();
  };
  for (const [host, name] of hooks) {
    Object.defineProperty(host, name, {
      configurable: true,
      value(this: Record<string, () => unknown>) {
        if (name === "loadTarget") return settle();
        if (this === host) unhook();
        else delete this[name];
        return this[name]();
      },
    });
  }
  inFlight.set(association, load);
  return settle;
}

function withRecords(relation: object, records: unknown[]): AsyncRelation {
  return Object.create(relation, {
    isLoaded: { value: true },
    isScheduled: { value: false },
    isFindFromTarget: { value: () => false },
    _loadResult: { value: null },
    _records: { value: records },
  }) as AsyncRelation;
}

function withLock(
  relation: AsyncRelation,
  block: () => Promise<unknown[]>,
): { locked: boolean; result: Promise<unknown[]> } {
  const pool = relation.model.connectionPool();
  let locked = false;
  let result: unknown;
  try {
    result = pool.withConnectionSync((c) => {
      if (pool.isActiveConnection() !== c) return;
      locked = true;
      return c.lock.synchronize(block);
    });
  } catch (error) {
    if (locked) throw error;
  }
  return { locked, result: (locked ? result : block()) as Promise<unknown[]> };
}

/** @noRailsEquivalent PERMANENT */
export class Mock {
  #expectedCalls = new Map<string, MockCall[]>();
  #actualCalls = new Map<string, MockCall[]>();
  #comparisons: MockComparison[] = [];

  /** @noRailsEquivalent PERMANENT */
  expect(
    name: string,
    retval: unknown,
    args: unknown[] = [],
    kwargs: Record<string, unknown> = {},
  ): this {
    if (!Array.isArray(args)) throw new ArgumentError("args must be an array");
    const expected = this.#expectedCalls.get(name) ?? [];
    expected.push({ retval, args, kwargs });
    this.#expectedCalls.set(name, expected);
    return this;
  }

  private __call(name: string, data: MockCall | MockCall[]): string {
    if (Array.isArray(data)) return data.map((d) => this.__call(name, d)).join(", ");
    let args = muPp(data.args).slice(1, -1);
    const kwargs = data.kwargs;
    if (kwargs && Object.keys(kwargs).length > 0) {
      if (args.length > 0) args += ", ";
      args += muPp(kwargs).slice(1, -1);
    }
    return `${name}(${args}) => ${muPp(data.retval)}`;
  }

  /** @noRailsEquivalent PERMANENT */
  verify(): true {
    if (this.#comparisons.length > 0) {
      throw new TypeError(
        "== answered a promise for an argument of the mocked method: pass assertCalledWith an async block, or await the mock's awaitComparisons before assertMock",
        { cause: this.#comparisons[0].answer },
      );
    }
    for (const [name, expected] of this.#expectedCalls) {
      const actual = this.#actualCalls.get(name) ?? null;
      if (!actual) throw new MockExpectationError(`Expected ${this.__call(name, expected[0])}`);
      if (actual.length < expected.length) {
        throw new MockExpectationError(
          `Expected ${this.__call(name, expected[actual.length])}, got [${this.__call(name, actual)}]`,
        );
      }
    }
    return true;
  }

  /** @noRailsEquivalent PERMANENT */
  call(...args: unknown[]): unknown {
    const sym = ":call";
    let kwargs: Record<string, unknown> = {};
    const actualCalls = this.#actualCalls.get("call") ?? [];
    const index = actualCalls.length;
    const expectedCall = this.#expectedCalls.get("call")?.[index];

    if (!expectedCall) {
      throw new MockExpectationError(
        `No more expects available for ${muPp(sym)}: ${muPp(args)} ${muPp(kwargs)}`,
      );
    }

    const { args: expectedArgs, kwargs: expectedKwargs, retval } = expectedCall;
    const last = args.at(-1);
    if (
      Object.keys(expectedKwargs).length > 0 &&
      args.length > expectedArgs.length &&
      last !== null &&
      typeof last === "object" &&
      Object.getPrototypeOf(last) === Object.prototype
    ) {
      args = args.slice(0, -1);
      kwargs = last as Record<string, unknown>;
    }

    if (expectedArgs.length !== args.length) {
      throw new ArgumentError(
        `mocked method ${muPp(sym)} expects ${expectedArgs.length} arguments, got ${muPp(args)}`,
      );
    }

    if (Object.keys(expectedKwargs).length !== Object.keys(kwargs).length) {
      throw new ArgumentError(
        `mocked method ${muPp(sym)} expects ${Object.keys(expectedKwargs).length} keyword arguments, got ${muPp(kwargs)}`,
      );
    }

    const loads: Loads = new Map();
    const zippedArgs = expectedArgs.map((mod, i) => [mod, args[i]] as const);
    let fmt = `mocked method ${muPp(sym)} called with unexpected arguments`;
    let fullyMatched = zippedArgs.every(
      (pair) => this.#caseEqual(pair, loads, fmt, [args]) || rbEqual(...pair),
    );

    if (!fullyMatched) throw new MockExpectationError(`${fmt} ${muPp(args)}`);

    if (Object.keys(expectedKwargs).sort().join("\0") !== Object.keys(kwargs).sort().join("\0")) {
      throw new MockExpectationError(
        `mocked method ${muPp(sym)} called with unexpected keywords ${muPp(Object.keys(expectedKwargs))} vs ${muPp(Object.keys(kwargs))}`,
      );
    }

    const zippedKwargs = Object.entries(expectedKwargs).map(
      ([ek, ev]) => [ek, [ev, kwargs[ek]] as const] as const,
    );
    fmt = `mocked method ${muPp(sym)} called with unexpected keyword arguments`;
    fullyMatched = zippedKwargs.every(
      ([, pair]) => this.#caseEqual(pair, loads, fmt, [expectedKwargs, kwargs]) || rbEqual(...pair),
    );

    if (!fullyMatched) {
      throw new MockExpectationError(`${fmt} ${muPp(expectedKwargs)} vs ${muPp(kwargs)}`);
    }

    actualCalls.push({
      retval,
      args: zippedArgs.map((pair) => (this.#caseEqual(pair, loads) ? pair[0] : pair[1])),
      kwargs: Object.fromEntries(
        zippedKwargs.map(([k, pair]) => [k, this.#caseEqual(pair, loads) ? pair[0] : pair[1]]),
      ),
    });
    this.#actualCalls.set("call", actualCalls);

    return retval;
  }

  #caseEqual(
    pair: readonly [unknown, unknown],
    loads: Loads,
    fmt = "",
    shown: unknown[] = [],
  ): boolean {
    if (pair[0] === pair[1]) return true;
    if (this.#comparisons.some((comparison) => comparison.pair === pair)) return true;
    const answer = caseEqual(...pair, (relation) => loadAtCall(relation, loads));
    if (answer instanceof Promise) {
      const relations = asyncInspects(shown);
      for (const relation of relations as Set<AsyncRelation>) {
        if (!loads.has(relation)) loads.set(relation, readAtCall(relation));
      }
      this.#comparisons.push({
        pair,
        answer: new Thread(() => answer),
        message: `${fmt} ${shown.map((obj) => muPp(obj)).join(" vs ")}`,
        relations,
        loads,
      });
    }
    return rtest(answer);
  }

  /** @noRailsEquivalent PERMANENT */
  async awaitComparisons(): Promise<void> {
    const loads = new Set(this.#comparisons.flatMap(({ loads }) => [...loads.values()]));
    const settled = await Promise.all(
      [...loads].map(async ({ read, settle }) => {
        await read;
        return settle ? settle() : [];
      }),
    );
    for (const { answer, message, relations, loads } of this.#comparisons.splice(0)) {
      if (rtest(await answer.value())) continue;
      let error = message;
      for (const relation of relations) {
        const inspected =
          (await loads.get(relation)?.inspected.catch(() => null)) ??
          String(await (relation as AsyncRelation).inspect());
        error = error.replaceAll(rbAnyToS(relation), () => inspected);
      }
      throw new MockExpectationError(error);
    }
    for (const result of settled.flat()) if (result.status === "rejected") throw result.reason;
  }
}

/** @internal */
export function assertCalled<T extends object>(
  object: T,
  methodName: keyof T & string,
  message: string | null,
  options: { times?: number; returns?: unknown } | undefined,
  block: () => Promise<void>,
): Promise<void>;
/** @internal */
export function assertCalled<T extends object>(
  object: T,
  methodName: keyof T & string,
  message: string | null,
  options?: { times?: number; returns?: unknown },
  block?: () => void,
): void;
/** @internal */
export function assertCalled<T extends object>(
  object: T,
  methodName: keyof T & string,
  message: string | null,
  { times = 1, returns = null }: { times?: number; returns?: unknown } = {},
  block?: () => void | Promise<void>,
): void | Promise<void> {
  let timesCalled = 0;

  const check = () => {
    let error = `Expected ${methodName} to be called ${times} times, but was called ${timesCalled} times`;
    if (message) error = `${message}.\n${error}`;
    assertEqual(times, timesCalled, error);
  };

  const result = stub(
    object,
    methodName,
    () => {
      timesCalled += 1;
      return returns;
    },
    undefined,
    block,
  );
  if (result) return result.then(check);
  check();
}

/** @internal */
export function assertCalledWith<T extends object>(
  object: T,
  methodName: keyof T & string,
  args: unknown[],
  options: { returns?: unknown; [kwarg: string]: unknown } | undefined,
  block: () => Promise<void>,
): Promise<void>;
/** @internal */
export function assertCalledWith<T extends object>(
  object: T,
  methodName: keyof T & string,
  args: unknown[],
  options?: { returns?: unknown; [kwarg: string]: unknown },
  block?: () => void,
): void;
/** @internal */
export function assertCalledWith<T extends object>(
  object: T,
  methodName: keyof T & string,
  args: unknown[],
  { returns = false, ...kwargs }: { returns?: unknown; [kwarg: string]: unknown } = {},
  block?: () => void | Promise<void>,
): void | Promise<void> {
  const mock = new Mock();
  expectCalledWith(mock, args, { returns, ...kwargs });

  const result = stub(
    object,
    methodName,
    (...called: unknown[]) => mock.call(...called),
    undefined,
    block,
  );

  if (result) {
    return result.finally(() => mock.awaitComparisons()).then(() => assertMock(mock));
  }
  assertMock(mock);
}

/** @internal */
export function assertNotCalled<T extends object>(
  object: T,
  methodName: keyof T & string,
  message: string | null,
  block: () => Promise<void>,
): Promise<void>;
/** @internal */
export function assertNotCalled<T extends object>(
  object: T,
  methodName: keyof T & string,
  message: string | null,
  block?: () => void,
): void;
/** @internal */
export function assertNotCalled<T extends object>(
  object: T,
  methodName: keyof T & string,
  message: string | null,
  block?: () => void | Promise<void>,
): void | Promise<void> {
  return assertCalled(object, methodName, message, { times: 0 }, block);
}

/** @internal */
export function expectCalledWith(
  mock: Mock,
  args: unknown[],
  { returns = false, ...kwargs }: { returns?: unknown; [kwarg: string]: unknown } = {},
): void {
  mock.expect("call", returns, args, kwargs);
}

/** @internal */
export function assertCalledOnInstanceOf<T>(
  klass: new (...args: any[]) => T,
  methodName: keyof T & string,
  message: string | null,
  { times = 1, returns = null }: { times?: number; returns?: unknown } = {},
  block?: () => void | Promise<void>,
): void | Promise<void> {
  let timesCalled = 0;
  const stubbed = function () {
    timesCalled += 1;

    return returns;
  };

  const proto = klass.prototype as object;
  const original = Object.getOwnPropertyDescriptor(proto, methodName);
  let inherited: PropertyDescriptor | undefined;
  for (let p = proto; !inherited && p; p = Object.getPrototypeOf(p)) {
    inherited = Object.getOwnPropertyDescriptor(p, methodName);
  }
  if (!inherited) {
    throw new NameError(
      `undefined method '${methodName}' for class '${rbModName(klass)}'`,
      methodName,
    );
  }
  Object.defineProperty(
    proto,
    methodName,
    inherited.get
      ? { configurable: true, get: stubbed, set: inherited.set }
      : { configurable: true, writable: true, value: stubbed },
  );
  rbClearMethodCache();
  const ensure = () => {
    if (original) Object.defineProperty(proto, methodName, original);
    else delete (proto as Record<string, unknown>)[methodName];
    rbClearMethodCache();
  };

  const check = () => {
    let error = `Expected ${methodName} to be called ${times} times, but was called ${timesCalled} times`;
    if (message) error = `${message}.\n${error}`;

    assertEqual(times, timesCalled, error);
  };

  let result: void | Promise<void>;
  try {
    result = block?.();
  } catch (e) {
    ensure();
    throw e;
  }
  if (result && typeof result.then === "function") {
    return result.then(check).finally(ensure);
  }
  try {
    check();
  } finally {
    ensure();
  }
}

/** @internal */
export function assertNotCalledOnInstanceOf<T>(
  klass: new (...args: any[]) => T,
  methodName: keyof T & string,
  message: string | null,
  block?: () => void | Promise<void>,
): void | Promise<void> {
  return assertCalledOnInstanceOf(klass, methodName, message, { times: 0 }, block);
}

/** @internal */
export function stubAnyInstance<T, R extends void | Promise<void> = void>(
  klass: { new (...args: any[]): T },
  { instance = new klass() }: { instance?: T } = {},
  block?: (instance: T) => R,
): R {
  return stub(klass as typeof klass & { new: unknown }, "new", instance, [], () =>
    block?.(instance),
  ) as R;
}

/** @noRailsEquivalent PERMANENT */
export function stub<T extends object, R extends void | Promise<void> = void>(
  object: T,
  name: keyof T & string,
  valOrCallable: unknown,
  blockArgs: unknown[] = [],
  block?: (object: T) => R,
): R extends Promise<void> ? Promise<void> : undefined {
  type Result = R extends Promise<void> ? Promise<void> : undefined;
  const original = Object.getOwnPropertyDescriptor(object, name);
  let inherited = original;
  for (let p = Object.getPrototypeOf(object); !inherited && p; p = Object.getPrototypeOf(p)) {
    inherited = Object.getOwnPropertyDescriptor(p, name);
  }
  const stubbed = (...args: unknown[]) => {
    if (typeof valOrCallable === "function") return valOrCallable(...args);
    if (valOrCallable instanceof Mock) return valOrCallable.call(...args);
    const blk = args.at(-1);
    if (typeof blk === "function") blk(...blockArgs);
    return valOrCallable;
  };
  Object.defineProperty(
    object,
    name,
    inherited?.get
      ? { configurable: true, get: () => stubbed(), set: inherited.set }
      : { configurable: true, enumerable: name === "new", writable: true, value: stubbed },
  );
  const restore = () => {
    if (original) Object.defineProperty(object, name, original);
    else delete (object as Record<string, unknown>)[name];
  };
  let result: R | undefined;
  try {
    result = block?.(object);
  } catch (e) {
    restore();
    throw e;
  }
  if (result && typeof result.then === "function") {
    return result.finally(restore) as Result;
  }
  restore();
  return undefined as Result;
}

/** @noRailsEquivalent PERMANENT */
export function assertMock(mock: Mock): void {
  try {
    assert(mock.verify());
  } catch (e) {
    if (!(e instanceof MockExpectationError)) throw e;
    assert(false, e.message);
  }
}

function caseEqual(
  expected: unknown,
  actual: unknown,
  load: (relation: AsyncRelation) => Promise<unknown[]>,
): unknown {
  const matcher = expected as { caseEquals?: unknown } | null | undefined;
  if (typeof matcher?.caseEquals === "function") {
    return (matcher as { caseEquals(value: unknown): unknown }).caseEquals(actual);
  }
  if (expected instanceof RegExp) return typeof actual === "string" && expected.test(actual);
  if (typeof expected === "function") {
    if (expected.prototype === undefined) return expected(actual) as unknown;
    return actual instanceof expected;
  }
  return equal(expected, actual, { load });
}

function assertEqual(expected: unknown, actual: unknown, message: string): void {
  assert(
    Object.is(expected, actual),
    () => `${message}.\nExpected: ${expected}\n  Actual: ${actual}`,
  );
}

export const MethodCallAssertions = {
  assertCalled,
  assertCalledWith,
  assertNotCalled,
  expectCalledWith,
  assertCalledOnInstanceOf,
  assertNotCalledOnInstanceOf,
  stubAnyInstance,
};
