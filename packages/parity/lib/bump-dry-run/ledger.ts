/**
 * The pure half of `pnpm parity:bump:dry-run` (RFC 0191 § 2 "How the size was
 * measured", § 3 "The bump ledger"): merging a candidate's Ruby manifests over
 * the active ones, deriving the ledger seed, and attributing every new gate
 * row to a seed row.
 *
 * Hard rules: no node:* imports, no process.*, no I/O.
 */

import type { ArmMismatch, SkeletonRow } from "../api-compare/report-arms.js";

/** A body pin's identity: `body-pins.ts`'s `keyOf` grain. */
export interface PairKey {
  package: string;
  rubyFile: string;
  rubyName: string;
}

/** One `output/body-hashes.json` record. */
export interface HashRecord extends PairKey {
  tsFile: string;
  tsName: string;
  digest: string;
}

export interface Pin extends PairKey {
  digest: string;
}

export interface PairSeedRow extends PairKey {
  kind: "drift" | "removed" | "signature" | "constant" | "member";
  from: string;
  to: string;
}

export interface TestSeedRow {
  package: string;
  rubyFile: string;
  path: string;
  kind: "changed" | "moved";
  /** `kind: "moved"` only: the describe path the test sits under at `to`. */
  toPath?: string;
  from: string;
  to: string;
}

export interface RubyTestCase {
  path: string;
  description: string;
  file: string;
  ancestors?: string[];
  [field: string]: unknown;
}

export interface RubyTestManifest {
  packages: Record<string, { files: { file: string; testCases: RubyTestCase[] }[] }>;
  [field: string]: unknown;
}

export function pairKey(k: PairKey): string {
  return `${k.package} ${k.rubyFile} ${k.rubyName}`;
}

/**
 * The active manifest with `packages`' entries replaced by the candidate's.
 * A package the candidate lacks is dropped, as a bump that removes a gem
 * would drop it; every other source's package is the active one.
 */
export function mergeManifest<M extends { packages: Record<string, unknown> }>(
  active: M,
  candidate: M,
  packages: readonly string[],
): M {
  const merged: Record<string, unknown> = { ...active.packages };
  for (const name of packages) {
    if (name in candidate.packages) merged[name] = candidate.packages[name];
    else delete merged[name];
  }
  return { ...active, packages: merged };
}

/** The DRIFT and STALE pins of `pins` against the candidate's digests. */
export function pairSeed(
  pins: readonly Pin[],
  candidate: readonly HashRecord[],
  from: string,
  to: string,
): PairSeedRow[] {
  const current = new Map(candidate.map((r) => [pairKey(r), r.digest]));
  const rows: PairSeedRow[] = [];
  for (const pin of pins) {
    const digest = current.get(pairKey(pin));
    if (digest === pin.digest) continue;
    const kind = digest === undefined ? "removed" : "drift";
    rows.push({
      package: pin.package,
      rubyFile: pin.rubyFile,
      rubyName: pin.rubyName,
      kind,
      from,
      to,
    });
  }
  return rows.sort((a, b) => cmp(pairKey(a), pairKey(b)));
}

/** What test-compare compares: everything a case carries but its location. */
export function testSignature(tc: RubyTestCase): string {
  const { line: _line, file: _file, ...rest } = tc;
  return stableJson(rest);
}

export function testIndex(manifest: RubyTestManifest, pkg: string): Map<string, RubyTestCase> {
  const out = new Map<string, RubyTestCase>();
  for (const file of manifest.packages[pkg]?.files ?? []) {
    for (const tc of file.testCases) out.set(`${file.file} ${tc.path}`, tc);
  }
  return out;
}

export interface TestDelta {
  before: number;
  after: number;
  added: number;
  removed: number;
  changed: string[];
  /** Test keys (`<file> <path>`) at the active ref and at the candidate. */
  moved: { from: string; to: string }[];
}

/**
 * Per-package test delta between two `rails-tests.json` manifests. A test is
 * `moved` when a removed path's description and file reappear under a new
 * describe path, and `changed` when its path survives with a new signature.
 * Same-named tests under sibling describes (`should handle nil` under each
 * `Nodes::*`) each move to the new path sharing the longest tail with their
 * own, and no new path is taken twice.
 */
export function testDelta(
  active: RubyTestManifest,
  candidate: RubyTestManifest,
  pkg: string,
): TestDelta {
  const a = testIndex(active, pkg);
  const c = testIndex(candidate, pkg);
  const changed: string[] = [];
  const removedKeys: string[] = [];
  for (const [key, tc] of a) {
    const next = c.get(key);
    if (next === undefined) removedKeys.push(key);
    else if (testSignature(tc) !== testSignature(next)) changed.push(key);
  }
  const addedKeys = [...c.keys()].filter((k) => !a.has(k));
  const addedByName = new Map<string, string[]>();
  for (const k of addedKeys) {
    const tc = c.get(k)!;
    const name = `${tc.file} ${tc.description}`;
    addedByName.set(name, [...(addedByName.get(name) ?? []), k]);
  }
  const tail = (x: string, y: string) => {
    let n = 0;
    while (n < x.length && n < y.length && x.at(-1 - n) === y.at(-1 - n)) n++;
    return n;
  };
  const moved: { from: string; to: string }[] = [];
  for (const k of removedKeys) {
    const tc = a.get(k)!;
    const open = addedByName.get(`${tc.file} ${tc.description}`) ?? [];
    if (open.length === 0) continue;
    const best = open.reduce((b, next) => (tail(next, k) > tail(b, k) ? next : b));
    open.splice(open.indexOf(best), 1);
    moved.push({ from: k, to: best });
  }
  return {
    before: a.size,
    after: c.size,
    added: addedKeys.length - moved.length,
    removed: removedKeys.length - moved.length,
    changed: changed.sort(),
    moved: moved.sort((x, y) => cmp(x.from, y.from)),
  };
}

/**
 * The test half of the seed: a changed or moved test whose Rails file
 * test-compare matched and whose description it did not report missing.
 * `missing` maps `<package> <rubyFile>` to that file's missing descriptions;
 * a file absent from it has no convention TS file and matches nothing.
 */
export function testSeed(
  pkg: string,
  delta: TestDelta,
  active: RubyTestManifest,
  missing: ReadonlyMap<string, ReadonlySet<string>>,
  from: string,
  to: string,
): TestSeedRow[] {
  const index = testIndex(active, pkg);
  const rows: TestSeedRow[] = [];
  const add = (key: string, kind: TestSeedRow["kind"], toKey?: string) => {
    const tc = index.get(key)!;
    const fileMissing = missing.get(`${pkg} ${tc.file}`);
    if (fileMissing === undefined || fileMissing.has(tc.description)) return;
    const toPath = toKey === undefined ? {} : { toPath: toKey.slice(tc.file.length + 1) };
    rows.push({ package: pkg, rubyFile: tc.file, path: tc.path, kind, ...toPath, from, to });
  };
  for (const key of delta.changed) add(key, "changed");
  for (const m of delta.moved) add(m.from, "moved", m.to);
  return rows;
}

/** A gate row: any object of a gate artifact naming a package and TS file. */
export interface GateRow {
  package: string;
  tsFile: string;
  rubyName?: string;
  tsName?: string;
  [field: string]: unknown;
}

/** Every row-shaped object in a gate artifact, at any depth. */
export function gateRows(artifact: unknown): GateRow[] {
  const out: GateRow[] = [];
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) {
      for (const item of x) walk(item);
    } else if (x !== null && typeof x === "object") {
      const o = x as Record<string, unknown>;
      if (typeof o.package === "string" && typeof o.tsFile === "string") out.push(o as GateRow);
      else for (const v of Object.values(o)) walk(v);
    }
  };
  walk(artifact);
  return out;
}

/**
 * The `call-skeletons.json` rows whose arms miss a `throw`. `gateRows` also
 * collects the artifact's `uncomparedArmTags` entries, which carry no
 * `ruby` / `ts` skeletons, so they are dropped before `compareArms` sees them.
 */
export function skeletonThrowRows(
  rows: readonly GateRow[],
  compareArms: (row: SkeletonRow) => ArmMismatch | undefined,
): GateRow[] {
  return rows.filter((r) => {
    if (!Array.isArray(r.ruby) || !Array.isArray(r.ts)) return false;
    const arms = compareArms(r as unknown as SkeletonRow);
    return arms !== undefined && "missing" in arms && arms.missing.includes("throw");
  });
}

/** The rows of `candidate` that `active` does not carry. */
export function newRows(active: readonly GateRow[], candidate: readonly GateRow[]): GateRow[] {
  const seen = new Set(active.map(stableJson));
  return candidate.filter((r) => !seen.has(stableJson(r)));
}

export type Attribution =
  | "drift"
  | "removed"
  | "signature"
  | "constant"
  | "member"
  | "unpinnedChanged"
  | "fileSeed";

export interface Attributed {
  row: GateRow;
  attribution: Attribution | null;
}

/**
 * Attribute each new row to the seed. A row naming a method is looked up as
 * the pair `body-hashes.json` records for its (package, tsFile, rubyName); it
 * is a seed row's if that pair is in the seed, `unpinnedChanged` if the pair
 * has no pin but its digest moved. A row naming no method (extra surface) is
 * the file's if any seed pair maps to its TS file. Anything else is residue.
 */
export function attribute(
  rows: readonly GateRow[],
  seed: readonly PairSeedRow[],
  active: readonly HashRecord[],
  candidate: readonly HashRecord[],
): Attributed[] {
  const seedKind = new Map(seed.map((s) => [pairKey(s), s.kind]));
  const byTs = new Map<string, HashRecord[]>();
  for (const r of [...candidate, ...active]) {
    const k = `${r.package} ${r.tsFile} ${r.rubyName}`;
    byTs.set(k, [...(byTs.get(k) ?? []), r]);
  }
  const activeDigest = new Map(active.map((r) => [pairKey(r), r.digest]));
  const candidateDigest = new Map(candidate.map((r) => [pairKey(r), r.digest]));
  const seedFiles = new Set<string>();
  for (const r of [...candidate, ...active]) {
    if (seedKind.has(pairKey(r))) seedFiles.add(`${r.package} ${r.tsFile}`);
  }
  return rows.map((row) => {
    if (row.rubyName === undefined) {
      return {
        row,
        attribution: seedFiles.has(`${row.package} ${row.tsFile}`) ? "fileSeed" : null,
      };
    }
    let attribution: Attribution | null = null;
    for (const pair of byTs.get(`${row.package} ${row.tsFile} ${row.rubyName}`) ?? []) {
      const kind = seedKind.get(pairKey(pair));
      if (kind !== undefined) return { row, attribution: kind };
      if (activeDigest.get(pairKey(pair)) !== candidateDigest.get(pairKey(pair))) {
        attribution = "unpinnedChanged";
      }
    }
    return { row, attribution };
  });
}

/** A markdown table, RFC 0191 § 2's shape. */
export function table(header: readonly string[], rows: readonly (string | number)[][]): string {
  const line = (cells: readonly (string | number)[]) => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

export function stableJson(x: unknown): string {
  return JSON.stringify(x, (_k, v) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => cmp(a, b)))
      : v,
  );
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The part of `convention-comparison.json` the test seed reads. */
export interface ComparedFile {
  rubyFile: string;
  tsFileExists: boolean;
  missingTests?: string[];
  gateMismatches?: { rubyPath: string }[];
  assertionMismatches?: { rubyPath: string }[];
  kindMismatches?: { rubyPath: string }[];
  valueMismatches?: { rubyPath: string }[];
}

const AXES = [
  "gateMismatches",
  "assertionMismatches",
  "kindMismatches",
  "valueMismatches",
] as const;

/** `<package> <rubyFile> <rubyPath>` → the mismatch axes test-compare reports for the test at that normalized path. */
export function mismatchAxes(
  results: readonly { package: string; files?: ComparedFile[] }[],
): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const r of results) {
    for (const f of r.files ?? []) {
      for (const axis of AXES) {
        for (const m of f[axis] ?? []) {
          const k = `${r.package} ${f.rubyFile} ${m.rubyPath}`;
          out.set(k, (out.get(k) ?? new Set()).add(axis));
        }
      }
    }
  }
  return out;
}

/**
 * The seed rows the flip actually suspends: a test the candidate comparison
 * reports on an axis the active comparison did not. A changed test trails
 * still agrees with would be a stale row from birth, and one that already
 * mismatched at the active ref is debt the base already counts. A moved test
 * is read at its old path in `active` and its new one in `candidate`;
 * `normalize` spells a manifest path as test-compare's `rubyPath`.
 */
export function suspendedTests(
  rows: readonly TestSeedRow[],
  normalize: (path: string) => string,
  active: ReadonlyMap<string, ReadonlySet<string>>,
  candidate: ReadonlyMap<string, ReadonlySet<string>>,
): TestSeedRow[] {
  return rows.filter((row) => {
    const k = (p: string) => `${row.package} ${row.rubyFile} ${normalize(p)}`;
    const before = active.get(k(row.path)) ?? new Set<string>();
    return [...(candidate.get(k(row.toPath ?? row.path)) ?? [])].some((axis) => !before.has(axis));
  });
}

/**
 * The `signature` half of the pair seed: a pinned pair the body seed does not
 * hold that gains a parameter-name or block-parameter row at the candidate. A
 * signature can change with no body change (`def try(*)` → `def try(*, &)`),
 * so no DRIFT pin names it.
 */
export function signatureSeed(
  active: readonly PairKey[],
  candidate: readonly PairKey[],
  bodySeed: readonly PairKey[],
  pins: readonly Pin[],
  from: string,
  to: string,
): PairSeedRow[] {
  const tally = (rows: readonly PairKey[]) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(pairKey(r), (m.get(pairKey(r)) ?? 0) + 1);
    return m;
  };
  const before = tally(active);
  const seeded = new Set(bodySeed.map(pairKey));
  const pinned = new Set(pins.map(pairKey));
  const out = new Map<string, PairSeedRow>();
  for (const [k, n] of tally(candidate)) {
    if (n <= (before.get(k) ?? 0) || seeded.has(k) || !pinned.has(k)) continue;
    const r = candidate.find((c) => pairKey(c) === k)!;
    out.set(k, {
      package: r.package,
      rubyFile: r.rubyFile,
      rubyName: r.rubyName,
      kind: "signature",
      from,
      to,
    });
  }
  return [...out.values()].sort((a, b) => cmp(pairKey(a), pairKey(b)));
}

interface ApiEntity {
  file?: string;
  instanceMethods?: { name: string; file?: string; bodyDigest?: string }[];
  classMethods?: { name: string; file?: string; bodyDigest?: string }[];
}

/** `rails-api.json`, as far as {@link unpinnedSeed} reads it. */
export interface ApiConstants {
  packages: Record<
    string,
    {
      fileConstants?: Record<string, Record<string, unknown>>;
      classes?: Record<string, ApiEntity>;
      modules?: Record<string, ApiEntity>;
    }
  >;
}

/**
 * A package's names no body pin covers, as `<rubyFile> <name>`: its constants
 * (file constants, and classes and modules by their last segment) and its
 * bodiless members (an attr reader, a `delegate`, an alias, a generated
 * method). `defined` holds every name a file defines, pinned or not.
 */
function unpinnedUnits(pkg: ApiConstants["packages"][string] | undefined) {
  const constants = new Set<string>();
  const members = new Set<string>();
  const pinned = new Set<string>();
  for (const [file, names] of Object.entries(pkg?.fileConstants ?? {}))
    for (const name of Object.keys(names)) constants.add(`${file} ${name}`);
  for (const [fqn, entity] of Object.entries({ ...pkg?.modules, ...pkg?.classes })) {
    if (entity.file) constants.add(`${entity.file} ${fqn.split("::").at(-1)}`);
    for (const m of [...(entity.instanceMethods ?? []), ...(entity.classMethods ?? [])])
      (m.bodyDigest === undefined ? members : pinned).add(`${m.file ?? entity.file} ${m.name}`);
  }
  const defined = new Set([...constants, ...members, ...pinned]);
  for (const k of pinned) members.delete(k);
  return { constants, members, defined };
}

/**
 * The unpinned half of the pair seed. Body pins cover method bodies only, so
 * a name the candidate drops that has none seeds no `removed` row: a constant
 * (`redis.rb`'s `ConnectionError`, a class or a module) seeds a `constant` row
 * where its name is a new extra-surface name in the TS file the Ruby file maps
 * to, and a bodiless member (`TableMetadata`'s delegated `join_primary_key`)
 * a `member` row where a TS spelling of it is a new extra there or one of the
 * file's `internal` names.
 */
export function unpinnedSeed(
  active: ApiConstants,
  candidate: ApiConstants,
  freshExtras: readonly { package: string; tsFile: string; tsName?: string }[],
  internal: readonly { package: string; tsFile: string; tsName?: string }[],
  packages: readonly string[],
  tsFileOf: (rubyFile: string, pkg: string) => string,
  tsNamesOf: (rubyName: string, pkg: string) => readonly string[],
  from: string,
  to: string,
): PairSeedRow[] {
  const key = (e: { package: string; tsFile: string; tsName?: string }) =>
    `${e.package} ${e.tsFile} ${e.tsName}`;
  const fresh = new Set(freshExtras.map(key));
  const declared = new Set([...fresh, ...internal.map(key)]);
  const rows: PairSeedRow[] = [];
  for (const pkg of packages) {
    const before = unpinnedUnits(active.packages[pkg]);
    const after = unpinnedUnits(candidate.packages[pkg]).defined;
    for (const kind of ["constant", "member"] as const) {
      for (const unit of before[`${kind}s`]) {
        if (after.has(unit)) continue;
        const at = unit.indexOf(" ");
        const [rubyFile, rubyName] = [unit.slice(0, at), unit.slice(at + 1)];
        const tsFile = tsFileOf(rubyFile, pkg);
        const held =
          kind === "constant"
            ? fresh.has(`${pkg} ${tsFile} ${rubyName}`)
            : [rubyName, ...tsNamesOf(rubyName, pkg)].some((n) =>
                declared.has(`${pkg} ${tsFile} ${n}`),
              );
        if (held) rows.push({ package: pkg, rubyFile, rubyName, kind, from, to });
      }
    }
  }
  return rows.sort((a, b) => cmp(pairKey(a), pairKey(b)));
}
