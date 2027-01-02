import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbCheckArrayType, rbFArray } from "@blazetrails/ruby-compat/array";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { bindOwner, isMonOwned } from "@blazetrails/ruby-compat/monitor";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbAnyToS, rbModName, rtest } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Set as RbSet } from "@blazetrails/ruby-compat/set";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { wrap } from "../core-ext/array/wrap.js";
import { deepDup } from "../hash-utils.js";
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
  isLate: boolean;
  rows: unknown[];
  records: Promise<unknown[]>;
  compared: Promise<unknown[]>;
  inspected: Promise<string>;
  read: Promise<unknown>;
  query: { copy: AsyncRelation; read: Read<unknown[]> } | null;
  settle: (() => Promise<unknown>) | null;
}

interface Read<T> {
  isLocked: boolean;
  isReady: boolean;
  isLate: boolean;
  result: Promise<PromiseSettledResult<T>>;
}

interface Preloads {
  isComplete: Promise<boolean>;
  preloaded: Promise<PromiseSettledResult<void>>;
  preload(): Promise<void>;
}

interface Deferred {
  predicate: Predicate;
  reads: Read<unknown[]>[];
  ids: () => Promise<unknown[]>;
}

type Loads = Map<object, RelationLoad>;

type AsyncAssociation = NonNullable<AsyncRelation["proxyAssociation"]>;

type Predicate = AsyncRelation["whereClause"]["predicates"][number];
type InnerRelation = NonNullable<Predicate["innerRelations"]>[number];
type DeferredPluck = Extract<InnerRelation, { columnNames: unknown }>;
type RecordLike = NonNullable<AsyncRelation["target"]>[number];
type RecordState = {
  record: RecordLike;
  attributes: Record<string, unknown>;
  changed: string[];
};
type Result = Awaited<ReturnType<AsyncRelation["execMainQuery"]>>;
type Model = AsyncRelation["model"];
type Pool = ReturnType<Model["connectionPool"]>;
type Reflection = NonNullable<ReturnType<Model["_reflectOnAssociation"]>>;
type Run = <T>(block: () => T) => T;
type Lock = Parameters<Parameters<Pool["withConnectionSync"]>[0]>[0]["lock"];

interface Hold {
  fiber: Fiber;
  isOwned: boolean;
  run: Run;
  readers: number;
  release: () => void;
}

const inFlight = new WeakMap<object, RelationLoad>();
const holds = new WeakMap<Lock, Hold>();
const plucked = new WeakMap<DeferredPluck, Read<unknown[]>>();

function isDeferredPluck(inner: InnerRelation): inner is DeferredPluck {
  return "columnNames" in inner;
}

function preloadsOf(relation: AsyncRelation): unknown[] {
  const { preloadValues, includesValues } = relation;
  if (includesValues.length === 0) return preloadValues;
  return [...preloadValues, ...(relation.isEagerLoading ? [] : includesValues)];
}

function branchesOf(associations: unknown): [name: string, nested: unknown][] {
  return wrap(associations).flatMap((association) =>
    rbFArray(association).map((args): [string, unknown] => {
      const [parent, child] = rbCheckArrayType(args) ?? [args];
      return [String(parent).replace(/^:/, ""), child];
    }),
  );
}

function addPools(relation: AsyncRelation, pools: Set<Pool>): boolean {
  pools.add(relation.model.connectionPool());
  let isKnown = addAssociationPools(relation.model, preloadsOf(relation), pools);
  for (const { innerRelations = [] } of relation.whereClause.predicates) {
    for (const inner of innerRelations) {
      const innerRelation = isDeferredPluck(inner) ? inner.relation : inner;
      if ("model" in innerRelation) isKnown = addPools(innerRelation, pools) && isKnown;
    }
  }
  return isKnown;
}

function addAssociationPools(model: Model, associations: unknown, pools: Set<Pool>): boolean {
  let isKnown = true;
  for (const [name, nested] of branchesOf(associations)) {
    const reflection = model._reflectOnAssociation(name);
    if (!reflection) {
      isKnown = false;
      continue;
    }
    isKnown = addReflectionPools(reflection, pools) && isKnown;
    if (!reflection.isPolymorphic()) {
      isKnown = addAssociationPools(reflection.klass, nested, pools) && isKnown;
    }
  }
  return isKnown;
}

function addReflectionPools(
  reflection: Reflection,
  pools: Set<Pool>,
  owner?: RecordLike,
  isThroughLoaded = false,
): boolean {
  const { name, scope, throughReflection: through, sourceReflection: source } = reflection;
  let isKnown = true;
  if (through) {
    isKnown = addReflectionPools(through, pools, owner);
    if (!source!.isPolymorphic()) {
      const sourceOwners = isThroughLoaded
        ? (wrap(owner!.association(through.name).target) as RecordLike[])
        : [undefined];
      for (const sourceOwner of sourceOwners) {
        isKnown = addReflectionPools(source!, pools, sourceOwner) && isKnown;
      }
    }
  }
  const klass = reflection.isPolymorphic() ? owner?.association(name).klass : reflection.klass;
  if (!klass) return owner !== undefined && isKnown;
  isKnown = addPools(klass.scopeForAssociation(), pools) && isKnown;
  if (!scope) return isKnown;
  if (scope.length > 0 && !owner) return false;
  return addPools(reflection.scopeFor(klass.unscoped(), owner), pools) && isKnown;
}

function reflectionOf(record: RecordLike, name: string): Reflection | null {
  return (record.constructor as typeof record.constructor & Model)._reflectOnAssociation(name);
}

function isPreloadedByPools(
  records: RecordLike[],
  name: string,
  held: Set<Pool>,
  isThroughLoaded = false,
): boolean {
  const pools = new Set<Pool>();
  const known = new Set<Reflection>();
  try {
    return (
      records.every((record) => {
        const reflection = reflectionOf(record, name);
        if (!reflection) return false;
        if (known.has(reflection)) return true;
        if (!addReflectionPools(reflection, pools)) {
          return addReflectionPools(reflection, pools, record, isThroughLoaded);
        }
        known.add(reflection);
        return true;
      }) && [...pools].every((pool) => held.has(pool))
    );
  } catch {
    return false;
  }
}

async function settle<T>(promise: T | Promise<T>): Promise<PromiseSettledResult<Awaited<T>>> {
  const [settled] = await Promise.allSettled([promise]);
  return settled;
}

async function valueOf<T>(result: Promise<PromiseSettledResult<T>>): Promise<T> {
  const settled = await result;
  if (settled.status === "rejected") throw settled.reason;
  return settled.value;
}

function withHold<T>(lock: Lock, block: () => Promise<T>, held: () => void): Promise<T> {
  const fiber = Fiber.current();
  const isOwned = isMonOwned.call(lock);
  let hold = holds.get(lock);
  let isQueued = false;
  if (!hold || hold.fiber !== fiber || hold.isOwned !== isOwned) {
    hold = undefined;
    const queued = lock.synchronize((): Promise<T> => {
      if (isQueued) return block();
      let release!: () => void;
      const released = new Promise<never>((resolve) => (release = resolve as () => void));
      hold = { fiber, isOwned, run: bindOwner.call(lock), readers: 0, release };
      holds.set(lock, hold);
      return released;
    });
    isQueued = true;
    if (!hold) return queued as Promise<T>;
  }
  const { run } = hold;
  hold.readers += 1;
  held();
  const leave = () => {
    hold!.readers -= 1;
    if (hold!.readers > 0) return;
    if (holds.get(lock) === hold) holds.delete(lock);
    hold!.release();
  };
  return (async () => {
    try {
      return (await run(() => lock.synchronize(block))) as T;
    } finally {
      leave();
    }
  })();
}

function readWithLock<T>(
  pool: Pool,
  reads: Read<unknown>[],
  block: (read: Read<T>, run: Run) => Promise<() => Promise<T>>,
): Read<T> {
  const read = { isLocked: false, isReady: false, isLate: false } as Read<T>;
  const isReady = () => reads.every((read) => read.isReady);
  let result: unknown;
  try {
    result = pool.withConnectionSync((c) => {
      if (pool.isActiveConnection() !== c) return;
      read.isLocked = true;
      const { lock } = c;
      const run = () => {
        read.isReady ||= isReady();
        return block(read, bindOwner.call(lock));
      };
      return withHold(lock, run, () => (read.isReady ||= isReady()));
    });
  } catch (error) {
    if (read.isLocked) throw error;
  }
  read.isLate = !read.isLocked;
  const settling = async () => {
    try {
      const answer = (await (read.isLocked
        ? result
        : block(read, (block) => block()))) as () => Promise<T>;
      return await answer();
    } finally {
      read.isReady = true;
    }
  };
  read.result = settle(settling());
  return read;
}

function withPredicates(relation: AsyncRelation, predicates: Predicate[]): AsyncRelation {
  const WhereClause = relation.whereClause.constructor as new (
    predicates: Predicate[],
  ) => AsyncRelation["whereClause"];
  relation.whereClause = new WhereClause(predicates);
  return relation;
}

function queryAtCall<T>(
  relation: AsyncRelation,
  query: () => Promise<T>,
  filtered: (result: Result) => Promise<T>,
): Read<T> {
  const deferred: Deferred[] = [];
  const { predicates } = relation.whereClause;
  const read = predicates.map((predicate) => {
    const { innerRelations = [] } = predicate;
    if (!innerRelations.some((inner) => "model" in inner || isDeferredPluck(inner))) {
      return predicate;
    }
    const reads = innerRelations.map((inner) => idsAtCall(inner));
    const ids = async () => (await Promise.all(reads.map(({ result }) => valueOf(result)))).flat(1);
    deferred.push({ predicate, reads, ids });
    return Object.create(predicate, {
      innerRelations: { value: [{ ids }] },
    }) as Predicate;
  });
  if (deferred.length > 0) withPredicates(relation, read);
  return readWithLock(
    relation.model.connectionPool(),
    deferred.flatMap(({ reads }) => reads),
    async (read) => {
      if (read.isReady || !read.isLocked) {
        const answer = await query();
        return async () => answer;
      }
      await relation.model.ensureSchemaLoaded();
      if (!isFilterable(relation, deferred)) {
        read.isLate = true;
        return query;
      }
      const bare = withPredicates(
        relation.clone(),
        predicates.filter((predicate) => !deferred.some((other) => other.predicate === predicate)),
      );
      const result = await resultOf(bare);
      return async () => filtered(await filterResult(relation, result, deferred));
    },
  );
}

function idsAtCall(inner: InnerRelation): Read<unknown[]> {
  if (isDeferredPluck(inner)) {
    const { columnNames } = inner;
    const relation = inner.relation as AsyncRelation & {
      pluck(...names: (string | string[])[]): Promise<unknown[]>;
    };
    const copy = relation.clone() as typeof relation;
    const pluck = () => {
      const read = pluckAtCall(copy, columnNames.flat(), () => copy.pluck(...columnNames));
      plucked.set(inner, read);
      return valueOf(read.result);
    };
    let ids!: Promise<unknown[]>;
    stub(relation, "pluck", pluck, [], () => {
      ids = inner.ids();
    });
    const read = readOf(ids, false);
    return Object.assign(Object.create(plucked.get(inner) ?? read), { result: read.result });
  }
  if (!("model" in inner) || inner._isRecordsSynchronous) return readOf(inner.ids());
  const copy = (associationOf(inner) ? inner.scope!() : inner).clone();
  const names = [copy.model.primaryKey ?? "id"].flat();
  return pluckAtCall(copy, names, async () => copy.ids());
}

function readOf(ids: unknown[] | Promise<unknown[]>, isReady = true): Read<unknown[]> {
  const read = { isLocked: false, isReady, isLate: false } as Read<unknown[]>;
  const settling = async () => {
    const settled = await settle(ids);
    read.isReady = true;
    return settled;
  };
  read.result = settling();
  return read;
}

function pluckAtCall(
  copy: AsyncRelation,
  names: string[],
  pluck: () => Promise<unknown[]>,
): Read<unknown[]> {
  return queryAtCall(copy, pluck, async ({ columns, rows }) => {
    const read = readerOf(copy, columns, names);
    return rows.map((row) => (names.length === 1 ? read(row)[0] : read(row)));
  });
}

function keyNames({ left }: Predicate): string[] {
  return "expr" in left! ? left.expr.map(({ name }) => name) : [left!.name];
}

function isFilterable(relation: AsyncRelation, deferred: Deferred[]): boolean {
  return (
    !relation.isEagerLoading &&
    relation.groupValues.length === 0 &&
    relation.selectValues.length === 0 &&
    deferred.every(({ predicate }) =>
      keyNames(predicate).every((name) => isComparedAsCast(relation.model, name)),
    )
  );
}

function isComparedAsCast(model: Model, name: string): boolean {
  const type = model.typeForAttribute(name).type();
  if (type !== "string" && type !== "text") return ["integer", "uuid"].includes(type!);
  const column = model.columnsHash()[name];
  if (!column) return false;
  return column.isCaseSensitive?.() ?? column.collation == null;
}

function readerOf(
  { model }: AsyncRelation,
  columns: string[],
  names: string[],
): (row: unknown[]) => unknown[] {
  const readers = names.map(
    (name) => [model.typeForAttribute(name), columns.indexOf(name)] as const,
  );
  return (row) => readers.map(([type, index]) => type.deserialize(row[index]) ?? null);
}

async function resultOf(relation: AsyncRelation): Promise<Result> {
  relation.limitValue = null;
  relation.offsetValue = null;
  const execMainQuery = relation.execMainQuery.bind(relation);
  let result!: Result;
  Object.defineProperty(relation, "execMainQuery", {
    value: async () => {
      result = await execMainQuery();
      return Object.assign(rbObjDup(result), { rows: [] });
    },
  });
  await relation.execQueries();
  return result;
}

async function filterResult(
  relation: AsyncRelation,
  result: Result,
  deferred: Deferred[],
): Promise<Result> {
  let { rows } = result;
  for (const { predicate, ids } of deferred) {
    const { constructor } = predicate;
    const names = keyNames(predicate);
    const types = names.map((name) => relation.model.typeForAttribute(name));
    const read = readerOf(relation, result.columns, names);
    const keys = (await ids()).map((id) => {
      const values = Array.isArray(id) ? (id as unknown[]) : [id];
      return types.map((type, i) => type.cast(values[i]) ?? null);
    });
    const found = new RbSet<unknown[]>(keys);
    const isDistinct = (key: unknown[]) =>
      keys.every((other) => key.some((value, i) => value !== null && !rbEqual(value, other[i])));
    rows = rows.filter((row) =>
      constructor.name === "DeferredIdsIn" ? found.has(read(row)) : isDistinct(read(row)),
    );
  }
  const offset = Number(relation.offsetValue ?? 0);
  const limit = relation.limitValue == null ? undefined : offset + Number(relation.limitValue);
  return Object.assign(rbObjDup(result), { rows: rows.slice(offset, limit) });
}

async function recordsAtCall(copy: AsyncRelation, load: RelationLoad): Promise<unknown[]> {
  let rows: Promise<unknown[]> | undefined;
  Object.defineProperty(copy, "withConnection", {
    configurable: true,
    value(this: AsyncRelation, block: () => Promise<unknown[]>) {
      Reflect.deleteProperty(this, "withConnection");
      return (rows = this.withConnection(block));
    },
  });
  const records = await copy.records();
  load.rows = [...(rows ? await rows : records)];
  return records;
}

function readRecords(copy: AsyncRelation, load: RelationLoad): Read<unknown[]> {
  const records = () => recordsAtCall(copy, load);
  return queryAtCall(copy, records, (result) => {
    Object.defineProperty(copy, "execMainQuery", { value: () => result });
    return records();
  });
}

function preloadAtCall(copy: AsyncRelation, load: RelationLoad, read: Read<unknown[]>): Preloads {
  const own = copy.model.connectionPool();
  const pools = new Set([own]);
  let isKnown = false;
  try {
    isKnown = addAssociationPools(copy.model, preloadsOf(copy), pools);
  } catch {}

  const holds = [...pools].map((pool) => holdAtCall(pool, read));
  const isHeld = holds.every((hold) => hold.read.isReady);
  const held = holds.filter((hold) => isHeld || (hold.pool === own && hold.read.isLocked));
  for (const hold of holds) if (!held.includes(hold)) hold.release();

  const later: (() => Promise<void>)[] = [];
  const preload = () => copy.preloadAssociations(load.rows);
  const preloadHeld = () =>
    isKnown && held.length === holds.length
      ? preload()
      : preloadByPools(
          copy,
          load.rows as RecordLike[],
          preloadsOf(copy),
          new Set(held.map(({ pool }) => pool)),
          later,
        );
  const preloading = (async () => {
    try {
      const runs = await Promise.all(held.map(({ granted }) => granted));
      if (held.length === 0 || !read.isReady) return void later.push(preload);
      await valueOf(read.result);
      await runs.reduce((block, run) => () => run(block), preloadHeld)();
    } finally {
      for (const { release } of held) release();
    }
  })();

  let started: Promise<void> | undefined;
  let start!: (settled: Promise<PromiseSettledResult<void>>) => void;
  const preloaded = new Promise<PromiseSettledResult<void>>((resolve) => (start = resolve));
  return {
    isComplete: Promise.allSettled([preloading]).then(
      ([{ status }]) => status === "fulfilled" && later.length === 0,
    ),
    preloaded,
    preload() {
      if (started) return started;
      started = (async () => {
        await valueOf(read.result);
        await preloading;
        for (const preload of later) await preload();
      })();
      start(settle(started));
      return started;
    },
  };
}

function holdAtCall(
  pool: Pool,
  read: Read<unknown>,
): { pool: Pool; read: Read<void>; granted: Promise<Run>; release: () => void } {
  let grant!: (run: Run) => void;
  let release!: () => void;
  const granted = new Promise<Run>((resolve) => (grant = resolve));
  const released = new Promise<void>((resolve) => (release = resolve));
  const hold = readWithLock<void>(pool, [read], async (_, run) => {
    grant(run);
    await released;
    return async () => {};
  });
  return { pool, read: hold, granted, release };
}

async function isSourcePreloadedByPools(
  owners: RecordLike[],
  name: string,
  held: Set<Pool>,
  preload: (association: string) => Promise<unknown>,
): Promise<boolean> {
  const through = reflectionOf(owners[0], name)?.throughReflection;
  if (
    !through ||
    !owners.every((owner) => reflectionOf(owner, name)?.throughReflection === through)
  )
    return false;
  if (!isPreloadedByPools(owners, through.name, held)) return false;
  const associations = owners.map((owner) => owner.association(through.name));
  const unloaded = associations.filter((association) => !association.isLoaded());
  try {
    await preload(through.name);
    return isPreloadedByPools(owners, name, held, true);
  } finally {
    for (const association of unloaded) association.reset();
  }
}

async function preloadByPools(
  copy: AsyncRelation,
  records: RecordLike[],
  associations: unknown,
  pools: Set<Pool>,
  later: (() => Promise<void>)[],
  isPolymorphic = false,
): Promise<void> {
  for (const [name, nested] of branchesOf(associations)) {
    const owners = isPolymorphic ? records.filter((record) => reflectionOf(record, name)) : records;
    const preload = (association: unknown) => {
      const relation = copy.clone();
      relation.includesValues = [];
      relation.preloadValues = [association];
      return relation.preloadAssociations(owners);
    };
    if (
      !isPreloadedByPools(owners, name, pools) &&
      !(await isSourcePreloadedByPools(owners, name, pools, preload))
    ) {
      later.push(() => preload(nested == null ? name : { [name]: nested }));
      continue;
    }
    await preload(name);
    if (nested == null) continue;
    const targets = owners.flatMap((owner) => wrap(owner.association(name).target) as RecordLike[]);
    await preloadByPools(
      copy,
      [...new Set(targets)],
      nested,
      pools,
      later,
      owners.some((owner) => reflectionOf(owner, name)!.isPolymorphic()),
    );
  }
}

function loadWith(relation: AsyncRelation, rows: () => Promise<unknown[]>): Promise<unknown> {
  let loading!: Promise<unknown>;
  stub(relation, "withConnection", rows, [], () => {
    loading = relation.load();
  });
  return loading;
}

function associationOf(relation: AsyncRelation): AsyncAssociation | null {
  return "loadTarget" in relation ? relation.proxyAssociation! : null;
}

function readAtCall(relation: AsyncRelation): RelationLoad {
  const load = { isLate: false, query: null, settle: null } as RelationLoad;
  const association = associationOf(relation);
  const isLoaded = relation._isRecordsSynchronous || relation.loaded;
  let shown: unknown[] | null = null;
  const inspectLoaded = async () =>
    association ? withRecords(relation, relation.target!).inspect() : relation.inspect();
  const inspected = isLoaded ? inspectLoaded() : null;
  load.records = (async () => {
    if (relation._isRecordsSynchronous) return relation.toAry()!;
    if (relation.loaded) return [...(await relation.records())];
    if (association?.isViolatesStrictLoading()) return relation.records();
    const memory = association ? relation.target! : [];
    const persisted = memory.filter((record) => record.isPersisted()).map(stateAtCall);
    const built = memory.filter((record) => !record.isPersisted());
    const builtAtCall = built.map(inspectAtCall);
    const copy = (association ? relation.scope!() : relation).clone().skipPreloadingBang();
    const read = readRecords(copy, load);
    load.query = { copy, read };
    const records = [...(await valueOf(read.result))];
    load.isLate = read.isLate;
    if (!association) return records;
    load.rows = records;
    shown = [...records, ...builtAtCall];
    return [...mergeAtCall(association, records as RecordLike[], persisted), ...built];
  })();
  load.compared = load.records;
  load.inspected =
    inspected ?? load.records.then((records) => withRecords(relation, shown ?? records).inspect());
  load.read = Promise.allSettled([load.records, load.inspected]);
  return load;
}

function stateAtCall(record: RecordLike): RecordState {
  return {
    record,
    attributes: deepDup(record.attributes),
    changed: record.changedAttributeNamesToSave,
  };
}

function inspectAtCall(record: RecordLike): { inspect(): string } {
  try {
    const inspected = record.inspect();
    return { inspect: () => inspected };
  } catch {
    return record;
  }
}

function mergeAtCall(
  association: AsyncAssociation,
  rows: RecordLike[],
  persisted: RecordState[],
): RecordLike[] {
  const destroyed: RecordLike[] = [];
  const memory: RecordLike[] = [];
  const shown: [RecordLike, Record<string, unknown>][] = [];
  const pick = (attributes: Record<string, unknown>, names: string[]) =>
    Object.fromEntries(names.map((name) => [name, attributes[name]]));
  for (const { record, attributes, changed } of persisted) {
    (record.isPersisted() ? memory : destroyed).push(record);
    const row = rows.find((row) => rbEqual(row, record));
    if (!row) continue;
    const { attributes: queried } = row;
    const klass = row.constructor as typeof row.constructor & {
      isReadonlyAttribute(name: string): boolean;
    };
    const { attributes: live } = record;
    const names = Object.keys(queried).filter((name) => Object.hasOwn(attributes, name));
    const kept = names.filter((name) => changed.includes(name) || klass.isReadonlyAttribute(name));
    const written = names.filter((name) => !rbEqual(live[name], attributes[name]));
    shown.push([row, { ...pick(queried, written), ...pick(attributes, kept) }]);
    writeAttributes(row, pick(live, [...kept, ...written]));
  }
  const merged = association
    .mergeTargetLists(rows, memory)
    .map((record) => destroyed.find((other) => rbEqual(other, record)) ?? record);
  for (const [row, attributes] of shown) writeAttributes(row, attributes);
  return merged;
}

function writeAttributes(record: RecordLike, attributes: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(attributes)) {
    record._attributes.writeFromUser(name, value);
  }
}

function loadAtCall(relation: AsyncRelation, loads: Loads): Promise<unknown[]> {
  const association = associationOf(relation);
  const isUnloaded =
    !relation._isRecordsSynchronous && !relation.loaded && !association?.isViolatesStrictLoading();
  const loading = isUnloaded ? loadInFlight(relation, association) : null;
  const load = (loading && inFlight.get(loading)) ?? loads.get(relation) ?? readAtCall(relation);
  loads.set(relation, load);
  if (isUnloaded && !loading) seat(relation, association, load);
  return load.compared;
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
  const { query } = load;
  const preloads =
    query && preloadsOf(query.copy).length > 0 ? preloadAtCall(query.copy, load, query.read) : null;
  const rows = async () => {
    await load.records;
    await preloads?.preload();
    return [...load.rows];
  };
  const start = association
    ? seatTarget(relation, association, load, rows)
    : seatRecords(relation, load, rows, preloads !== null);
  if (preloads) {
    load.compared = (async () => {
      const records = await load.records;
      await valueOf(preloads.preloaded);
      return records;
    })();
    load.settle = () => Promise.allSettled([preloads.preload(), start()]);
    const { read, settle } = load;
    load.read = Promise.allSettled([
      read,
      preloads.isComplete.then((isComplete) => (isComplete ? settle() : null)),
    ]);
  } else {
    const settled = Promise.allSettled([start()]);
    load.settle = () => settled;
  }
}

function seatRecords(
  relation: AsyncRelation,
  load: RelationLoad,
  rows: () => Promise<unknown[]>,
  isDeferred: boolean,
): () => Promise<unknown> {
  const start = () => {
    const loading = loadWith(relation, rows);
    if (relation._loadResult) inFlight.set(relation._loadResult, load);
    return loading;
  };
  if (!isDeferred) return start;
  let loading: Promise<unknown> | undefined;
  const settle = () => {
    if (relation._loadResult === deferred) {
      relation._loadResult = null;
      loading = start();
    }
    return loading ?? Promise.resolve();
  };
  const deferred = {
    then: (...args: Parameters<Promise<unknown>["then"]>) => settle().then(...args),
  } as Promise<unknown[]>;
  relation._loadResult = deferred;
  inFlight.set(deferred, load);
  return settle;
}

function seatTarget(
  relation: AsyncRelation,
  association: AsyncAssociation,
  load: RelationLoad,
  rows: () => Promise<unknown[]>,
): () => Promise<void> {
  const persisted = association.target.filter((record) => record.isPersisted());
  const hooks: [object, string][] = [
    [association, "loadTarget"],
    [association, "reset"],
    [relation, "reset"],
    [association, "callback"],
  ];
  const removed: unknown[] = [];
  const isPending = () => inFlight.get(association) === load;
  const unhook = () => {
    inFlight.delete(association);
    for (const [host, name] of hooks) Reflect.deleteProperty(host, name);
  };
  const seatRows = async () => {
    try {
      await rows();
      const records = (await load.records) as RecordLike[];
      if (!isPending() || association.isLoaded()) return;
      const added = association.target.filter(
        (record) =>
          (!persisted.includes(record) || removed.includes(record)) && !records.includes(record),
      );
      const dropped = load.isLate ? [...removed, ...added] : removed;
      const kept = records.filter((record) => !dropped.some((other) => rbEqual(other, record)));
      association.target = [...kept, ...added];
    } finally {
      if (isPending()) unhook();
    }
  };
  let loading: Promise<void> | undefined;
  const start = () => (isPending() ? (loading ??= seatRows()) : (loading ?? Promise.resolve()));
  for (const [host, name] of hooks) {
    Object.defineProperty(host, name, {
      configurable: true,
      value(this: Record<string, (...args: unknown[]) => unknown>, ...args: unknown[]) {
        if (name === "callback") {
          if (args[0] === "afterRemove") removed.push(args[1]);
          return (Object.getPrototypeOf(host) as typeof this)[name].apply(this, args);
        }
        if (name === "loadTarget" && !association.isLoaded()) {
          return start().then(() => association.loadTarget());
        }
        if (this === host) unhook();
        else delete this[name];
        return this[name]();
      },
    });
  }
  inFlight.set(association, load);
  return start;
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

    const loads = new Map<object, RelationLoad>();
    const zippedArgs = expectedArgs.map((mod, i) => [mod, args[i]] as const);
    let fmt = `mocked method ${muPp(sym)} called with unexpected arguments`;
    let fullyMatched = zippedArgs.every(
      (pair) => this.#caseEqual(pair, loads, fmt, [args]) || rbEqual(...pair),
    );

    if (!fullyMatched) throw this.#unexpected(loads, fmt, [args]);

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
      throw this.#unexpected(loads, fmt, [expectedKwargs, kwargs]);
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
    if (answer instanceof Promise) this.#await(pair, () => answer, loads, fmt, shown);
    return rtest(answer);
  }

  #unexpected(loads: Loads, fmt: string, shown: unknown[]): MockExpectationError {
    if (loads.size > 0) this.#await([null, null], () => false, loads, fmt, shown);
    return new MockExpectationError(`${fmt} ${shown.map((obj) => muPp(obj)).join(" vs ")}`);
  }

  #await(
    pair: readonly [unknown, unknown],
    answer: () => unknown,
    loads: Loads,
    fmt: string,
    shown: unknown[],
  ): void {
    const relations = asyncInspects(shown);
    for (const relation of relations as Set<AsyncRelation>) {
      if (!loads.has(relation)) loads.set(relation, readAtCall(relation));
    }
    this.#comparisons.push({
      pair,
      answer: new Thread(answer),
      message: `${fmt} ${shown.map((obj) => muPp(obj)).join(" vs ")}`,
      relations,
      loads,
    });
  }

  /** @noRailsEquivalent PERMANENT */
  async awaitComparisons(): Promise<void> {
    const loads = new Set(this.#comparisons.flatMap(({ loads }) => [...loads.values()]));
    await Promise.all(
      [...loads].map(async ({ read, settle }) => {
        await read;
        await settle?.();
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
