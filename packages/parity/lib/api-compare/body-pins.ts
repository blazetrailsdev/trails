#!/usr/bin/env -S pnpm exec tsx
/**
 * Source-hash pinning for parity:api (RFC 0025-fidelity-verification-tooling).
 *
 * parity:api validates method NAMES (plus advisory arity / option-keys /
 * literals / call-set), but nothing records WHICH Rails source a matched TS
 * method was ported against. So when `vendor/rails` is bumped, methods whose
 * Ruby bodies changed upstream rot silently, and a green name-match can't be
 * told apart from a faithful port.
 *
 * Fix: pin the normalized Rails body digest per matched pair.
 *
 * ── Pin lifecycle ───────────────────────────────────────────────────────────
 *   port → verify → pin → (Rails bump) → drift report → re-verify → re-pin
 *
 *   1. PORT a Rails method to TS; parity:api name-matches the pair and writes
 *      its current Ruby body digest to output/body-hashes.json.
 *   2. VERIFY the port is faithful (a convergence story, review, or test).
 *   3. PIN it: `tsx body-pins.ts --pin <ruby-file>` records the current digest
 *      into packages/<pkg>/parity/body-pins.json. `--pin-all` pins every matched pair at once (the
 *      bulk floor — the current vendored tree is the de-facto baseline).
 *   4. On a RAILS BUMP the vendored body changes → its digest changes →
 *      lint-body-pins.ts reports DRIFT for that pin (pinned ≠ current).
 *   5. RE-VERIFY the port against the new upstream body.
 *   6. RE-PIN (`--pin <file>`) to record the new digest and clear the drift.
 *
 * A pin whose method was removed/renamed (no longer a matched pair) is STALE;
 * lint-body-pins.ts fails on it so the manifest stays a live record. Pins are
 * OPT-IN and only grow — there is no only-shrink ratchet here (unlike
 * call-mismatches); the gate instead enforces that every pin resolves and
 * matches.
 *
 * The body digest itself is emitted by extract-ruby-api.rb#body_digest: it
 * hashes the def BODY sexp with scanner-token positions stripped, so it is
 * insensitive to indentation, blank lines, and comments — only a change to the
 * code the body runs moves it.
 *
 * Adopted policy: the `--pin-all` FLOOR, taken against rails `v8.0.2` before the
 * first vendor bump (RFC 0159-versioned-vendor-layout,
 * `pin-the-body-hash-floor-before-the-first-bump`). The policy was ORGANIC until
 * first release, but a bump against an empty manifest reports no drift at all,
 * so the floor was taken while the vendored tree was still the baseline every
 * existing port was written against. Floor pins carry no `reason`; pins a
 * convergence/port story verifies (`--pin <file>` plus a `reason`) keep theirs.
 * Every pin records the upstream `ref` its digest was taken at, and re-pinning
 * is a step of every bump. See CONTRIBUTING.md "Body pins".
 *
 * Usage:
 *   tsx body-pins.ts --pin <ruby-file> --package <pkg>  # pin/re-pin all pairs in one Ruby file
 *                                         (--package required when the file is in several packages)
 *   tsx body-pins.ts --pin <ruby-file> --method <ruby-name> [--method …]  # pin only the named pairs
 *   tsx body-pins.ts --pin-all           # pin/re-pin every matched pair (floor)
 *   tsx body-pins.ts --pin-all --source <name>  # only that vendor source's pairs (a gem floor)
 *   tsx body-pins.ts --prune [--package <pkg>]  # drop pins whose pair no longer matches
 *   tsx body-pins.ts --ts-files          # rewrite every pin's cross-file tsFiles, digests untouched
 *   tsx body-pins.ts                      # list pin/unpinned counts (no writes)
 *
 * (Run `pnpm parity:api` first so output/body-hashes.json is fresh.)
 *
 * Hard rules: no node:* imports, no process.* in the library surface (the CLI
 * entry guard is the sole exception, matching lint-call-mismatches.ts), async
 * fs only, no third-party runtime deps.
 */

import * as fs from "fs/promises";
import { existsSync, readFileSync } from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { parityConfig } from "../root.js";
import { SOURCES } from "../vendored.js";
import { OUTPUT_DIR, PACKAGES, ROOT_DIR, registerLabel } from "./config.js";
import { packageRegisterDir, type ParityConfig } from "../config.js";
import { registerDirOfKey } from "./baseline-json.js";
import { rubyFileToTs } from "../conventions.js";

export const description = "pin each matched pair's Rails and TS body digests (--pin, --pin-all)";

export const ARTIFACT_PATH = path.join(OUTPUT_DIR, "body-hashes.json");
const MANIFEST = "body-pins.json";

/**
 * One shard per package, `body-pins.json` in its `packageRegisterDir`, one pin
 * per line; a shard holds every Ruby namespace its package ports.
 */
export function manifestPaths(config: ParityConfig = parityConfig): string[] {
  const dirs = new Set(config.packages.map((pkg) => packageRegisterDir(pkg)));
  return [...dirs].sort().map((dir) => path.posix.join(dir, MANIFEST));
}

export function manifestFile(
  pkg: string,
  root = ROOT_DIR,
  config: ParityConfig = parityConfig,
): string {
  return path.join(root, registerDirOfKey(pkg, config), MANIFEST);
}

/** Every committed shard. */
export function manifestFiles(root = ROOT_DIR, config: ParityConfig = parityConfig): string[] {
  return manifestPaths(config)
    .map((file) => path.join(root, file))
    .filter((file) => existsSync(file));
}

// One name-matched pair's current normalized Ruby body digest, as written to
// output/body-hashes.json by compare.ts.
export interface BodyHashRecord {
  package: string;
  rubyFile: string;
  rubyName: string;
  tsFile: string;
  tsName: string;
  digest: string;
}

export interface Artifact {
  // Packages this run compared (compare.ts writes it sorted). A partial-scope
  // artifact must not drive the gate/generator — see missingScope.
  packages?: string[];
  hashes: BodyHashRecord[];
}

// One pinned pair. Identity keys off (package, rubyFile, rubyName) — the same
// grain compare.ts uses. `reason` documents the verification that justified the
// pin (a convergence story id, a PR, a review note).
export interface BodyPin {
  package: string;
  rubyFile: string;
  rubyName: string;
  digest: string;
  /**
   * The upstream tag at the pin's last write, e.g. `v8.0.2`. A bump that leaves
   * the body's digest unchanged does not rewrite the pin, so `ref` can trail
   * the currently vendored tag; the digest, not `ref`, is what DRIFT compares.
   */
  ref?: string;
  reason?: string;
  /**
   * The TS files `compare.ts` paired this Ruby method in, other than its Ruby
   * file's convention path (`rubyFileToTs`): a cross-file port. Committed so a
   * reader built before `body-hashes.json` (the privates manifest) holds a
   * ledgered pair where the ratchets do.
   */
  tsFiles?: string[];
}

/**
 * The `vendor/sources.ts` origin ref a package is vendored at — what a digest
 * taken now was taken against.
 */
export function sourceRefOf(packageName: string): string | undefined {
  return SOURCES.find((s) => s.packages.some((p) => p.name === packageName))?.origin.ref;
}

export interface PinKey {
  package: string;
  rubyFile: string;
  rubyName: string;
}

export function keyOf(k: PinKey): string {
  return `${k.package} ${k.rubyFile} ${k.rubyName}`;
}

// Packages that SHOULD have been compared but are absent from the artifact —
// the signature of a partial-scope run (a `--package` filter, an unfetched
// vendor source, or an artifact predating the field). Gating/generating from a
// partial artifact would flag every uncompared package's pins as STALE.
export function missingScope(artifact: Artifact, expected: readonly string[] = PACKAGES): string[] {
  const present = new Set(artifact.packages ?? []);
  return expected.filter((p) => !present.has(p)).sort();
}

export interface DriftEntry extends BodyPin {
  currentDigest: string;
}

export interface DiffResult {
  drift: DriftEntry[]; // pinned pair still matches but its body digest changed
  stale: BodyPin[]; // pinned pair no longer resolves (removed / renamed / unmatched)
}

// A body-hashes artifact can carry several records for one (package, rubyFile,
// rubyName) key when a Ruby method maps to multiple TS candidates. They share
// the same source method, hence the same digest, so collapsing to the first is
// safe (and keeps the pin manifest a clean 1:1 record).
export function currentDigests(records: BodyHashRecord[]): Map<string, string> {
  const byKey = new Map<string, string>();
  for (const r of records) {
    const key = keyOf(r);
    if (!byKey.has(key)) byKey.set(key, r.digest);
  }
  return byKey;
}

export function diffPins(records: BodyHashRecord[], pins: BodyPin[]): DiffResult {
  const current = currentDigests(records);
  const drift: DriftEntry[] = [];
  const stale: BodyPin[] = [];
  for (const pin of pins) {
    const currentDigest = current.get(keyOf(pin));
    if (currentDigest === undefined) {
      stale.push(pin);
    } else if (currentDigest !== pin.digest) {
      drift.push({ ...pin, currentDigest });
    }
  }
  return { drift, stale };
}

export function findDuplicateKeys(pins: BodyPin[]): string[] {
  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const p of pins) {
    const k = keyOf(p);
    if (seen.has(k)) dups.add(k);
    seen.add(k);
  }
  return [...dups];
}

/**
 * Total order on the committed manifest, by UTF-16 code unit over `keyOf`
 * (`package rubyFile rubyName`). Deliberately NOT `localeCompare`: ICU
 * collation is locale- and ICU-version-dependent and treats punctuation as
 * secondary, so keys differing only in `!`/`_`/`?` sort differently depending
 * on who runs `--pin-all`, emitting symmetric +/- manifest churn with no
 * content change. (Same fix as `compareKeys` in call-mismatch-baseline.ts, which
 * cannot be reused directly: body-pins keys on `rubyFile`, not `tsFile`/call.)
 * `keyOf` is unique per pin (findDuplicateKeys enforces it), so no tie-break
 * is needed.
 */
export function comparePinKeys(a: PinKey, b: PinKey): number {
  const ka = keyOf(a);
  const kb = keyOf(b);
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

function sortPins(pins: BodyPin[]): BodyPin[] {
  return [...pins].sort(comparePinKeys);
}

// Pin (or re-pin) matched pairs at their CURRENT digest. `select` limits which
// records to (re)pin: a specific Ruby file, or all of them (`--pin-all`),
// optionally only one vendor source's packages (`--pin-all --source <name>`). Pins
// outside the selection are preserved untouched; a re-pinned entry keeps its
// prior `reason`. Returns the sorted next manifest.
export function pinPairs(
  records: BodyHashRecord[],
  pins: BodyPin[],
  select:
    | { rubyFile: string; package?: string; methods?: ReadonlySet<string> }
    | { all: true; packages?: ReadonlySet<string> },
): BodyPin[] {
  const byKey = new Map<string, BodyPin>(pins.map((p) => [keyOf(p), p]));
  for (const r of records) {
    if ("rubyFile" in select && r.rubyFile !== select.rubyFile) continue;
    if ("rubyFile" in select && select.package !== undefined && r.package !== select.package)
      continue;
    if ("rubyFile" in select && select.methods && !select.methods.has(r.rubyName)) continue;
    if ("all" in select && select.packages && !select.packages.has(r.package)) continue;
    const key = keyOf(r);
    // Records dedupe to one pin per key (a Ruby method can appear under several
    // TS candidates, all sharing its body digest); first sighting wins.
    if (byKey.get(key)?.digest === r.digest) continue;
    const prior = byKey.get(key);
    byKey.set(key, {
      package: r.package,
      rubyFile: r.rubyFile,
      rubyName: r.rubyName,
      digest: r.digest,
      ref: sourceRefOf(r.package),
      reason: prior?.reason,
    });
  }
  return recordTsFiles(records, [...byKey.values()], (p) =>
    "all" in select
      ? !select.packages || select.packages.has(p.package)
      : p.rubyFile === select.rubyFile &&
        (select.package === undefined || p.package === select.package) &&
        (!select.methods || select.methods.has(p.rubyName)),
  );
}

/** The pins whose committed `tsFiles` differ from what `records` pairs them in. */
export function unrecordedPins(records: BodyHashRecord[], pins: BodyPin[]): BodyPin[] {
  const recorded = new Map(recordTsFiles(records, pins).map((p) => [keyOf(p), p]));
  return pins.filter(
    (p) => JSON.stringify(recorded.get(keyOf(p))?.tsFiles) !== JSON.stringify(p.tsFiles),
  );
}

/**
 * Write each pin's `tsFiles` from the pairs `records` holds for it, leaving
 * its digest and `ref` alone; `select` limits which pins are rewritten. A pin
 * whose pair `records` lacks keeps what it had.
 */
export function recordTsFiles(
  records: BodyHashRecord[],
  pins: BodyPin[],
  select: (p: BodyPin) => boolean = () => true,
): BodyPin[] {
  const off = new Map<string, Set<string>>();
  for (const r of records) {
    const key = keyOf(r);
    const files = off.get(key) ?? new Set<string>();
    if (r.tsFile !== rubyFileToTs(r.rubyFile, r.package)) files.add(r.tsFile);
    off.set(key, files);
  }
  return sortPins(
    pins.map((p) => {
      const files = off.get(keyOf(p));
      if (!files || !select(p)) return p;
      const { tsFiles: _prior, ...rest } = p;
      return files.size === 0 ? rest : { ...rest, tsFiles: [...files].sort() };
    }),
  );
}

// Drop pins whose pair no longer resolves (the STALE set the gate fails on).
// Hand-deleting them from a manifest seeded at the `--pin-all` floor means
// editing a ~9k-entry generated file, so removals get a command instead.
/** `pkg` limits pruning to that package's pins; every other pin is kept as is. */
export function prunePins(records: BodyHashRecord[], pins: BodyPin[], pkg?: string): BodyPin[] {
  const current = currentDigests(records);
  return sortPins(
    pins.filter((p) => (pkg !== undefined && p.package !== pkg) || current.has(keyOf(p))),
  );
}

/** The `--method` names that are not a matched pair of `rubyFile`. */
export function unmatchedMethods(
  records: BodyHashRecord[],
  rubyFile: string,
  methods: ReadonlySet<string>,
  pkg?: string,
): string[] {
  const names = new Set(
    records
      .filter((r) => r.rubyFile === rubyFile && (pkg === undefined || r.package === pkg))
      .map((r) => r.rubyName),
  );
  return [...methods].filter((m) => !names.has(m));
}

/**
 * The packages whose matched pairs include `rubyFile`. `rubyFile` is
 * package-relative, so a bare `base.rb` names one file in many packages.
 */
export function packagesOfRubyFile(records: BodyHashRecord[], rubyFile: string): string[] {
  return [...new Set(records.filter((r) => r.rubyFile === rubyFile).map((r) => r.package))].sort();
}

export async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await fs.readFile(file, "utf-8")) as T;
}

/** Synchronous `loadManifest`, for compare.ts's synchronous report. */
export function loadManifestSync(root = ROOT_DIR, config: ParityConfig = parityConfig): BodyPin[] {
  return sortPins(
    manifestFiles(root, config).flatMap((f) => JSON.parse(readFileSync(f, "utf-8")) as BodyPin[]),
  );
}

export async function loadManifest(): Promise<BodyPin[]> {
  return loadManifestSync();
}

/**
 * The manifest as committed at `rev`, read through `git` (which answers
 * `null` for a failed command): every shard `ls-tree` lists.
 */
export async function loadManifestAt(
  git: (args: string[]) => Promise<string | null>,
  rev: string,
  config: ParityConfig = parityConfig,
): Promise<BodyPin[]> {
  const listing = await git(["ls-tree", "-r", "--name-only", rev, "--", ...manifestPaths(config)]);
  const files = (listing ?? "").split("\n").filter((f) => f !== "");
  const shards = await Promise.all(files.map((f) => git(["show", `${rev}:${f}`])));
  return sortPins(shards.flatMap((t) => (t === null ? [] : (JSON.parse(t) as BodyPin[]))));
}

export async function loadArtifact(): Promise<Artifact> {
  const exists = await fs.access(ARTIFACT_PATH).then(
    () => true,
    () => false,
  );
  if (!exists) {
    throw new Error(
      `Missing ${path.relative(ROOT_DIR, ARTIFACT_PATH)} — run \`pnpm parity:api\` ` +
        "first to write the body-hashes artifact.",
    );
  }
  return readJson<Artifact>(ARTIFACT_PATH);
}

/**
 * A shard is a JSON array with one compact pin per line, so two PRs re-pinning
 * neighbouring methods edit different lines and git merges them.
 */
export function serializeShard(pins: BodyPin[]): string {
  return `[\n${sortPins(pins)
    .map((p) => JSON.stringify(p))
    .join(",\n")}\n]\n`;
}

/** Writes only the shards whose content changed, and deletes emptied ones. */
export async function saveManifest(
  pins: BodyPin[],
  root = ROOT_DIR,
  config: ParityConfig = parityConfig,
): Promise<void> {
  const byFile = new Map<string, BodyPin[]>();
  for (const p of pins) {
    const file = manifestFile(p.package, root, config);
    const shard = byFile.get(file) ?? [];
    shard.push(p);
    byFile.set(file, shard);
  }
  for (const file of manifestFiles(root, config)) {
    if (!byFile.has(file)) await fs.rm(file);
  }
  for (const [file, shard] of byFile) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const next = serializeShard(shard);
    if ((await fs.readFile(file, "utf-8").catch(() => null)) !== next)
      await fs.writeFile(file, next);
  }
}

/**
 * Delete the bump-ledger rows (RFC 0191 § 3) a re-pin or prune cleared: the
 * ledger only shrinks, and lint-bump-ledger.ts reds a row left behind.
 */
async function clearLedgerRows(
  before: BodyPin[],
  after: BodyPin[],
  records: BodyHashRecord[],
  onlySource?: string,
): Promise<void> {
  const { clearedRows, loadLedgers, saveLedger } = await import("./bump-ledger.js");
  const current = currentDigests(records);
  for (const [source, rows] of await loadLedgers()) {
    if (onlySource !== undefined && source !== onlySource) continue;
    const cleared = new Set(clearedRows(rows, before, after, current));
    if (cleared.size === 0) continue;
    await saveLedger(
      source,
      rows.filter((r) => !cleared.has(r)),
    );
    console.log(`Cleared ${cleared.size} bump-ledger row(s) for ${source}`);
  }
}

export async function main(args: string[]): Promise<number> {
  if (args.includes("--ts-files")) {
    const other = ["--pin", "--pin-all", "--prune", "--package", "--method", "--source"].filter(
      (f) => args.includes(f),
    );
    if (other.length > 0) {
      console.error(`body-pins: --ts-files takes no other flag (got ${other.join(", ")})`);
      return 1;
    }
  }
  const artifact = await loadArtifact();
  const pins = await loadManifest();

  const absent = missingScope(artifact);
  if (absent.length > 0) {
    console.error(
      `\nbody-pins: artifact compared a PARTIAL scope — missing ${absent.length} ` +
        `package(s): ${absent.join(", ")}.\nRegenerate the full surface first: ` +
        "`API_COMPARE_FORCE=1 pnpm parity:api`.\n",
    );
    return 1;
  }

  const packageIdx = args.indexOf("--package");
  const packageName = packageIdx >= 0 ? args[packageIdx + 1] : undefined;
  if (packageIdx >= 0 && (packageName === undefined || packageName.startsWith("--"))) {
    console.error("body-pins: --package needs a package name");
    return 1;
  }
  if (packageName !== undefined && !artifact.hashes.some((r) => r.package === packageName)) {
    console.error(`body-pins: unknown package ${packageName}`);
    return 1;
  }

  if (args.includes("--ts-files")) {
    const next = recordTsFiles(artifact.hashes, pins);
    await saveManifest(next);
    console.log(`Wrote ${registerLabel(MANIFEST, "*")}: recorded each pin's cross-file tsFiles`);
    return 0;
  }

  if (args.includes("--prune")) {
    if (args.includes("--method")) {
      console.error("body-pins: --method applies only to --pin <ruby-file>");
      return 1;
    }
    const next = prunePins(artifact.hashes, pins, packageName);
    await saveManifest(next);
    await clearLedgerRows(pins, next, artifact.hashes);
    console.log(
      `Wrote ${registerLabel(MANIFEST, "*")}: dropped ${pins.length - next.length} ` +
        `stale pin(s), ${next.length} remaining`,
    );
    return 0;
  }

  const pinAll = args.includes("--pin-all");
  const pinIdx = args.indexOf("--pin");
  const pinFile = pinIdx >= 0 ? args[pinIdx + 1] : undefined;
  const sourceIdx = args.indexOf("--source");
  const sourceName = sourceIdx >= 0 ? args[sourceIdx + 1] : undefined;
  if (sourceIdx >= 0 && (sourceName === undefined || sourceName.startsWith("--"))) {
    console.error("body-pins: --source needs a source name (see vendor/sources.ts)");
    return 1;
  }
  if (sourceName !== undefined && (!pinAll || pinFile !== undefined)) {
    console.error("body-pins: --source applies only to --pin-all, without --pin");
    return 1;
  }
  const source = sourceName === undefined ? undefined : SOURCES.find((s) => s.name === sourceName);
  if (sourceName !== undefined && !source) {
    console.error(`body-pins: unknown source ${sourceName} (see vendor/sources.ts)`);
    return 1;
  }

  const methods = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== "--method") continue;
    const name = args[i + 1];
    if (name === undefined || name.startsWith("--")) {
      console.error("body-pins: --method needs a Ruby method name");
      return 1;
    }
    methods.add(name);
  }
  if (methods.size > 0 && (pinAll || pinFile === undefined)) {
    console.error("body-pins: --method applies only to --pin <ruby-file>");
    return 1;
  }

  if (packageName !== undefined && (pinAll || pinFile === undefined)) {
    console.error("body-pins: --package applies only to --pin <ruby-file> or --prune");
    return 1;
  }
  if (pinFile !== undefined) {
    const matches = packagesOfRubyFile(artifact.hashes, pinFile);
    if (packageName !== undefined ? !matches.includes(packageName) : matches.length === 0) {
      console.error(
        `body-pins: ${pinFile} has no matched pair` +
          (packageName === undefined ? "" : ` in ${packageName}`),
      );
      return 1;
    }
    if (packageName === undefined && matches.length > 1) {
      console.error(
        `body-pins: ${pinFile} matches ${matches.length} packages (${matches.join(", ")}); ` +
          "pass --package <pkg>",
      );
      return 1;
    }
    const unmatched = unmatchedMethods(artifact.hashes, pinFile, methods, packageName);
    if (unmatched.length > 0) {
      console.error(
        `body-pins: ${unmatched.join(", ")} ${unmatched.length === 1 ? "is not a matched pair" : "are not matched pairs"} of ${pinFile}`,
      );
      return 1;
    }
  }

  if (pinAll || pinFile) {
    const next = pinAll
      ? pinPairs(artifact.hashes, pins, {
          all: true,
          packages: source && new Set(source.packages.map((p) => p.name)),
        })
      : pinPairs(artifact.hashes, pins, {
          rubyFile: pinFile!,
          package: packageName,
          methods: methods.size > 0 ? methods : undefined,
        });
    await saveManifest(next);
    await clearLedgerRows(pins, next, artifact.hashes, source?.name);
    console.log(
      `Wrote ${registerLabel(MANIFEST, "*")}: ${next.length} pinned pair(s)` +
        (pinFile
          ? ` (pinned/re-pinned ${pinFile}${methods.size > 0 ? ` ${[...methods].join(", ")}` : ""})`
          : source
            ? ` (pinned all matched pairs of ${source.name})`
            : " (pinned all matched pairs)"),
    );
    return 0;
  }

  const total = currentDigests(artifact.hashes).size;
  console.log(`body-pins: ${pins.length} pinned / ${total} matched pair(s)`);
  return 0;
}

async function runAsScript(): Promise<void> {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
  if (path.resolve(self) !== invoked) return;
  const code = await main(process.argv.slice(2));
  process.exit(code);
}

void runAsScript();
