/**
 * The bump ledger (RFC 0191 § 3): one `vendor/<source>/bump-ledger/pairs/<package>.json`
 * per vendored source and trails package, so burndown PRs in different
 * packages never touch the same file; each row a (package, rubyFile, rubyName) pair that a
 * `ref` bump drifted or removed and whose port has not been re-verified yet.
 * The ledger only shrinks: `body-pins.ts --pin <ruby-file>` deletes the rows it
 * clears, and `lint-bump-ledger.ts` reds a row that no longer names a live
 * DRIFT or STALE pin. With no ledger file, every reader sees an empty ledger.
 *
 * Hard rules: no node:* imports, no process.*, async fs only.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { SOURCES } from "../vendored.js";
import { ROOT_DIR } from "./config.js";
import { rubyFileToTs, rubyMethodToTs } from "../conventions.js";
import { type BodyPin, type PinKey, comparePinKeys, currentDigests, keyOf } from "./body-pins.js";

export const LEDGER_DIR = path.join(ROOT_DIR, "vendor");

export interface LedgerRow extends PinKey {
  kind: "drift" | "removed" | "signature" | "constant" | "member";
  from: string;
  to: string;
  story?: string;
}

/** The directory holding a source's pair-ledger shards. */
export function ledgerDir(source: string, dir = LEDGER_DIR): string {
  return path.join(dir, source, "bump-ledger", "pairs");
}

/** One package's shard of a source's pair ledger. */
export function ledgerPath(source: string, pkg: string, dir = LEDGER_DIR): string {
  return path.join(ledgerDir(source, dir), `${pkg}.json`);
}

/** The vendored source a package is compared from. */
export function sourceOf(packageName: string): string | undefined {
  return SOURCES.find((s) => s.packages.some((p) => p.name === packageName))?.name;
}

export async function loadLedgerFile(file: string): Promise<LedgerRow[]> {
  const text = await fs.readFile(file, "utf-8").catch(() => null);
  return text === null ? [] : (JSON.parse(text) as LedgerRow[]);
}

/** Every shard of one source's pair ledger, merged and sorted. */
export async function loadLedgerSource(source: string, dir = LEDGER_DIR): Promise<LedgerRow[]> {
  const files = await fs.readdir(ledgerDir(source, dir)).catch(() => [] as string[]);
  const rows: LedgerRow[] = [];
  for (const f of files.filter((f) => f.endsWith(".json")).sort())
    rows.push(...(await loadLedgerFile(path.join(ledgerDir(source, dir), f))));
  return rows.sort(comparePinKeys);
}

/** Every source's ledger rows, keyed by source name; a source with no rows is absent. */
export async function loadLedgers(dir = LEDGER_DIR): Promise<Map<string, LedgerRow[]>> {
  const out = new Map<string, LedgerRow[]>();
  for (const s of SOURCES) {
    const rows = await loadLedgerSource(s.name, dir);
    if (rows.length > 0) out.set(s.name, rows);
  }
  return out;
}

/** The shared "is this pair ledgered" reader the gates consult. */
export async function loadLedgered(dir = LEDGER_DIR): Promise<(k: PinKey) => boolean> {
  const keys = new Set<string>();
  for (const rows of (await loadLedgers(dir)).values()) for (const r of rows) keys.add(keyOf(r));
  return (k) => keys.has(keyOf(k));
}

/** One compact row per line, as `serializeShard` writes the body pins. */
export function serializeLedger(rows: readonly object[]): string {
  return rows.length === 0 ? "[]\n" : `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`;
}

export async function saveLedgerFile(file: string, rows: readonly PinKey[]): Promise<void> {
  if (rows.length === 0) {
    await fs.rm(file, { force: true });
    return;
  }
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, serializeLedger([...rows].sort(comparePinKeys)));
}

/**
 * Writes a source's whole pair ledger: one shard per package that has rows,
 * and every other shard removed.
 */
export async function saveLedger(
  source: string,
  rows: readonly PinKey[],
  dir = LEDGER_DIR,
): Promise<void> {
  const shards = new Map<string, PinKey[]>();
  for (const r of rows) shards.set(r.package, [...(shards.get(r.package) ?? []), r]);
  const existing = await fs.readdir(ledgerDir(source, dir)).catch(() => [] as string[]);
  for (const f of existing)
    if (f.endsWith(".json") && !shards.has(f.slice(0, -".json".length)))
      await fs.rm(path.join(ledgerDir(source, dir), f), { force: true });
  for (const [pkg, shard] of shards) await saveLedgerFile(ledgerPath(source, pkg, dir), shard);
  await fs.rmdir(ledgerDir(source, dir)).catch(() => undefined);
}

/**
 * The rows that still name an unresolved pin: a drift row whose pin still
 * differs from the current digest, a removed row whose pin is still in the
 * manifest. Everything else was cleared by a re-pin or a prune.
 */
export function liveRows(
  rows: readonly LedgerRow[],
  pins: readonly BodyPin[],
  current: ReadonlyMap<string, string>,
): LedgerRow[] {
  const pinned = new Map(pins.map((p) => [keyOf(p), p.digest]));
  return rows.filter((r) => {
    const digest = pinned.get(keyOf(r));
    return digest !== undefined && digest !== current.get(keyOf(r));
  });
}

export interface LedgerProblem {
  row: LedgerRow;
  problem: "stale" | "unmatched" | "kind" | "unbumped" | "seed";
}

/**
 * Red arms that need no history: a row whose pin matches the active digest
 * (stale — delete it), and a row with no matched pair (no pin to ledger, or
 * a kind that does not match what the pin's pair is now).
 */
export function checkRows(
  rows: readonly LedgerRow[],
  pins: readonly BodyPin[],
  records: Parameters<typeof currentDigests>[0],
): LedgerProblem[] {
  const pinned = new Map(pins.map((p) => [keyOf(p), p.digest]));
  const current = currentDigests(records);
  const problems: LedgerProblem[] = [];
  for (const row of rows) {
    const pin = pinned.get(keyOf(row));
    const digest = current.get(keyOf(row));
    if (row.kind === "constant" || row.kind === "member") continue;
    if (pin === undefined) problems.push({ row, problem: "unmatched" });
    else if (row.kind === "signature") {
      if (digest === undefined) problems.push({ row, problem: "kind" });
    } else if (pin === digest) problems.push({ row, problem: "stale" });
    else if ((digest === undefined) !== (row.kind === "removed"))
      problems.push({ row, problem: "kind" });
  }
  return problems;
}

/** Rows of `head` whose key `base` does not carry. */
export function addedRows(base: readonly LedgerRow[], head: readonly LedgerRow[]): LedgerRow[] {
  const seen = new Set(base.map(keyOf));
  return head.filter((r) => !seen.has(keyOf(r)));
}

/**
 * On a PR that moves a source's `ref`: the ledger must equal the seed taken
 * from the base's pins against the head's digests, less the rows the PR
 * cleared itself by re-pinning or pruning. A row on one side only is red,
 * and so is a row whose kind, `from` or `to` differs.
 */
export function seedDiff(
  ledger: readonly LedgerRow[],
  seed: readonly Omit<LedgerRow, "story">[],
): LedgerProblem[] {
  const fields = (r: Omit<LedgerRow, "story">) => `${r.kind} ${r.from} ${r.to}`;
  const want = new Map(seed.map((r) => [keyOf(r), r]));
  const have = new Map(ledger.map((r) => [keyOf(r), r]));
  const problems: LedgerProblem[] = [];
  for (const [k, r] of have) {
    const s = want.get(k);
    if (s === undefined || fields(s) !== fields(r)) problems.push({ row: r, problem: "seed" });
  }
  for (const [k, s] of want) if (!have.has(k)) problems.push({ row: s, problem: "seed" });
  return problems;
}

/** `vendor/sources.lock.json`'s shape, as far as the ledger reads it. */
export interface Lock {
  sources: Record<string, { ref: string }>;
}

/** The sources whose `ref` differs between two lockfiles. */
export function movedSources(a: Lock, b: Lock): string[] {
  const names = new Set([...Object.keys(a.sources), ...Object.keys(b.sources)]);
  return [...names].filter((s) => a.sources[s]?.ref !== b.sources[s]?.ref).sort();
}

/**
 * The revisions the gate diffs. `tested` is the tree CI checked out (the
 * artifact, the pins and the ledger are read from it); `base` is main's tip
 * and `head` the PR's tip; `fork` is their merge base. On a GitHub merge
 * checkout `base` is `HEAD^1` and `head` is `HEAD^2`. Without a second parent
 * (a push to main, or a local branch), `base` and `fork` are the merge base
 * with `baseBranch` and `head` is `HEAD`; on a push to main that is `HEAD`
 * itself, so nothing reads as added. A merge base that will not resolve is
 * an error, never a skipped arm.
 */
export async function resolveRevisions(
  git: (args: string[]) => Promise<string | null>,
  baseBranch: string,
): Promise<{ base: string; head: string; fork: string } | { error: string }> {
  const merge = (await git(["rev-parse", "--verify", "-q", "HEAD^2"])) !== null;
  const [base, head] = merge ? ["HEAD^1", "HEAD^2"] : [baseBranch, "HEAD"];
  const fork = (await git(["merge-base", base, head]))?.trim();
  if (!fork) {
    return {
      error:
        `bump-ledger gate: no merge base between ${base} and ${head}. The checkout is too ` +
        "shallow to judge which ledger rows and pins this PR adds: deepen the fetch or rebase.",
    };
  }
  return merge ? { base, head, fork } : { base: fork, head, fork };
}

/**
 * A PR forked before main moved a source's `ref` must not edit body-pins:
 * its pins were taken at the old ref.
 */
export function forkedBeforeRef(forkLock: Lock, baseLock: Lock, editsPins: boolean): string[] {
  return editsPins ? movedSources(forkLock, baseLock) : [];
}

/**
 * The ledger a ref-moving PR must carry: the seed, with a pair already
 * ledgered on the base keeping that row's `from` and `story`, so a second
 * bump does not erase where the drift began.
 */
export function carrySeed(
  seed: readonly Omit<LedgerRow, "story">[],
  base: readonly LedgerRow[],
): LedgerRow[] {
  const prior = new Map(base.map((r) => [keyOf(r), r]));
  return seed.map((s) => {
    const p = prior.get(keyOf(s));
    return p === undefined
      ? { ...s }
      : { ...s, from: p.from, ...(p.story ? { story: p.story } : {}) };
  });
}

/**
 * The rows a `--pin` or `--prune` cleared, and only those: a pair re-pinned
 * to its current digest, or a pin the run removed. A row that was already
 * unmatched before the run is left for lint-bump-ledger.ts to red.
 */
export function clearedRows(
  rows: readonly LedgerRow[],
  before: readonly BodyPin[],
  after: readonly BodyPin[],
  current: ReadonlyMap<string, string>,
): LedgerRow[] {
  const was = new Map(before.map((p) => [keyOf(p), p.digest]));
  const now = new Map(after.map((p) => [keyOf(p), p.digest]));
  return rows.filter((r) => {
    const k = keyOf(r);
    const prior = was.get(k);
    if (prior === undefined) return false;
    const next = now.get(k);
    return next === undefined || (next !== prior && next === current.get(k));
  });
}

/** Split DRIFT / STALE pins into the ledgered ones and the ones still red. */
export function partitionLedgered<T extends PinKey>(
  entries: readonly T[],
  isLedgered: (k: PinKey) => boolean,
): { ledgered: T[]; red: T[] } {
  return {
    ledgered: entries.filter((e) => isLedgered(e)),
    red: entries.filter((e) => !isLedgered(e)),
  };
}

/**
 * Whether this PR moves `source`'s ref: fork → head, not main's tip → head,
 * so a ref main moved after the fork is not read as a backwards bump. A PR
 * that moves a ref main also moved since the fork must rebase; otherwise
 * `from` is the base's ref, the one the base's pins were taken at (equal to
 * the fork's here), and the main-tip ledger is the only one rows can have
 * been added to since the fork.
 */
export function bumpOf(
  source: string,
  forkLock: Lock,
  baseLock: Lock,
  headLock: Lock,
): { kind: "none" } | { kind: "rebase" } | { kind: "bump"; from: string; to: string } {
  if (!movedSources(forkLock, headLock).includes(source)) return { kind: "none" };
  if (movedSources(forkLock, baseLock).includes(source)) return { kind: "rebase" };
  const from = baseLock.sources[source]?.ref;
  const to = headLock.sources[source]?.ref;
  return from === undefined || to === undefined ? { kind: "none" } : { kind: "bump", from, to };
}

/** A ratchet row's TS-side identity: the call gates key on (package, tsFile, rubyName). */
export interface TsPairKey {
  package: string;
  tsFile: string;
  rubyName: string;
}

/**
 * Which gate rows sit on a ledgered pair (RFC 0191 § 3, rule 3). `pair` reads a
 * row that carries its Ruby file; `ts` and `tsName` map a TS-side row through
 * the body-hashes records. A removed pair has no record, so a TS-side row with
 * no record of its own is ledgered when it sits in a TS file the removed
 * row is held at ({@link ledgerTsFiles}) and names the removed
 * method, by its Ruby name or a `rubyMethodToTs` spelling. A `constant` row (a
 * file constant, class or module) and a `member` row (a bodiless member: an
 * attr reader, a `delegate`, an alias) have no pin and read as removed.
 */
export interface LedgerScope {
  pair(k: PinKey): boolean;
  /** `pair`, plus a `signature` row: only the parameter-name, block-parameter and arity gates read it. */
  signaturePair(k: PinKey): boolean;
  ts(k: TsPairKey): boolean;
  tsName(k: { package: string; tsFile: string; tsName: string }): boolean;
  /** A TS member whose pair is a `removed` row: the extra-surface ratchet subtracts only these. */
  removedTsName(k: { package: string; tsFile: string; tsName: string }): boolean;
  /** A TS file a removed row's own Ruby file maps to: every extra of one with no Ruby file left is the row's. */
  removedTsFile(k: { package: string; tsFile: string }): boolean;
}

/** `rails-api.json`, as far as {@link mixinHosts} and {@link definedMethods} read it. */
export interface MixinManifest {
  packages: Record<
    string,
    Partial<
      Record<
        "classes" | "modules",
        Record<
          string,
          {
            file?: string;
            includes?: string[];
            extends?: string[];
            instanceMethods?: { name: string; file?: string }[];
            classMethods?: { name: string; file?: string }[];
          }
        >
      >
    >
  >;
}

/** `<package> <rubyFile> <rubyName>` for every method `rails-api.json` holds. */
export function definedMethods(ruby: MixinManifest): Set<string> {
  const out = new Set<string>();
  for (const [pkg, p] of Object.entries(ruby.packages)) {
    for (const entity of Object.values({ ...p.modules, ...p.classes })) {
      for (const m of [...(entity.instanceMethods ?? []), ...(entity.classMethods ?? [])]) {
        const file = m.file ?? entity.file;
        if (file !== undefined) out.add(`${pkg} ${file} ${m.name}`);
      }
    }
  }
  return out;
}

/**
 * The pairs whose port the lints leave to the burn-down. A `signature` row
 * holds nothing here: only the parameter-name, block-parameter and arity gates read it.
 */
export function heldPairs(rows: readonly LedgerRow[]): Set<string> {
  return new Set(rows.filter((r) => r.kind !== "signature").map(keyOf));
}

/**
 * The TS files a ledger row is held at, for every reader: the file its Ruby
 * file maps to (`rubyFileToTs`, `RUBY_FILE_TS_OVERRIDES` included) and each
 * file that mixes the row's module in (`hosts`, from `rails-api.json`). A host
 * file that still defines an un-ledgered method of that name keeps its own
 * verdict. `paired` ({@link pairedTsFiles}) adds the cross-file TS files the
 * committed body pins record: a drift or signature row's own pin's, any other
 * row's whole Ruby file's. The privates manifest, built before `compare.ts`
 * runs, reads only the pins; the ratchet adds each unpinned match too.
 */
export function ledgerTsFiles(
  r: LedgerRow,
  hosts: ReadonlyMap<string, ReadonlySet<string>>,
  defined: ReadonlySet<string>,
  ledgered: ReadonlySet<string>,
  paired: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): string[] {
  const live = (rubyFile: string) => {
    const k = `${r.package} ${rubyFile} ${r.rubyName}`;
    return defined.has(k) && !ledgered.has(k);
  };
  const files = [...(hosts.get(`${r.package} ${r.rubyFile}`) ?? [])].filter((f) => !live(f));
  return [
    ...new Set([
      ...[r.rubyFile, ...files].map((f) => rubyFileToTs(f, r.package)),
      ...(paired.get(
        r.kind === "drift" || r.kind === "signature" ? keyOf(r) : `${r.package} ${r.rubyFile}`,
      ) ?? []),
    ]),
  ];
}

/**
 * The cross-file TS files the pins record: under a pin's key, its own; under
 * `<package> <rubyFile>`, every pin of that Ruby file's. A drift row is held
 * at its own pair, as the ratchet's `byTsName` holds it; a removed row, whose
 * pair is gone, at its Ruby file's.
 */
export function pairedTsFiles(pins: readonly BodyPin[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const p of pins) {
    if (!p.tsFiles) continue;
    for (const k of [keyOf(p), `${p.package} ${p.rubyFile}`])
      out.set(k, new Set([...(out.get(k) ?? []), ...p.tsFiles]));
  }
  return out;
}

/** Every TS (file, name) a ledgered pair may be declared at, for the rails-private lints. */
export function ledgeredTsNames(
  rows: readonly LedgerRow[],
  hosts: ReadonlyMap<string, ReadonlySet<string>>,
  defined: ReadonlySet<string>,
  pins: readonly BodyPin[],
): { package: string; tsFile: string; tsName: string }[] {
  const paired = pairedTsFiles(pins);
  const ledgered = heldPairs(rows);
  const held = rows.filter((r) => ledgered.has(keyOf(r)));
  const out = new Map<string, { package: string; tsFile: string; tsName: string }>();
  for (const r of held) {
    for (const tsFile of ledgerTsFiles(r, hosts, defined, ledgered, paired)) {
      for (const tsName of [
        r.rubyName,
        ...(rubyMethodToTs(r.rubyName, undefined, r.package) ?? []),
      ])
        out.set(`${r.package} ${tsFile} ${tsName}`, { package: r.package, tsFile, tsName });
    }
  }
  return [...out.values()];
}

/**
 * `<package> <rubyFile>` → the Ruby files of the classes and modules that mix
 * in a module that file defines. A port declares an included module's members
 * on the includer's file too (`AbstractAdapter`'s merged interface), so a
 * removed member is skipped there as well. `include Quoting` is resolved as
 * Ruby resolves it, from the includer's innermost namespace outward.
 */
export function mixinHosts(ruby: MixinManifest): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const [pkg, p] of Object.entries(ruby.packages)) {
    for (const [fqn, host] of Object.entries({ ...p.modules, ...p.classes })) {
      if (!host.file) continue;
      const scope = fqn.split("::");
      for (const ref of [...(host.includes ?? []), ...(host.extends ?? [])]) {
        const file = scope
          .map((_, i) => p.modules?.[[...scope.slice(0, scope.length - i), ref].join("::")]?.file)
          .concat(p.modules?.[ref]?.file)
          .find((f) => f !== undefined);
        if (file === undefined || file === host.file) continue;
        const k = `${pkg} ${file}`;
        out.set(k, (out.get(k) ?? new Set()).add(host.file));
      }
    }
  }
  return out;
}

export function ledgerScope(
  rows: readonly LedgerRow[],
  hashes: readonly {
    package: string;
    rubyFile: string;
    rubyName: string;
    tsFile: string;
    tsName: string;
  }[],
  hosts: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
  defined: ReadonlySet<string> = new Set(),
  paired: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): LedgerScope {
  const unpinned = (r: LedgerRow) => r.kind === "constant" || r.kind === "member";
  const ledgered = new Set(rows.filter((r) => r.kind !== "signature" && !unpinned(r)).map(keyOf));
  const signatures = new Set(rows.filter((r) => r.kind === "signature").map(keyOf));
  const held = heldPairs(rows);
  const withMatches = new Map([...paired].map(([k, v]) => [k, new Set(v)]));
  for (const h of hashes) {
    if (h.tsFile === rubyFileToTs(h.rubyFile, h.package)) continue;
    const f = `${h.package} ${h.rubyFile}`;
    withMatches.set(f, (withMatches.get(f) ?? new Set()).add(h.tsFile));
  }
  const removed = new Set<string>();
  const removedTsNames = new Set<string>();
  const removedTsFiles = new Set<string>();
  for (const r of rows.filter((x) => x.kind === "removed" || unpinned(x))) {
    removedTsFiles.add(`${r.package} ${rubyFileToTs(r.rubyFile, r.package)}`);
    for (const tsFile of ledgerTsFiles(r, hosts, defined, held, withMatches)) {
      removed.add(`${r.package} ${tsFile} ${r.rubyName}`);
      for (const n of rubyMethodToTs(r.rubyName, undefined, r.package) ?? [])
        removedTsNames.add(`${r.package} ${tsFile} ${n}`);
    }
  }
  const byTs = new Map<string, boolean>();
  const byTsName = new Map<string, boolean>();
  for (const h of hashes) {
    const hit = ledgered.has(keyOf(h));
    const t = `${h.package} ${h.tsFile} ${h.rubyName}`;
    const n = `${h.package} ${h.tsFile} ${h.tsName}`;
    byTs.set(t, (byTs.get(t) ?? false) || hit);
    byTsName.set(n, (byTsName.get(n) ?? false) || hit);
  }
  return {
    pair: (k) => ledgered.has(keyOf(k)),
    signaturePair: (k) => ledgered.has(keyOf(k)) || signatures.has(keyOf(k)),
    ts: (k) =>
      byTs.get(`${k.package} ${k.tsFile} ${k.rubyName}`) ??
      removed.has(`${k.package} ${k.tsFile} ${k.rubyName}`),
    tsName: (k) =>
      byTsName.get(`${k.package} ${k.tsFile} ${k.tsName}`) ??
      removedTsNames.has(`${k.package} ${k.tsFile} ${k.tsName}`),
    removedTsName: (k) =>
      removedTsNames.has(`${k.package} ${k.tsFile} ${k.tsName}`) ||
      removed.has(`${k.package} ${k.tsFile} ${k.tsName}`),
    removedTsFile: (k) => removedTsFiles.has(`${k.package} ${k.tsFile}`),
  };
}

/** The scope over every committed ledger; with none, nothing is ledgered and no artifact is read. */
export async function loadLedgerScope(
  dir = LEDGER_DIR,
  ruby?: MixinManifest,
): Promise<LedgerScope> {
  const rows = [...(await loadLedgers(dir)).values()].flat();
  if (rows.length === 0) return ledgerScope([], []);
  const { loadArtifact, loadManifest } = await import("./body-pins.js");
  return ledgerScope(
    rows,
    (await loadArtifact()).hashes,
    ruby && mixinHosts(ruby),
    ruby && definedMethods(ruby),
    pairedTsFiles(await loadManifest()),
  );
}

/** The artifacts a `signature` row stands for, each gated by its own ratchet. */
export const SIGNATURE_ARTIFACTS = [
  "param-name-mismatches.json",
  "block-param-mismatches.json",
  "arity-mismatches.json",
] as const;

/**
 * A `signature` row is stale once none of the parameter-name, block-parameter
 * and arity artifacts carries a row on its pair: the port's signature
 * agrees with the new Rails one. `lint-param-names.ts` reds these.
 */
export function staleSignatureRows(
  rows: readonly LedgerRow[],
  signatureRows: readonly PinKey[],
): LedgerRow[] {
  const live = new Set(signatureRows.map(keyOf));
  return rows.filter((r) => r.kind === "signature" && !live.has(keyOf(r)));
}

/** Split `rows` into the ones a gate counts and the ones it skips for the ledger. */
export function skipLedgered<T>(
  rows: readonly T[],
  isLedgered: (row: T) => boolean,
): { counted: T[]; skipped: T[] } {
  return {
    counted: rows.filter((r) => !isLedgered(r)),
    skipped: rows.filter((r) => isLedgered(r)),
  };
}

export function renderSkipped(gate: string, skipped: number): string {
  return `${gate}: skipped ${skipped} row(s) on a bump-ledgered pair`;
}

/**
 * The line `lint-bump-ledger.ts` prints per source on every run, which
 * `packages/parity/lib/sync-stats/parse-bump-history.ts` reads into `bump_ledger_stats`:
 * `bump-ledger rows: <source> <package>:<kind>=<n> ...`, or `none`.
 */
export function summaryLine(source: string, rows: readonly LedgerRow[]): string {
  const tally = new Map<string, number>();
  for (const r of rows)
    tally.set(`${r.package}:${r.kind}`, (tally.get(`${r.package}:${r.kind}`) ?? 0) + 1);
  const cells = [...tally].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, n]) => `${k}=${n}`);
  return `bump-ledger rows: ${source} ${cells.length === 0 ? "none" : cells.join(" ")}`;
}

/**
 * A test row (RFC 0191 § 3 "The test half"), keyed as test-compare keys a
 * Rails test: package, Ruby test file, and the test's path in
 * `rails-tests.json`. A `moved` row is keyed by `toPath`, the describe path the
 * test sits under at `to`. It lives in `<source>.tests.json` beside the pair
 * ledger, so the body-pins readers never see it.
 */
export interface TestLedgerRow {
  package: string;
  rubyFile: string;
  path: string;
  kind: "changed" | "moved";
  toPath?: string;
  from: string;
  to: string;
  story?: string;
}

export function testLedgerPath(source: string, dir = LEDGER_DIR): string {
  return path.join(dir, source, "bump-ledger", `${source}.tests.json`);
}

/** Writes a source's test ledger, whose directory a source with no committed ledger lacks. */
export async function saveTestLedger(
  source: string,
  rows: readonly TestLedgerRow[],
  dir = LEDGER_DIR,
): Promise<void> {
  const file = testLedgerPath(source, dir);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, serializeLedger(rows));
}

export function testLedgerKey(pkg: string, rubyFile: string, testPath: string): string {
  return `${pkg} ${rubyFile} ${testPath}`;
}

export function testRowKey(r: TestLedgerRow): string {
  return testLedgerKey(r.package, r.rubyFile, r.toPath ?? r.path);
}

/** Every source's test rows; a source with no file contributes none. */
export async function loadTestLedger(dir = LEDGER_DIR): Promise<TestLedgerRow[]> {
  const out: TestLedgerRow[] = [];
  for (const s of SOURCES) {
    const text = await fs.readFile(testLedgerPath(s.name, dir), "utf-8").catch(() => null);
    if (text !== null) out.push(...(JSON.parse(text) as TestLedgerRow[]));
  }
  return out;
}

export interface TestLedgerProblem {
  row: TestLedgerRow;
  problem: "stale" | "unmatched";
}

/**
 * A test row is `unmatched` when test-compare matched no TS test to it, and
 * `stale` once the matched TS test agrees with the Rails test on every axis
 * the row suspends (count, kinds, values, gate). Only rows of `compared`
 * packages are judged, so a `--package` run does not red the others.
 */
export function testLedgerProblems(
  rows: readonly TestLedgerRow[],
  compared: ReadonlySet<string>,
  matched: ReadonlySet<string>,
  held: ReadonlySet<string>,
): TestLedgerProblem[] {
  const problems: TestLedgerProblem[] = [];
  for (const row of rows) {
    if (!compared.has(row.package)) continue;
    const k = testRowKey(row);
    if (!matched.has(k)) problems.push({ row, problem: "unmatched" });
    else if (!held.has(k)) problems.push({ row, problem: "stale" });
  }
  return problems;
}

/** A package's extra-surface totals, as far as {@link withoutRemoved} reads them. */
export interface LedgeredTotals {
  package: string;
  totalExtras: number;
  totalNovel: number;
  noCounterpartFiles: number;
  totalInternal?: number;
  internalFiles?: { tsFile: string; names: string[] }[];
  extraFiles: {
    tsFile: string;
    rubyFile: string | null;
    extras: { name: string; kind: string }[];
  }[];
}

/**
 * The package totals less every extra whose pair is a `removed` ledger row
 * (RFC 0191 § 3, rule 3): a TS member whose Ruby method the bump removed, and
 * every extra of a TS file whose whole Ruby file it removed (a file with no
 * Ruby file left that a removed row maps to), since that file's inherited and
 * mixed-in names lose their allowance with it. An `internal` name is skipped
 * on any ledgered pair, since a drifted method's visibility is part of what
 * the burn-down re-reads. Nothing else is subtracted, so a package pinned at
 * `novel === 0` stays pinned against every other name.
 */
export function withoutRemoved<T extends LedgeredTotals>(
  packages: readonly T[],
  { removedTsName, removedTsFile, tsName }: Omit<LedgerScope, "pair" | "signaturePair" | "ts">,
): { packages: T[]; skipped: number } {
  let skipped = 0;
  const out = packages.map((p) => {
    let extras = p.totalExtras;
    let novel = p.totalNovel;
    let noCounterpart = p.noCounterpartFiles;
    for (const f of p.extraFiles) {
      const gone = f.rubyFile === null && removedTsFile({ package: p.package, tsFile: f.tsFile });
      const hit = f.extras.filter(
        (e) => gone || removedTsName({ package: p.package, tsFile: f.tsFile, tsName: e.name }),
      );
      skipped += hit.length;
      extras -= hit.length;
      novel -= hit.filter((e) => e.kind === "novel").length;
      if (f.rubyFile === null && hit.length > 0 && hit.length === f.extras.length) noCounterpart--;
    }
    let internal = p.totalInternal;
    for (const f of p.internalFiles ?? []) {
      const hit = f.names.filter((name) =>
        tsName({ package: p.package, tsFile: f.tsFile, tsName: name }),
      ).length;
      skipped += hit;
      if (internal !== undefined) internal -= hit;
    }
    return {
      ...p,
      totalExtras: extras,
      totalNovel: novel,
      noCounterpartFiles: noCounterpart,
      totalInternal: internal,
    };
  });
  return { packages: out, skipped };
}

/**
 * A `constant` or `member` row is stale once no extra-surface or internal name
 * in the TS file its Ruby file maps to (`rubyFileToTs`) still spells the
 * removed name: the port dropped or renamed it.
 * `lint-extra-surface-ratchet.ts` reds these.
 */
export function staleConstantRows(
  rows: readonly LedgerRow[],
  packages: readonly LedgeredTotals[],
): LedgerRow[] {
  const extras = new Set<string>();
  for (const p of packages) {
    for (const f of p.extraFiles)
      for (const e of f.extras) extras.add(`${p.package} ${f.tsFile} ${e.name}`);
    for (const f of p.internalFiles ?? [])
      for (const name of f.names) extras.add(`${p.package} ${f.tsFile} ${name}`);
  }
  const spellings = (r: LedgerRow) =>
    r.kind === "member"
      ? [r.rubyName, ...(rubyMethodToTs(r.rubyName, undefined, r.package) ?? [])]
      : [r.rubyName];
  return rows.filter(
    (r) =>
      (r.kind === "constant" || r.kind === "member") &&
      !spellings(r).some((n) =>
        extras.has(`${r.package} ${rubyFileToTs(r.rubyFile, r.package)} ${n}`),
      ),
  );
}
