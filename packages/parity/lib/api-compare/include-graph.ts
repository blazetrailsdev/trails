import { partitionNegatedCalls } from "./enumerable-idioms.js";

/**
 * The structural minimum this walk reads off an entity. Stated structurally
 * rather than as `ClassInfo` so the cross-file audit
 * (`audit-cross-file-calls.ts`) can resolve through the very same walk the gate
 * uses, instead of keeping a second, looser copy of it.
 */
export interface GraphMethod {
  name: string;
  writer?: boolean;
  calls?: string[];
}

export interface GraphEntity {
  name: string;
  file?: string;
  reExportedFrom?: string;
  includes: string[];
  extends: string[];
  delegatesTo?: string[];
  instanceMethods: GraphMethod[];
  classMethods: GraphMethod[];
}

/**
 * The include/extends graph the calls-parity gate resolves candidates
 * through (RFC 0083).
 *
 * Rails attributes a mixed-in module's methods to the INCLUDING class's file,
 * so a Ruby method that lives in `postgresql/schema_statements.rb` is
 * name-matched against `postgresql-adapter.ts` and charged with the whole
 * mixin's call set. When trails ports that body onto a class the paired class
 * genuinely reaches — through a recorded `includes` / `extends` edge — the
 * omission is an attribution artifact, not a dropped call.
 *
 * The walk is over the RECORDED edge names in `ts-api.json` only. It must not
 * resolve through filename or directory proximity, nor through "a body of this
 * name anywhere in the package": the cross-file audit
 * (`rfcs/0083-.../cross-file-audit.md`) measured that looser rule crediting
 * `abstract-mysql-adapter.ts` with calls made in
 * `postgresql/schema-statements-class.ts`, and `cache/file-store.ts` with
 * `cache/memory-store.ts` — sibling implementations of one interface, where a
 * per-adapter dropped step is exactly what the gate exists to catch. An edge
 * naming no entity in the package (a cross-package mixin, an inline object
 * literal) drops out of the walk silently; it never falls back to a looser
 * match.
 */
export interface IncludeGraph {
  entitiesByFile: Map<string, GraphEntity[]>;
  entitiesByName: Map<string, GraphEntity[]>;
  fileFunctions: Record<string, GraphMethod[]>;
}

/**
 * Index one package's classes and modules by file and by name. Package-scoped
 * by design — an edge that resolves only in a dep package is out of scope, so
 * cross-package name collisions cannot lend a call-set.
 *
 * A barrel re-export (`cache/index.ts` → `cache/store.ts:Store`) collapses onto
 * its ORIGIN entity, so a name backed by one real declaration stays
 * unambiguous however many barrels re-export it, and `index.ts:DatabaseAdapter`
 * still resolves the alias it re-exports.
 */
export function buildIncludeGraph(
  entities: Iterable<GraphEntity>,
  fileFunctions: Record<string, GraphMethod[]> = {},
): IncludeGraph {
  const all = [...entities].filter((e) => (e.file ?? "") !== "");
  const byKey = new Map<string, GraphEntity>();
  for (const entity of all) byKey.set(`${entity.file}:${entity.name}`, entity);
  const origin = (entity: GraphEntity): GraphEntity => {
    const seen = new Set<string>();
    let current = entity;
    while (current.reExportedFrom !== undefined && !seen.has(current.reExportedFrom)) {
      seen.add(current.reExportedFrom);
      const next = byKey.get(current.reExportedFrom);
      if (!next) break;
      current = next;
    }
    return current;
  };

  const entitiesByFile = new Map<string, GraphEntity[]>();
  const entitiesByName = new Map<string, GraphEntity[]>();
  const namedKeys = new Map<string, Set<string>>();
  for (const entity of all) {
    push(entitiesByFile, entity.file!, entity);
    const target = origin(entity);
    const keys = namedKeys.get(entity.name) ?? new Set<string>();
    const key = `${target.file}:${target.name}`;
    if (!keys.has(key)) {
      keys.add(key);
      namedKeys.set(entity.name, keys);
      push(entitiesByName, entity.name, target);
    }
  }
  return { entitiesByFile, entitiesByName, fileFunctions };
}

function push<V>(map: Map<string, V[]>, key: string, value: V): void {
  const existing = map.get(key);
  if (existing) existing.push(value);
  else map.set(key, [value]);
}

/**
 * Entities reachable from `tsFile` by the transitive closure of recorded
 * `includes` / `extends` names. Entities declared in `tsFile` itself are never
 * returned — the caller already holds its own file's call-sets.
 *
 * An edge name that resolves to more than one entity is DROPPED, not
 * disambiguated: `DatabaseStatements` names a module under `abstract/`,
 * `mysql/`, `postgresql/` and `sqlite3/`, so following every candidate credits
 * one adapter with another adapter's calls, and picking one by path proximity is
 * the filename heuristic this resolution must not use.
 *
 * `delegation` additionally follows recorded `delegatesTo` edges. The gate never
 * passes it — it exists so the cross-file audit can measure what a
 * delegation-following rule WOULD resolve without re-implementing the walk.
 */
export function includeGraphEntities(
  tsFile: string,
  graph: IncludeGraph,
  { delegation = false }: { delegation?: boolean } = {},
): GraphEntity[] {
  const reached: GraphEntity[] = [];
  const seenEdges = new Set<string>();
  const queue = [...(graph.entitiesByFile.get(tsFile) ?? [])];
  while (queue.length > 0) {
    const entity = queue.pop()!;
    const edges = [
      ...entity.includes,
      ...entity.extends,
      ...(delegation ? (entity.delegatesTo ?? []) : []),
    ];
    for (const name of edges) {
      if (seenEdges.has(name)) continue;
      seenEdges.add(name);
      const targets = graph.entitiesByName.get(name) ?? [];
      if (targets.length !== 1) continue;
      const target = targets[0];
      if ((target.file ?? "") !== tsFile) reached.push(target);
      queue.push(target);
    }
  }
  return reached;
}

/**
 * The entities declared in `tsFile` whose own recorded `includes` / `extends`
 * closure reaches an entity named `moduleName` — i.e. the TS hosts a Ruby
 * module of that name was flattened onto.
 *
 * Per-ENTITY, unlike `includeGraphEntities`: `resolveTsOwner` asks which of a
 * file's several declarations of one member name ported a given Ruby module, so
 * a file-wide closure would answer "all of them". The edge rules are the same —
 * recorded names only, and an edge naming more than one entity is dropped.
 */
export function includeGraphHosts(
  tsFile: string,
  moduleName: string,
  graph: IncludeGraph,
): Set<string> {
  const hosts = new Set<string>();
  for (const entity of graph.entitiesByFile.get(tsFile) ?? []) {
    const seenEdges = new Set<string>();
    const queue = [entity];
    while (queue.length > 0) {
      const current = queue.pop()!;
      for (const name of [...current.includes, ...current.extends]) {
        if (name === moduleName) hosts.add(entity.name);
        if (seenEdges.has(name)) continue;
        seenEdges.add(name);
        const targets = graph.entitiesByName.get(name) ?? [];
        if (targets.length === 1) queue.push(targets[0]);
      }
    }
  }
  return hosts;
}

/**
 * The name a TS member's BODY is recorded under. A get/set pair is two bodies
 * under one TS name, so a `set` accessor's is keyed the way Ruby spells the
 * writer (`ownerClass=`), a spelling no TS name can collide with. Pooled under
 * the bare name neither body was the name's only one, and the pair recorded no
 * skeleton.
 */
export function tsBodyName(tsName: string, writer: boolean): string {
  return writer ? `${tsName}=` : tsName;
}

/** The name one artifact row's body is keyed by (see {@link tsBodyName}). */
export function bodyNameOf(row: { tsName: string; tsWriter?: true }): string {
  return tsBodyName(row.tsName, row.tsWriter === true);
}

/** The inverse of {@link tsBodyName}: the member a body name was recorded for. */
export function tsMemberOf(bodyName: string): { tsName: string; tsWriter?: true } {
  return bodyName.endsWith("=")
    ? { tsName: bodyName.slice(0, -1), tsWriter: true }
    : { tsName: bodyName };
}

/**
 * The call-sets of `tsName` bodies on `entities` (the output of
 * `includeGraphEntities`), partitioned into plain, negated and foreign-read calls.
 *
 * Resolution is per-ENTITY, not per-file: a barrel (`cache/index.ts`) holds a
 * re-exported entry for every store in the package, so unioning a reached
 * FILE's methods by name would let `MemoryStore#deleteMatched` discharge a call
 * missing from `FileStore#deleteMatched` — the sibling-implementation
 * cross-credit the cross-file audit rejected. A reached entity's own file
 * functions ARE included: trails' `include` convention (CLAUDE.md) ports a
 * mixin's bodies as `this`-typed file functions that the entity re-binds, so
 * the real body lives there and nowhere else.
 */
export function includeGraphCallSets(
  entities: readonly GraphEntity[],
  tsName: string,
  graph: IncludeGraph,
): {
  calls: Set<string>;
  negated: Set<string>;
  foreignReads: Set<string>;
  nativeForms: Set<string>;
} {
  const raw: string[] = [];
  const seenFileFunctionFiles = new Set<string>();
  for (const entity of entities) {
    for (const method of [...entity.instanceMethods, ...entity.classMethods]) {
      if (tsBodyName(method.name, method.writer === true) === tsName)
        raw.push(...(method.calls ?? []));
    }
    const file = entity.file ?? "";
    if (file === "" || seenFileFunctionFiles.has(file)) continue;
    seenFileFunctionFiles.add(file);
    for (const fn of graph.fileFunctions[file] ?? []) {
      if (fn.name === tsName) raw.push(...(fn.calls ?? []));
    }
  }
  return partitionNegatedCalls(raw);
}
