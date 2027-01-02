#!/usr/bin/env -S pnpm exec tsx
/**
 * Extracts the public API surface from our TypeScript packages.
 * Uses the TypeScript Compiler API.
 * Outputs output/ts-api.json
 *
 * ## Adding a per-method field derived from a declaration
 *
 * A `MethodInfo` is constructed in ~10 places here. Whether a
 * declaration-derived field (`internal`, `noRailsEquivalent`, …) must be
 * copied at a given site is decided by ONE thing: whether
 * `collectTsFileNames` (extra-surface.ts) counts that entry as the file's own
 * surface. That function is the authority — read it, don't reason by analogy.
 *
 * - counted → the site MUST read the declaration's metadata.
 * - not counted → it MUST NOT: the copied value can never match this file's
 *   Rails surface, so it reads as stale on top of the correct match on the
 *   declaring file. Only two populations are uncounted: `__mixin` members
 *   carrying `declaredIn` (skipped via `synthesizedMixin`) and
 *   `extractFileLocalHelpers` output (always `internal: true`).
 *
 * Interface `extends`-resolved members are the trap: they carry no
 * `declaredIn`, so they ARE counted — the `__mixin` analogy gets it backwards.
 *
 * The full inventory is pinned by "MethodInfo emit-site inventory" in
 * extract-ts-api.test.ts; extend that fixture when you add a field.
 */

import { guardedAssignment } from "./guarded-assignment.js";
import * as ts from "typescript-5";
import * as path from "path";
import * as fs from "fs";
import * as fsp from "fs/promises";
import { packageDir, type ParityPackage } from "../config.js";
import { COMPARED_TS_FILES, walkTsFilesSync } from "./ts-file-walk.js";
import { createHash } from "node:crypto";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { cpus } from "node:os";
import { EXTERNAL_DECL_FILE, PKG_DECL_PREFIX } from "@blazetrails/parity/types";
import {
  TRAILS_CONVENTIONS,
  snakeToCamel,
  type Conventions,
} from "@blazetrails/parity/conventions";
import type {
  ApiManifest,
  PackageInfo,
  ClassInfo,
  MethodInfo,
  ParamInfo,
  LiteralValue,
  CallSite,
  InlinedFrom,
  ConstReceiptTag,
} from "@blazetrails/parity/types";
import {
  ROOT_DIR,
  OUTPUT_DIR,
  TS_EXTRACT_PACKAGES,
  siblingUnits,
  PACKAGE_DIR_OVERRIDES,
  packageRootDir,
  packageSrcDir,
  overlappingSubDirs,
  apiComparePackageRoots,
  ATTRIBUTE_MACRO_CLASSES,
} from "./config.js";
import { RUBY_COMPAT_RECORDED_NAMES } from "../ruby-compat.js";
import { callableClassApplyTrap, isExportedAsCallableClass } from "./callable-class.js";
import {
  augmentationTargets,
  declarationHashes,
  hashLoadedSet,
  isDeclarationFile,
  loadingCache,
  loadingHost,
  programAmbience,
  programResolutions,
  loadedSetMatches,
  recordConsulted,
  type DeclarationHashes,
  type LoadedSet,
  type LoadingCache,
} from "./consulted-declarations.js";
import { scopeOf } from "./scope.js";
import {
  sharedCacheDir,
  contentFingerprint,
  readSharedFor,
  publishShared,
  foreignAbsolutePath,
  normalizeReadSet,
  hashReadSet,
  readSetMatches,
  resolutionShape,
  lockfileKeys,
  hashParts,
  type LockfileKeys,
  type ReadSet,
  type ResolutionShape,
} from "@blazetrails/parity/shared-cache";
import { extractorSchemaToken } from "./extractor-schema.js";
import { ensureMeasurableBuild, sourceDigest, sourceDigestPath } from "./build-freshness.js";
import {
  EVAL_CALLBACK_PREFIX,
  FOREIGN_READ_PREFIX,
  NATIVE_FORM_PREFIX,
  TYPED_NATIVE_FORM,
  TYPED_STRING_FORM,
  NEGATED_CALL_PREFIX,
} from "./enumerable-idioms.js";
import {
  ANY_TAG_LINE,
  TAG as MISSING_RAILS_CALL_TAG,
  suppressedCallReasonsIn,
  RECEIPT_SHAPES,
  receiptDefect,
  suppressedCallsIn,
} from "./missing-rails-call-tags.js";
import {
  TAG as MISSING_RAILS_ARGS_TAG,
  suppressedArgCallsIn,
  suppressedArgReasonsIn,
} from "./missing-rails-args-tags.js";
import { TAG as MISSING_RAILS_NAME_TAG, suppressedNamesIn } from "./missing-rails-name-tags.js";
import { TAG as INVENTED_ARM_TAG, inventedArmsIn } from "./invented-arm-tags.js";
import { TAG as MISSING_RAILS_RAISE_TAG, missingRaisesIn } from "./missing-rails-raise-tags.js";
import { TAG as INLINED_FROM_TAG, inlinedFromIn } from "./inlined-from-tags.js";
import { KERNEL_CALLEES } from "./kernel-callees.js";

const OPTION_READER_FUNCTIONS = new Set([
  "fetch",
  "hasKey",
  "hasOwn",
  "hashDelete",
  "deleteKey",
  "deleteWithDefault",
]);
/**
 * ruby-compat's `Kernel#send` (`rb_f_send`,
 * vendor/ruby/v3.3.11/vm_eval.c:1330). The call SET does not credit a
 * string-literal name as a call to that method: a name known where the call is
 * written is spelled as the direct call (docs/porting/dispatch.md, "A dispatch by name is
 * spelled directly"), so a literal-name send leaves the Rails call missing. A
 * computed name is Ruby's own `send(name)`. In ARGUMENT position the same literal names the descriptor (`call:usec` for
 * `rbFSend(value, "usec")`), as `dispatchedCallName` does for `X.call`.
 */
const SEND_CALLEES = new Set(Object.keys(RUBY_COMPAT_RECORDED_NAMES));
const SEND_CALLEES_RUBY_NAME = RUBY_COMPAT_RECORDED_NAMES;
/**
 * ruby-compat's `Module#const_get` family. The module is Ruby's receiver, so it
 * is not an argument: `constGet(Object, name)` pairs with `Object.const_get(name)`.
 */
const CONST_FAMILY_CALLEES = new Set([
  "constGet",
  "constSet",
  "constDefined",
  "constSourceLocation",
]);
const OPTION_READER_METHODS = new Set(["fetch", "get", "has", "delete", "hasOwnProperty"]);
const OPTION_COPY_FUNCTIONS = new Set(["slice", "except", "merge", "rbObjDup", "rbObjClone"]);

/** Memo for `internalJsDocTagApplies`'s file-level receipt lookup. */
const fileLevelReceipts = new WeakMap<ts.SourceFile, boolean>();

// Per-package cache: extracting all packages with the TS Compiler API
// takes ~16s; only a handful of packages typically change between
// runs. Each package's PackageInfo is cached at
// output/ts-api-cache/<package>.json keyed by `packageFingerprint`
// (SHA-1 over sorted (relPath, mtimeMs, size) triples) plus the
// extractor SCHEMA_VERSION token (see extractor-schema.ts), which changes
// whenever a new per-method output field is added so stale entries missing
// the field are evicted automatically. A package's extraction also resolves
// imports into sibling packages, which its own fingerprint can't see; each
// entry therefore records the RESOLVED READ-SET of the extraction that produced
// it (see shared-cache.ts) and is served only while every declaration the
// checker consulted still hashes the same, and every other one it loaded still
// contributes the same ambient declarations (see consulted-declarations.ts).
// Set `API_COMPARE_FORCE=1` to skip the cache entirely. The token is computed
// async (it hashes the extractor
// sources), so it lives on `main()` rather than as a module const.
const CACHE_DIR = path.join(OUTPUT_DIR, "ts-api-cache");
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

/**
 * Per-file map of local import name → original imported name, for relative
 * `import { original as local }` bindings. Set before each source file is
 * walked (see the per-file loop in extractFromProgram) so `extractCalls` can
 * credit `local(...)` and `local.call(...)` back to the ported `original`
 * name. Cleared between files to avoid leaking one file's aliases into another.
 */
let currentImportAliases: ReadonlyMap<string, string> | undefined;

/** The program's checker, for {@link admitsFunction}. Set beside
 *  `currentImportAliases`, since `extractParameters` is reached from call sites
 *  that do not all thread one through. */
let currentChecker: ts.TypeChecker | undefined;

/**
 * Per file, each local name bound from `@blazetrails/ruby-compat` → the export
 * it binds. Read by `isMarkedBlockArg` for `block`, the mark a value-or-block
 * argument position carries (`rb_block_given_p`, `vendor/ruby/v3.3.11/eval.c:866`),
 * so a same-named local parameter cannot pass for it; and by `recordCallSite`
 * for `CallSite.rubyCompat`.
 */
const rubyCompatBindings = new WeakMap<ts.SourceFile, ReadonlyMap<string, string>>();

const activeSupportBindings = new WeakMap<ts.SourceFile, ReadonlyMap<string, string>>();

const IVAR_SETTERS = new Set(["rbObjIvarSet", "rbIvarSet", "Reflect.set"]);

const MIXIN_SPECIFIERS: ReadonlySet<string> = new Set([
  "@blazetrails/activesupport",
  "@blazetrails/ruby-compat",
  "@blazetrails/ruby-compat/include",
]);

interface CacheEntry {
  schemaVersion: string;
  fingerprint: string;
  /**
   * Cross-package inputs the checker consulted during this extraction,
   * repo-relative → content hash. Files covered by `fingerprint` itself (the
   * package's own sources) are excluded, so this is exactly the remainder the
   * own-fingerprint can't see. Absent on a pre-read-set entry, which is then
   * treated as a miss.
   */
  inputs?: ReadSet;
  /** Cross-package declarations the program loaded and the checker never consulted. */
  loaded?: LoadedSet;
  /** {@link programAmbience} of the extraction's program. */
  ambience?: string;
  /** What the imports of the package and of `inputs` resolved to. */
  resolved?: string;
  shape?: ReadSet;
  importers?: string;
  package: PackageInfo;
}

/** What a {@link CacheEntry} records of the files outside the package. */
export type EntryInputs = Required<
  Pick<CacheEntry, "inputs" | "loaded" | "ambience" | "resolved" | "shape" | "importers">
>;

/** The inputs of one extraction of the package in `packages/<dirName>`; `ownRel` is left out. */
export async function entryInputs(
  output: Omit<WorkerOutput, "package">,
  rootDir: string,
  dirName: string,
  ownRel: ReadonlySet<string>,
  shape: ResolutionShape,
  lockfile: LockfileKeys,
  hashes: DeclarationHashes,
): Promise<EntryInputs> {
  const asked = new Set(output.consulted);
  const isLoadedOnly = (file: string) => isDeclarationFile(file) && !asked.has(file);
  const inputs = await hashReadSet(
    await normalizeReadSet(
      output.inputs.filter((file) => !isLoadedOnly(file)),
      rootDir,
      ownRel,
    ),
    rootDir,
    hashes.content,
  );
  const loaded = await hashLoadedSet(
    await normalizeReadSet(output.inputs.filter(isLoadedOnly), rootDir, ownRel),
    new Set(await normalizeReadSet(output.augmented, rootDir)),
    rootDir,
    hashes,
  );
  return {
    inputs,
    loaded,
    ambience: output.ambience,
    resolved: hashParts(
      Object.entries(output.resolutions)
        .filter(([rel]) => ownRel.has(rel) || Object.hasOwn(inputs, rel))
        .flat(),
    ),
    shape: shape.shapeFor(dirName, { ...inputs, ...loaded }),
    importers: lockfile.importersKey([...ownRel, ...Object.keys(inputs), ...Object.keys(loaded)]),
  };
}

/** A package's program as it loads now. */
export type LoadedProgram = Pick<WorkerOutput, "inputs" | "augmented" | "ambience" | "resolutions">;

/**
 * The inputs to serve `entry` under, or null when they no longer give the
 * extraction it holds. `load` is called only when a file the checker never
 * consulted changed what loading it contributes, or a package it reads gained
 * or lost a declaration file; an entry that survives it is recorded anew, so
 * the next run need not load the program again.
 */
export async function currentInputs(
  entry: Partial<EntryInputs>,
  rootDir: string,
  dirName: string,
  ownRel: ReadonlySet<string>,
  shape: ResolutionShape,
  lockfile: LockfileKeys,
  hashes: DeclarationHashes,
  load: () => Promise<LoadedProgram>,
): Promise<EntryInputs | null> {
  const { inputs, loaded, ambience, resolved, importers } = entry;
  if (
    inputs === undefined ||
    loaded === undefined ||
    ambience === undefined ||
    resolved === undefined ||
    entry.shape === undefined ||
    importers !==
      lockfile.importersKey([...ownRel, ...Object.keys(inputs), ...Object.keys(loaded)]) ||
    !(await readSetMatches(inputs, rootDir, hashes.content))
  )
    return null;
  if (shape.shapeMatches(entry.shape) && (await loadedSetMatches(loaded, rootDir, hashes)))
    return { inputs, loaded, ambience, resolved, shape: entry.shape, importers };
  const now = await load();
  if (now.ambience !== ambience) return null;
  const consulted = Object.keys(inputs).map((rel) => path.join(rootDir, rel));
  const current = await entryInputs(
    { ...now, consulted },
    rootDir,
    dirName,
    ownRel,
    shape,
    lockfile,
    hashes,
  );
  return current.resolved === resolved ? current : null;
}

/**
 * Hash of `(relative path, mtimeMs, size)` triples for the package's
 * source files (and tsconfig). Sorting the inputs makes the digest
 * order-independent; folding the path in makes the fingerprint
 * sensitive to renames and moves — earlier `count + maxMtime + sum`
 * approach would silently keep a stale cache when same-sized files
 * were swapped or renamed without bumping any mtime.
 *
 * `baseDir` is the package root (e.g. `packages/arel`) so all inputs
 * — every src `.ts` file and the sibling `tsconfig.json` — appear as
 * forward paths in the digest, and absolute paths don't change the
 * result when the repo is moved or run from a worktree.
 */
export function packageFingerprint(files: string[], baseDir: string): string {
  const entries = files.map((f) => {
    const st = fs.statSync(f);
    const rel = path.relative(baseDir, f).replace(/\\/g, "/");
    return `${rel}\t${st.mtimeMs}\t${st.size}`;
  });
  entries.sort();
  const hash = createHash("sha1");
  for (const e of entries) {
    hash.update(e);
    hash.update("\n");
  }
  return hash.digest("hex");
}

// Worker entry: when this module loads inside a worker thread (after
// the .mjs bootstrap below has registered tsx's ESM loader on this
// thread — see WORKER_BOOTSTRAP), run the requested extraction
// synchronously and ship the result back to the parent.
interface WorkerInput {
  package: string;
  srcDir: string;
}
const LOADING_WORKER = "loading";
interface WorkerOutput {
  package: PackageInfo;
  /** Absolute file names of every source file the program read. */
  inputs: string[];
  /** The subset of `inputs` the checker resolved a module specifier to. */
  consulted: string[];
  augmented: string[];
  ambience: string;
  /** {@link programResolutions} of the program. */
  resolutions: Record<string, string>;
}
const fileHasMissingRailsCallTag = new WeakMap<ts.SourceFile, boolean>();
/** Same role for `@missingRailsArgs`; see the note on the one above. */
const fileHasMissingRailsArgsTag = new WeakMap<ts.SourceFile, boolean>();
/** Same role for `@missingRailsName`. */
const fileHasMissingRailsNameTag = new WeakMap<ts.SourceFile, boolean>();
const fileHasInventedArmTag = new WeakMap<ts.SourceFile, boolean>();
const fileHasMissingRailsRaiseTag = new WeakMap<ts.SourceFile, boolean>();
const fileHasInlinedFromTag = new WeakMap<ts.SourceFile, boolean>();

/**
 * The calls a `static new` builds its object through, which
 * `foldStaticNewIntoConstructor` splices the constructor's body in at.
 * Declared above the `!isMainThread` block for the reason
 * `TAGS_ALLOWED_AFTER_NO_RAILS_EQUIVALENT` gives.
 */
const NEW_CALLS: ReadonlySet<string> = new Set(["constructor", "rbClassNewInstance"]);

/**
 * Tags a deliberate JSDoc block may legitimately carry *after*
 * `@noRailsEquivalent`: the structural ones that document the signature and
 * conventionally trail the description. Every other tag name after the reason
 * is prose that TypeScript mis-parsed — see `proseTagAfter`.
 *
 * Declared with the imports, above the `!isMainThread` block, for the same
 * reason as `fileHasMissingRailsCallTag`: a worker runs the whole extraction
 * during module evaluation, so a `const` declared next to its reader further
 * down the file is still in its temporal dead zone when that reader runs.
 */
const TAGS_ALLOWED_AFTER_NO_RAILS_EQUIVALENT = new Set([
  "param",
  "returns",
  "return",
  "throws",
  "example",
  "see",
  "template",
  "typeParam",
  "yields",
  "defaultValue",
  "remarks",
  "deprecated",
  "perf",
]);

const NAMES_ITS_MRI_SOURCE = /\/packages\/ruby-compat\//;

if (!isMainThread && parentPort) {
  const port = parentPort;
  if (workerData === LOADING_WORKER) {
    const loading = loadingCache();
    port.on("message", ({ package: pkgName, srcDir }: WorkerInput) => {
      const { program } = packageProgram(pkgName, srcDir, { loading });
      port.postMessage(loadedProgram(program, ROOT_DIR));
    });
  } else {
    const { package: pkgName, srcDir } = workerData as WorkerInput;
    const out: WorkerOutput = extractPackage(pkgName, srcDir);
    port.postMessage(out);
  }
}

// tsx's ESM loader doesn't propagate from a parent that registered it
// via `--import tsx` to a spawned worker. The .mjs bootstrap below
// registers tsx inside the worker first, then imports this module —
// when it loads, the `!isMainThread` guard at the top dispatches into
// extractPackage and posts the result back.
const WORKER_BOOTSTRAP = path.join(SCRIPT_DIR, "extract-ts-api-worker.mjs");

/**
 * The operator-facing refusal text for a manifest that names a path outside the
 * invoking worktree.
 *
 * Such a manifest describes a tree that is not the one being measured — the
 * replay RFC 0126 was filed for, where an extraction served from the
 * cross-worktree shared cache reported another branch's ratchet numbers with no
 * error at all. Separate from the throw so the contract is testable, the way
 * `staleBuildMessage` is for the build-freshness abort.
 */
export function foreignManifestMessage(
  outputPath: string,
  foreign: string,
  rootDir: string,
): string {
  return (
    `extract-ts-api: refusing to write ${outputPath} — the extracted manifest names ` +
    `${foreign}, which is outside this worktree (${rootDir}).\n` +
    "Its measurements describe another checkout, so any gate verdict off it is " +
    "meaningless. Re-run with API_COMPARE_FORCE=1 to discard cached extractions."
  );
}

/**
 * The name to record on `host.extends` for an `include()`/`extend()` module
 * argument.
 *
 * Following the import alias to the original symbol is deliberate — `import
 * { Math as MathMixin }` must still record `Math`. But a NAMESPACE import
 * (`import * as Querying from "./querying.js"`) aliases to the MODULE symbol,
 * whose `name` is TypeScript's quoted absolute path for the module
 * (`"/mnt/.../packages/activerecord/lib/querying"`). That is not a name, it is
 * a machine-local path: it never resolves in `tsByShort`, and — because the
 * extracted manifest is published to the cross-worktree shared cache — it
 * leaks one worktree's absolute paths into every sibling worktree's run
 * (RFC 0126). The local binding is the name to use.
 */
export function extendsModuleName(sym: ts.Symbol | undefined, modArg: ts.Identifier): string {
  const name = sym?.name;
  if (name === undefined || name.startsWith('"') || name.startsWith("'")) return modArg.text;
  return name;
}

/**
 * Record where an `include()`/`extend()` edge's module was declared, so a
 * consumer resolving the bare short name is not left guessing between
 * same-named modules in sibling adapter directories.
 */
function recordExtendsFile(
  hostInfo: ClassInfo,
  modName: string,
  sym: ts.Symbol | undefined,
  srcDir: string,
): void {
  const declFile = declaringFile(sym, srcDir);
  if (!declFile) return;
  hostInfo.extendsFiles = { ...(hostInfo.extendsFiles ?? {}), [modName]: declFile };
}

/**
 * File a symbol was declared in, in the spelling `resolveEntityByDeclaringFile`
 * matches on. Three shapes, POSIX-normalized:
 *
 * - a bare src-relative path, comparable against a manifest `ClassInfo.file`,
 *   when the declaration is inside `srcDir`;
 * - `pkg:<package>:<src-relative path>` when it is another workspace package's
 *   `src` or its built `dist/*.d.ts` — a cross-package edge (`AR::Base extends
 *   AM::Model`), whose real counterpart is that package's entity;
 * - `external:` when it resolves outside the workspace entirely — a TypeScript
 *   lib global (`class X extends Error`) or a node_modules type. No package
 *   entity is that name, so the walk must follow nothing.
 *
 * Returning undefined only for a symbol with no declaration at all is what
 * lets the resolver tell "unresolved, fall back to proximity" apart from
 * "resolved, and the answer is outside this package" (RFC 0126) — the latter
 * used to arrive as a warned ambiguity that dropped the edge silently.
 */
export function declaringFile(sym: ts.Symbol | undefined, srcDir: string): string | undefined {
  const decl = sym?.valueDeclaration ?? sym?.declarations?.[0];
  if (!decl) return undefined;
  const abs = decl.getSourceFile().fileName.replace(/\\/g, "/");
  const declFile = path.relative(srcDir, abs).replace(/\\/g, "/");
  if (!declFile.startsWith("..")) {
    const nested = nestedPackageDeclFile(abs, srcDir);
    return nested ?? declFile;
  }
  // `srcDir` is `<root>/packages/<pkg>/src`, so its grandparent is the
  // workspace's packages directory — where a sibling package's own src (or the
  // `dist/*.d.ts` a cross-package import actually resolves through) lives.
  const packagesDir = path.posix.dirname(path.posix.dirname(srcDir.replace(/\\/g, "/")));
  const rel = path.posix.relative(packagesDir, abs);
  const m = /^([^./][^/]*)\/(?:src|lib|dist)\/(.+)$/.exec(rel);
  if (!m) return EXTERNAL_DECL_FILE;
  return `${PKG_DECL_PREFIX}${m[1]}:${m[2].replace(/\.d\.ts$/, ".ts")}`;
}

/**
 * A file under a package that `parity:api` extracts from inside this one's
 * `srcDir` (thor's `src/thor` within trailties) is that package's file, so it
 * resolves through the package prefix and not as one of this package's own.
 */
function nestedPackageDeclFile(abs: string, srcDir: string): string | undefined {
  const own = path.resolve(srcDir).replace(/\\/g, "/");
  for (const pkg of TS_EXTRACT_PACKAGES) {
    const dir = packageSrcDir(pkg).replace(/\\/g, "/");
    if (dir.startsWith(own + "/") && abs.startsWith(dir + "/")) {
      return `${PKG_DECL_PREFIX}${pkg}:${path.posix.relative(dir, abs)}`;
    }
  }
  return undefined;
}

function resolveDeclarationSymbol(checker: ts.TypeChecker, node: ts.Node): ts.Symbol | undefined {
  const sym = checker.getSymbolAtLocation(node);
  return sym && sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
}

function extractInWorker(pkgName: string, srcDir: string): Promise<WorkerOutput> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_BOOTSTRAP, {
      workerData: { package: pkgName, srcDir } satisfies WorkerInput,
    });
    worker.once("message", (msg: WorkerOutput) => resolve(msg));
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code !== 0)
        reject(new Error(`extract-ts-api worker for ${pkgName} exited with code ${code}`));
    });
  });
}

/** Loads package programs on a few workers, each keeping what it parsed for the next package. */
export function programLoader(
  start: () => Worker = () => new Worker(WORKER_BOOTSTRAP, { workerData: LOADING_WORKER }),
  size: number = Math.min(cpus().length, 8),
): { load(input: WorkerInput): Promise<LoadedProgram>; close(): Promise<void> } {
  interface Lane {
    worker?: Worker;
    waiting: number;
    last: Promise<unknown>;
  }
  const lanes = Array.from({ length: size }, (): Lane => ({ waiting: 0, last: Promise.resolve() }));
  const loadOn = (lane: Lane, input: WorkerInput) =>
    new Promise<LoadedProgram>((resolve, reject) => {
      const worker = (lane.worker ??= start());
      const settle = () => {
        worker.off("message", onMessage);
        worker.off("error", onError);
        worker.off("exit", onExit);
      };
      const onMessage = (program: LoadedProgram) => {
        settle();
        resolve(program);
      };
      const onError = (error: unknown) => {
        settle();
        lane.worker = undefined;
        reject(error);
      };
      const onExit = (code: number) =>
        onError(new Error(`extract-ts-api worker loading ${input.package} exited with ${code}`));
      worker.on("message", onMessage);
      worker.on("error", onError);
      worker.on("exit", onExit);
      worker.postMessage(input);
    });
  return {
    load(input) {
      const lane = lanes.reduce((a, b) => (b.waiting < a.waiting ? b : a));
      lane.waiting++;
      const loaded = lane.last.then(() => loadOn(lane, input));
      lane.last = loaded.then(
        () => lane.waiting--,
        () => lane.waiting--,
      );
      return loaded;
    },
    async close() {
      await Promise.all(lanes.map((lane) => lane.worker?.terminate()));
    },
  };
}

function parseEntry(body: string): CacheEntry | null {
  try {
    return JSON.parse(body) as CacheEntry | null;
  } catch {
    return null;
  }
}

/**
 * Run an array of async tasks with bounded concurrency.
 *
 * `worker_threads` is real CPU parallelism (each worker runs the
 * synchronous TS Compiler API on a separate JS isolate). We cap at
 * `min(packages, cpus())` so a small machine doesn't oversubscribe
 * and a large machine doesn't waste workers on packages that don't
 * exist. Order of resolution doesn't matter — results are keyed by
 * package name when merged into the manifest.
 */
async function runWithConcurrency<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  async function lane() {
    while (true) {
      const i = next++;
      if (i >= tasks.length) return;
      results[i] = await tasks[i]();
    }
  }
  const lanes = Array.from({ length: Math.min(limit, tasks.length) }, () => lane());
  await Promise.all(lanes);
  return results;
}

/**
 * `packages` narrows the walk to a per-package run (CI's thor-only comparison):
 * each package is extracted from its own program, so a narrowed manifest holds
 * the same entry for a package that the whole-surface one does.
 */
/** A loaded `parity.config.ts`: the directory it sits in and its package table. */
export interface ConfigRoot {
  root: string;
  packages: readonly ParityPackage[];
  conventions: Conventions;
}

/**
 * Extracts `packages` into `ts-api.json`. Given a `config` other than this
 * checkout's, each package is compiled from the config's `tsRoot` into
 * `outputDir`, with no cache: the caches are keyed by this checkout's tree.
 */
export async function main(
  packages: readonly string[] = TS_EXTRACT_PACKAGES,
  config?: ConfigRoot,
  outputDir: string = OUTPUT_DIR,
  depPackages: readonly string[] = [],
) {
  const manifest: ApiManifest = {
    source: "typescript",
    generatedAt: new Date().toISOString(),
    packages: {},
  };

  if (config !== undefined) {
    for (const pkg of packages) {
      const row = config.packages.find((candidate) => candidate.name === pkg);
      if (row === undefined)
        throw new Error(`parity.config.ts in ${config.root} has no package ${pkg}`);
      manifest.packages[pkg] = extractPackage(
        pkg,
        path.join(config.root, row.tsRoot),
        undefined,
        config,
      ).package;
    }
    await fsp.mkdir(outputDir, { recursive: true });
    await fsp.writeFile(path.join(outputDir, "ts-api.json"), JSON.stringify(manifest, null, 2));
    return;
  }

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  await ensureMeasurableBuild(process.env);
  const digest = await sourceDigest(apiComparePackageRoots());
  const force = process.env.API_COMPARE_FORCE === "1";
  // Output-schema token folded into every cache key (local + shared). Stale
  // entries from a prior output shape carry a different token and are re-extracted.
  const SCHEMA_VERSION = await extractorSchemaToken(SCRIPT_DIR);
  // `Set` so the per-package summary loop's membership check is O(1).
  const cacheHits = new Set<string>();
  // Cross-worktree content-keyed cache layer (null if not a git checkout, or
  // disabled via FORCE). `tag` discriminates atomic-write tmp files per worktree.
  const sharedDir = force ? null : await sharedCacheDir(ROOT_DIR, process.env.PARITY_CACHE_DIR);
  const sharedTag = path.basename(ROOT_DIR);
  const sharedHits = new Set<string>();

  // Content hashes of read-set files, memoised per absolute path: sibling
  // packages resolve many of the same declarations, and validating every
  // package's read-set must not read the same file 13 times.
  const inputHashes = declarationHashes();
  const shape = await resolutionShape(path.join(ROOT_DIR, "packages"));
  // Neither of those can see `node_modules`, which is most of what the compiler
  // reads; the lockfile stands in for all of it. A change to its `packages:` or
  // `snapshots:`, or to what pnpm hoists, invalidates every package; one to an
  // `importers` entry only the packages whose program reaches it. See lockfileKeys.
  const lockfile = await lockfileKeys(ROOT_DIR);

  // Pass 1: serve every cache hit and record the metadata needed to extract the
  // misses below. `ownRel` is the package's own fingerprint inputs (already
  // covered by `fingerprint`), excluded from the recorded read-set.
  interface PendingExtract {
    pkg: string;
    srcDir: string;
    dirName: string;
    fingerprint: string;
    cachePath: string;
    ownRel: Set<string>;
    sharedKey: string | null;
  }
  const pending: PendingExtract[] = [];
  const started = performance.now();
  let programs = 0;

  const loader = programLoader();
  const serve = async (pkg: string): Promise<void> => {
    const pkgDir = packageSrcDir(pkg);
    const files = walkTsFilesSync(pkgDir, COMPARED_TS_FILES, overlappingSubDirs(pkg));
    const dirName = PACKAGE_DIR_OVERRIDES[pkg] ?? pkg;
    const pkgRoot = packageRootDir(pkg);
    const tsConfigPath = path.join(pkgRoot, "tsconfig.json");
    const fingerprintInputs = [...files];
    if (fs.existsSync(tsConfigPath)) fingerprintInputs.push(tsConfigPath);
    // Anchor relative paths at the package root so tsconfig.json
    // doesn't show up as `../tsconfig.json` (which it would if we
    // anchored at the src dir).
    const fingerprint = lockfile.entryKey(packageFingerprint(fingerprintInputs, pkgRoot));
    const ownRel = new Set(
      fingerprintInputs.map((file) => path.relative(ROOT_DIR, file).replace(/\\/g, "/")),
    );
    const cachePath = path.join(CACHE_DIR, `${pkg}.json`);
    const currentFor = (cached: CacheEntry) =>
      currentInputs(cached, ROOT_DIR, dirName, ownRel, shape, lockfile, inputHashes, () => {
        programs++;
        return loader.load({ package: pkg, srcDir: pkgDir });
      });

    if (!force && fs.existsSync(cachePath)) {
      const cached = parseEntry(fs.readFileSync(cachePath, "utf-8"));
      if (cached?.schemaVersion === SCHEMA_VERSION && cached.fingerprint === fingerprint) {
        const current = await currentFor(cached);
        if (current !== null) {
          if (current.loaded !== cached.loaded)
            fs.writeFileSync(cachePath, JSON.stringify({ ...cached, ...current }));
          manifest.packages[pkg] = cached.package;
          cacheHits.add(pkg);
          return;
        }
      }
    }

    // Local miss. Before queueing an extraction, consult the cross-worktree
    // shared cache keyed by a content fingerprint (mtime-independent, so it
    // matches across checkouts). A shared hit is written back to the local
    // mtime-keyed cache so the next same-worktree run takes the fast path.
    let sharedKey: string | null = null;
    if (sharedDir) {
      const ownContent = await contentFingerprint(fingerprintInputs, pkgRoot);
      const contentKey = `${SCHEMA_VERSION}-${lockfile.entryKey(ownContent)}`;
      const body = await readSharedFor(sharedDir, `ts-${pkg}`, contentKey, ROOT_DIR);
      const cached = body === null ? null : parseEntry(body);
      const current = cached === null ? null : await currentFor(cached);
      if (cached !== null && current !== null) {
        if (current.loaded !== cached.loaded) {
          const refreshed = JSON.stringify({ ...cached, ...current });
          await publishShared(sharedDir, `ts-${pkg}`, contentKey, refreshed, sharedTag);
        }
        manifest.packages[pkg] = cached.package;
        fs.writeFileSync(
          cachePath,
          JSON.stringify({
            schemaVersion: SCHEMA_VERSION,
            fingerprint,
            ...current,
            package: cached.package,
          } satisfies CacheEntry),
        );
        cacheHits.add(pkg);
        sharedHits.add(pkg);
        return;
      }
      sharedKey = contentKey;
    }

    pending.push({ pkg, srcDir: pkgDir, dirName, fingerprint, cachePath, ownRel, sharedKey });
  };
  try {
    await Promise.all(packages.map(serve));
  } finally {
    await loader.close();
  }
  const checked = performance.now();
  pending.sort((a, b) => packages.indexOf(a.pkg) - packages.indexOf(b.pkg));

  // Pass 2: extract cache misses in parallel via worker threads.
  if (pending.length > 0) {
    const concurrency = Math.max(1, Math.min(pending.length, cpus().length));
    const tasks = pending.map((p) => async () => {
      const output = await extractInWorker(p.pkg, p.srcDir);
      const data = output.package;
      const recorded = await entryInputs(
        output,
        ROOT_DIR,
        p.dirName,
        p.ownRel,
        shape,
        lockfile,
        inputHashes,
      );
      const entry: CacheEntry = {
        schemaVersion: SCHEMA_VERSION,
        fingerprint: p.fingerprint,
        ...recorded,
        package: data,
      };
      fs.writeFileSync(p.cachePath, JSON.stringify(entry));
      // Publish to the shared cache under the content key so sibling worktrees
      // reuse this extraction (the shared entry's fingerprint is the content key).
      // The key covers only the package's own files, so a worktree whose
      // dependencies differ can overwrite this entry — harmless, because the
      // recorded read-set is what decides whether a reader may serve it.
      if (sharedDir && p.sharedKey) {
        const shared: CacheEntry = {
          schemaVersion: SCHEMA_VERSION,
          fingerprint: p.sharedKey,
          ...recorded,
          package: data,
        };
        await publishShared(
          sharedDir,
          `ts-${p.pkg}`,
          p.sharedKey,
          JSON.stringify(shared),
          sharedTag,
        );
      }
      return [p.pkg, data] as const;
    });
    const results = await runWithConcurrency(tasks, concurrency);
    for (const [pkg, data] of results) {
      manifest.packages[pkg] = data;
    }
  }

  const seconds = (from: number, to: number) => `${((to - from) / 1000).toFixed(1)}s`;
  console.log(
    `  ${seconds(started, checked)} checking the cache and loading ${programs} program(s), ` +
      `${seconds(checked, performance.now())} extracting ${pending.length} package(s).`,
  );

  // Print summary in TS_EXTRACT_PACKAGES order (not extraction order).
  for (const pkg of packages) {
    const data = manifest.packages[pkg];
    const classCount = Object.keys(data.classes).length;
    const moduleCount = Object.keys(data.modules).length;
    let methodCount = 0;
    for (const cls of Object.values(data.classes)) {
      methodCount += cls.instanceMethods.length + cls.classMethods.length;
    }
    const tag = sharedHits.has(pkg) ? " (shared)" : cacheHits.has(pkg) ? " (cached)" : "";
    console.log(
      `  ${pkg}: ${classCount} classes, ${moduleCount} modules, ${methodCount} methods${tag}`,
    );
  }
  if (cacheHits.size > 0) {
    const sharedNote =
      sharedHits.size > 0 ? ` (${sharedHits.size} from the shared cross-worktree cache)` : "";
    console.log(
      `\n  ${cacheHits.size}/${packages.length} packages served from cache${sharedNote} (set API_COMPARE_FORCE=1 to rebuild).`,
    );
  }

  orderManifestPackages(manifest, packages);
  splitDepPackages(manifest, depPackages);
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const outputPath = path.join(OUTPUT_DIR, "ts-api.json");
  const serialized = JSON.stringify(manifest, null, 2);
  const foreign = foreignAbsolutePath(serialized, ROOT_DIR);
  if (foreign !== null) throw new Error(foreignManifestMessage(outputPath, foreign, ROOT_DIR));
  fs.writeFileSync(sourceDigestPath(outputPath), `${digest}\n`);
  fs.writeFileSync(outputPath, serialized);
  console.log(`Written to ${outputPath}`);
}

/**
 * Cache hits land in `manifest.packages` before cache misses, so its key order
 * depends on cache state. Consumers that take the first match while walking
 * the packages (`inlinedHookTags`) need one order: `packages`' own.
 */
export function orderManifestPackages(manifest: ApiManifest, packages: readonly string[]): void {
  const ordered: ApiManifest["packages"] = {};
  for (const pkg of packages) {
    const data = manifest.packages[pkg];
    if (data !== undefined) ordered[pkg] = data;
  }
  manifest.packages = ordered;
}

/**
 * A scoped extraction compiles its dependencies too, but only the scope is
 * compared: the dependencies move under `depPackages`, where `compare.ts`
 * reads their signatures and entities.
 */
export function splitDepPackages(manifest: ApiManifest, depPackages: readonly string[]): void {
  if (depPackages.length === 0) return;
  const deps: ApiManifest["packages"] = {};
  for (const dep of depPackages) {
    const data = manifest.packages[dep];
    if (data === undefined) continue;
    deps[dep] = data;
    delete manifest.packages[dep];
  }
  manifest.depPackages = deps;
}

interface PendingReExport {
  fromFile: string; // relative path of the file that re-exports
  localName: string; // name exposed by `fromFile`
  sourceName: string; // original name in the source module
  moduleSpecifier: string; // e.g. "./migration-errors.js"
}

/**
 * `overrides` maps an absolute path to the text to compile in its place, or to
 * `null` for a file that does not exist: the naming-shape gate compiles the
 * merge-base side this way (`lint-naming-shape.ts`).
 */
export function extractPackage(
  pkgName: string,
  srcDir: string,
  overrides?: ReadonlyMap<string, string | null>,
  config?: ConfigRoot,
): WorkerOutput {
  const { program, subPackageDirs } = packageProgram(pkgName, srcDir, { overrides, config });
  const consulted = recordConsulted(program);
  const conventions = config?.conventions ?? TRAILS_CONVENTIONS;
  const extracted = extractFromProgram(program, srcDir, subPackageDirs, conventions);
  return {
    package: extracted,
    consulted: [...consulted()],
    ...loadedProgram(program, config?.root ?? ROOT_DIR),
  };
}

export function loadedProgram(program: ts.Program, rootDir: string): LoadedProgram {
  return {
    inputs: program.getSourceFiles().map((sourceFile) => sourceFile.fileName),
    augmented: augmentationTargets(program).map((sourceFile) => sourceFile.fileName),
    ambience: programAmbience(program, rootDir),
    resolutions: programResolutions(program, rootDir),
  };
}

/** A package's program. Given `loading`, it is only to be loaded, never checked. */
export function packageProgram(
  pkgName: string,
  srcDir: string,
  {
    overrides,
    config,
    loading,
  }: {
    overrides?: ReadonlyMap<string, string | null>;
    config?: ConfigRoot;
    loading?: LoadingCache;
  },
): { program: ts.Program; subPackageDirs: readonly string[] } {
  const subPackageDirs =
    config === undefined
      ? overlappingSubDirs(pkgName)
      : config.packages
          .filter((other) => other.name !== pkgName)
          .map((other) => path.join(config.root, other.tsRoot))
          .filter((dir) => dir.startsWith(srcDir + path.sep));
  let files = walkTsFilesSync(srcDir, COMPARED_TS_FILES, subPackageDirs);
  if (overrides !== undefined) {
    const added = [...overrides].filter(([f, t]) => t !== null && f.startsWith(srcDir + path.sep));
    files = [
      ...new Set([...files.filter((f) => overrides.get(f) !== null), ...added.map(([f]) => f)]),
    ];
  }

  // Create a TypeScript program
  const row = config?.packages.find((candidate) => candidate.name === pkgName);
  if (config !== undefined && row === undefined)
    throw new Error(`parity.config.ts in ${config.root} has no package ${pkgName}`);
  const tsConfigPath =
    config === undefined || row === undefined
      ? path.join(packageRootDir(pkgName), "tsconfig.json")
      : path.join(config.root, packageDir(row), "tsconfig.json");
  let compilerOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    esModuleInterop: true,
    declaration: true,
    skipLibCheck: true,
  };

  if (fs.existsSync(tsConfigPath)) {
    const configFile = ts.readConfigFile(tsConfigPath, ts.sys.readFile);
    if (configFile.config) {
      const parsed = ts.parseJsonConfigFileContent(
        configFile.config,
        ts.sys,
        path.dirname(tsConfigPath),
      );
      compilerOptions = { ...compilerOptions, ...parsed.options };
    }
  }

  let host = loading === undefined ? undefined : loadingHost(compilerOptions, loading);
  if (overrides !== undefined) {
    const base = ts.createCompilerHost(compilerOptions);
    host = {
      ...base,
      fileExists: (f) => (overrides.has(f) ? overrides.get(f) !== null : base.fileExists(f)),
      readFile: (f) => (overrides.has(f) ? (overrides.get(f) ?? undefined) : base.readFile(f)),
      getSourceFile: (f, lang, ...rest) => {
        if (!overrides.has(f)) return base.getSourceFile(f, lang, ...rest);
        const text = overrides.get(f);
        return text == null ? undefined : ts.createSourceFile(f, text, lang);
      },
    };
  }
  return { program: ts.createProgram(files, compilerOptions, host), subPackageDirs };
}

/**
 * Walk `program`'s source files and produce a PackageInfo. Split out
 * from `extractPackage` so tests can drive it with synthetic in-memory
 * programs without needing a real package directory + tsconfig.
 */
export function extractFromProgram(
  program: ts.Program,
  srcDir: string,
  excludeDirs: readonly string[] = [],
  conventions: Conventions = TRAILS_CONVENTIONS,
): PackageInfo {
  // The program pulls in every file its entry points import, so a sub-package's
  // files reach it through the container's own imports even though the entry
  // list already skipped them — filter here too or the de-overlap is a no-op.
  const excludePrefixes = excludeDirs.map((dir) => dir.replace(/\\/g, "/") + "/");
  const info: PackageInfo &
    Required<
      Pick<
        PackageInfo,
        | "fileFunctions"
        | "fileConstants"
        | "fileInternalConstants"
        | "fileConstantNoRailsEquivalent"
        | "fileConstReceipts"
        | "fileNoRailsEquivalent"
      >
    > = {
    classes: {},
    modules: {},
    fileFunctions: {},
    fileConstants: {},
    fileInternalConstants: {},
    fileConstantNoRailsEquivalent: {},
    fileConstReceipts: {},
    fileNoRailsEquivalent: {},
  };
  const pendingReExports: PendingReExport[] = [];
  const checker = program.getTypeChecker();
  currentChecker = checker;

  for (const sourceFile of program.getSourceFiles()) {
    const filePath = sourceFile.fileName;
    // Only process our source files (not node_modules or test files)
    if (!filePath.startsWith(srcDir)) continue;
    if (excludePrefixes.some((prefix) => filePath.startsWith(prefix))) continue;
    if (filePath.endsWith(".test.ts")) continue;
    if (filePath.endsWith(".d.ts")) continue;

    // POSIX-normalize relPath so manifest keys are platform-stable.
    // Windows path.relative() yields backslashes; api-compare keys —
    // and resolveRelModule below — assume forward slashes.
    const relPath = path.relative(srcDir, filePath).replace(/\\/g, "/");
    let fileHasClassOrModule = false;
    const fileFunctions: MethodInfo[] = [];
    const publicSeats = collectPublicSeats(sourceFile);
    // Local-name → source-module map for this file, used to resolve the
    // two-step re-export pattern (`import { X } ...; export { X };`).
    const localImports = new Map<string, { sourceName: string; moduleSpecifier: string }>();
    // Renamed-import aliases for this file, consumed by extractCalls below.
    currentImportAliases = collectImportAliases(sourceFile);
    const sectionVisibility = collectModuleSectionVisibility(sourceFile);
    let attributeReceivers: Set<string | undefined> | undefined;
    let mixedInPaths: Set<string> | undefined;

    ts.forEachChild(sourceFile, (node) => {
      if (ts.isClassDeclaration(node) && node.name) {
        if (!isExported(node) && !isExportedAsCallableClass(node, sourceFile)) return;
        const classInfo = extractClass(node, checker, relPath, srcDir, undefined, conventions);
        if (classInfo) {
          const classKey = `${relPath}:${classInfo.name}`;
          info.classes[classKey] = classInfo;
          fileHasClassOrModule = true;
          for (const nested of staticClassExpressions(node, classInfo.name)) {
            const nestedInfo = extractClass(
              nested.cls,
              checker,
              relPath,
              srcDir,
              nested.name,
              conventions,
            );
            if (nestedInfo && nested.conditional) nestedInfo.conditionalSeat = true;
            if (nestedInfo) info.classes[`${relPath}:${nested.seat}`] = nestedInfo;
          }
          for (const nested of staticModuleInstances(node, classInfo.name)) {
            const literal = unwrapAssertions(nested.init);
            if (
              !ts.isObjectLiteralExpression(literal) ||
              !/^[A-Z]/.test(nested.name) ||
              !/[a-z]/.test(nested.name)
            )
              continue;
            const instanceMethods = harvestObjectLiteralMethods(
              literal,
              checker,
              relPath,
              undefined,
              conventions,
            );
            if (instanceMethods.length === 0) continue;
            info.modules[`${relPath}:${nested.seat}`] = {
              name: nested.name,
              file: relPath,
              includes: [],
              extends: [],
              instanceMethods,
              classMethods: [],
            };
          }
        }
      } else if (ts.isForOfStatement(node) && defineMethodLoop(node)) {
        const { names, statement } = defineMethodLoop(node)!;
        for (const name of names) {
          fileFunctions.push(
            harvestDefineMethodSeat(statement, checker, relPath, name, conventions),
          );
        }
      } else if (ts.isExpressionStatement(node)) {
        if (defineMethodSeat(node.expression)) {
          fileFunctions.push(
            harvestDefineMethodSeat(node, checker, relPath, undefined, conventions),
          );
          return;
        }
        const aliased = defineMethodAlias(node.expression);
        if (aliased) {
          const original = fileFunctions.find((fn) => fn.name === aliased.original);
          if (original) {
            fileFunctions.push({
              ...original,
              name: aliased.name,
              line: sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1,
            });
          }
          return;
        }
        const classMethodsBlock = concernClassMethodsBlock(node.expression);
        if (classMethodsBlock) {
          const methods = harvestModuleBlockMethods(
            classMethodsBlock.block,
            checker,
            relPath,
            conventions,
          );
          if (methods.length === 0) return;
          const seat = `${classMethodsBlock.host}.ClassMethods`;
          const prior = info.modules[`${relPath}:${seat}`];
          if (prior) prior.instanceMethods.push(...methods);
          else
            info.modules[`${relPath}:${seat}`] = {
              name: "ClassMethods",
              file: relPath,
              includes: [],
              extends: [],
              instanceMethods: methods,
              classMethods: [],
            };
          fileHasClassOrModule = true;
          return;
        }
        const seated = seatedClassExpression(node);
        if (!seated) return;
        const classInfo = extractClass(
          seated.cls,
          checker,
          relPath,
          srcDir,
          undefined,
          conventions,
        );
        if (classInfo) {
          const reason = noRailsEquivalentReason(seatDocNode(node));
          if (reason !== undefined) classInfo.noRailsEquivalent = reason;
          info.classes[`${relPath}:${seated.seat}`] = classInfo;
          fileHasClassOrModule = true;
        }
      } else if (ts.isInterfaceDeclaration(node) && node.name) {
        if (!isExported(node)) return;
        const name = node.name.text;
        const modKey = `${relPath}:${name}`;
        const extracted = extractInterface(node, checker, relPath, srcDir);
        const existing = info.modules[modKey];
        if (existing) {
          // Merge declaration-merged interfaces (same name, same file)
          const existingNames = new Set(existing.instanceMethods.map((m) => m.name));
          for (const m of extracted.instanceMethods) {
            if (!existingNames.has(m.name)) existing.instanceMethods.push(m);
          }
          for (const e of extracted.extends) {
            if (!existing.extends.includes(e)) existing.extends.push(e);
          }
          if (extracted.extendsFiles) {
            existing.extendsFiles = { ...extracted.extendsFiles, ...(existing.extendsFiles ?? {}) };
          }
          // A declaration-merged interface only needs the tag on ONE of its
          // declarations; without this the reason is lost whenever the tagged
          // half is not the first one walked.
          existing.noRailsEquivalent ??= extracted.noRailsEquivalent;
          existing.isInterface = true;
          existing.interfaceMembers = [
            ...new Set([
              ...(existing.interfaceMembers ?? []),
              ...(extracted.interfaceMembers ?? []),
            ]),
          ];
        } else {
          info.modules[modKey] = extracted;
        }
        fileHasClassOrModule = true;
      } else if (ts.isModuleDeclaration(node) && node.name) {
        if (!isExported(node)) return;
        const name = node.name.text;
        const modKey = `${relPath}:${name}`;
        const nestedNamespaces: ClassInfo[] = [];
        const extracted = extractNamespace(node, checker, relPath, nestedNamespaces, conventions);
        for (const ns of nestedNamespaces) {
          const nsKey = `${relPath}:${ns.name}`;
          const prior = info.modules[nsKey];
          if (prior) {
            const priorNames = new Set(prior.instanceMethods.map((m) => m.name));
            for (const m of ns.instanceMethods) {
              if (!priorNames.has(m.name)) prior.instanceMethods.push(m);
            }
            prior.declaredAsNamespace = true;
          } else {
            info.modules[nsKey] = ns;
          }
        }
        if (node.body && ts.isModuleBlock(node.body)) {
          for (const stmt of node.body.statements) {
            if (!ts.isClassDeclaration(stmt) || !stmt.name || !isExported(stmt)) continue;
            const nested = extractClass(stmt, checker, relPath, srcDir, undefined, conventions);
            if (nested) {
              info.classes[`${relPath}:${nested.name}`] = nested;
            }
          }
        }
        const existing = info.modules[modKey];
        if (existing) {
          const existingNames = new Set(existing.instanceMethods.map((m) => m.name));
          for (const m of extracted.instanceMethods) {
            if (!existingNames.has(m.name)) existing.instanceMethods.push(m);
          }
          existing.noRailsEquivalent ??= extracted.noRailsEquivalent;
          // Merging into an `interface` half leaves `isInterface` true; record
          // the namespace half so consumers can still see it (see ClassInfo).
          existing.declaredAsNamespace = true;
        } else {
          info.modules[modKey] = extracted;
        }
        fileHasClassOrModule = true;
      } else if (ts.isExportDeclaration(node)) {
        // Handle `export * as Foo from "./bar.js"` — namespace re-exports
        // Only record if not already defined by an interface/namespace declaration
        if (node.exportClause && ts.isNamespaceExport(node.exportClause)) {
          const name = node.exportClause.name.text;
          const modKey = `${relPath}:${name}`;
          const existing = info.modules[modKey];
          if (existing) {
            // An interface/namespace declaration already owns the entry; keep
            // its members, but still record this namespace binding of the name
            // (same reason as the `export namespace` merge branch above).
            existing.declaredAsNamespace = true;
            return;
          }
          info.modules[modKey] = {
            name,
            file: relPath,
            includes: [],
            extends: [],
            instanceMethods: [],
            classMethods: [],
            declaredAsNamespace: true,
            noRailsEquivalent: noRailsEquivalentReason(node),
          };
          fileHasClassOrModule = true;
        } else if (
          node.exportClause &&
          ts.isNamedExports(node.exportClause) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        ) {
          // Handle `export { X, Y } from "./z.js"` — single-step named
          // re-exports. Record each re-exported name as "pending" keyed
          // under this file's relPath; resolved in a post-pass once
          // every file has been walked (the source file may come later
          // in the list).
          for (const spec of node.exportClause.elements) {
            const localName = spec.name.text;
            const sourceName = spec.propertyName?.text ?? localName;
            pendingReExports.push({
              fromFile: relPath,
              localName,
              sourceName,
              moduleSpecifier: node.moduleSpecifier.text,
            });
          }
        } else if (
          node.exportClause &&
          ts.isNamedExports(node.exportClause) &&
          !node.moduleSpecifier
        ) {
          // Handle the two-step pattern:
          //   import { X } from "./y.js";
          //   export { X };
          // Look up each exported name in localImports (built during
          // the same forEachChild pass) to recover the source module.
          for (const spec of node.exportClause.elements) {
            const localName = spec.name.text;
            const sourceName = spec.propertyName?.text ?? localName;
            const imported = localImports.get(sourceName);
            if (!imported) continue;
            pendingReExports.push({
              fromFile: relPath,
              localName,
              sourceName: imported.sourceName,
              moduleSpecifier: imported.moduleSpecifier,
            });
          }
        }
      } else if (ts.isImportDeclaration(node)) {
        // Track local imports so the two-step re-export branch above
        // can resolve `export { X };` back to its source module.
        if (
          node.importClause?.namedBindings &&
          ts.isNamedImports(node.importClause.namedBindings) &&
          ts.isStringLiteral(node.moduleSpecifier)
        ) {
          const spec = node.moduleSpecifier.text;
          if (spec.startsWith("./") || spec.startsWith("../")) {
            for (const el of node.importClause.namedBindings.elements) {
              const localName = el.name.text;
              const sourceName = el.propertyName?.text ?? localName;
              localImports.set(localName, { sourceName, moduleSpecifier: spec });
            }
          }
        }
      } else if (ts.isFunctionDeclaration(node) && node.name && isExported(node)) {
        const line = node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
        const fnOptionKeys = extractOptionKeys(node.parameters, checker);
        const fnOptionReads = extractOptionReads(node.parameters, node.body);
        const fnCalls = extractCalls(node.body, conventions);
        const fnCallSeq = extractCallSeq(node.body, conventions);
        const fnCallArgs = extractCallArgs(node.body);
        const fnSkeleton = extractSkeleton(node.body);
        const fnShapeTokens = extractShapeTokens(node.body);
        const sectioned = sectionVisibility.get(node.name.text);
        const internal = internalJsDocTagApplies(node) || sectioned !== undefined;
        const noRailsEquivalent = noRailsEquivalentReason(node);
        const fnMissingRailsCalls = missingRailsCallTags(node);
        const fnMissingRailsArgs = missingRailsArgsTags(node);
        const fnMissingRailsNames = missingRailsNameTags(node);
        const fnInventedArms = inventedArmTags(node);
        const fnMissingRailsRaises = missingRailsRaiseTags(node);
        const fnMissingRailsCallReasons = missingRailsCallTagReasons(node);
        const fnMissingRailsArgsReasons = missingRailsArgsTagReasons(node);
        fileFunctions.push({
          name: node.name.text,
          visibility: sectioned ?? "public",
          params: extractParameters(node.parameters),
          isStatic: false,
          line,
          file: relPath,
          ...(internal ? { internal: true } : {}),
          ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
          ...perfTagOf(node),
          ...(signatureReturnsVoid(node, checker) ? { returnsVoid: true } : {}),
          ...(fnOptionKeys !== undefined ? { optionKeys: fnOptionKeys } : {}),
          ...(fnOptionKeys != null && fnOptionReads !== undefined
            ? { optionReads: fnOptionReads }
            : {}),
          ...(fnCalls !== undefined ? { calls: fnCalls } : {}),
          ...(fnCallSeq !== undefined ? { callSeq: fnCallSeq } : {}),
          ...(fnCallArgs !== undefined ? { callArgs: fnCallArgs } : {}),
          ...(fnSkeleton !== undefined ? { skeleton: fnSkeleton } : {}),
          ...(fnShapeTokens !== undefined ? { shapeTokens: fnShapeTokens } : {}),
          ...(fnMissingRailsCalls !== undefined ? { missingRailsCalls: fnMissingRailsCalls } : {}),
          ...(fnMissingRailsArgs !== undefined ? { missingRailsArgs: fnMissingRailsArgs } : {}),
          ...(fnMissingRailsNames !== undefined ? { missingRailsNames: fnMissingRailsNames } : {}),
          ...(fnInventedArms !== undefined ? { inventedArms: fnInventedArms } : {}),
          ...(fnMissingRailsRaises !== undefined
            ? { missingRailsRaises: fnMissingRailsRaises }
            : {}),
          ...(fnMissingRailsCallReasons !== undefined
            ? { missingRailsCallReasons: fnMissingRailsCallReasons }
            : {}),
          ...(fnMissingRailsArgsReasons !== undefined
            ? { missingRailsArgsReasons: fnMissingRailsArgsReasons }
            : {}),
        });
      } else if (ts.isVariableStatement(node) && isExported(node) && constClassExpression(node)) {
        const { seat, cls } = constClassExpression(node)!;
        const classInfo = extractClass(cls, checker, relPath, srcDir, undefined, conventions);
        if (classInfo) {
          info.classes[`${relPath}:${seat}`] = classInfo;
          fileHasClassOrModule = true;
          for (const nested of staticClassExpressions(cls, seat)) {
            const nestedInfo = extractClass(
              nested.cls,
              checker,
              relPath,
              srcDir,
              nested.name,
              conventions,
            );
            if (nestedInfo && nested.conditional) nestedInfo.conditionalSeat = true;
            if (nestedInfo) info.classes[`${relPath}:${nested.seat}`] = nestedInfo;
          }
        }
      } else if (ts.isVariableStatement(node) && isExported(node)) {
        // Capture `export const X = { method() {...}, foo, bar: ... }`
        // as a module. This is the shape every `include(Host, Mod)`
        // mixin uses (see ruby-compat/lib/include.ts).
        for (const decl of node.declarationList.declarations) {
          if (!decl.name || !ts.isIdentifier(decl.name)) continue;
          if (isConstantCaseName(decl.name.text)) continue;
          const initializer = decl.initializer ?? guardedAssignment(sourceFile, decl.name.text);
          if (!initializer) continue;
          attributeReceivers ??= new Set(
            collectClassAttributeCalls(sourceFile).map((call) => call.receiver),
          );
          const extendLiteral = extendModuleLiteral(initializer) !== undefined;
          const moduleLiteral =
            extendModuleLiteral(initializer) ?? sameFileLiteralAlias(initializer, checker);
          const literal =
            moduleLiteral ??
            (attributeReceivers.has(decl.name.text) || moduleLiteralCast(initializer)
              ? unwrapAssertions(initializer)
              : initializer);
          const objectLiteral = ts.isObjectLiteralExpression(literal);
          const methods = ts.isObjectLiteralExpression(literal)
            ? harvestObjectLiteralMethods(
                literal,
                checker,
                relPath,
                moduleLiteral !== undefined,
                conventions,
              )
            : isDefineModuleCall(unwrapAssertions(initializer))
              ? (unwrapAssertions(initializer) as ts.CallExpression).arguments
                  .map(unwrapAssertions)
                  .filter(ts.isObjectLiteralExpression)
                  .map((o) =>
                    ts.factory.updateObjectLiteralExpression(
                      o,
                      o.properties.filter(
                        (p) =>
                          ts.isAccessor(p) ||
                          ts.isMethodDeclaration(p) ||
                          (ts.isPropertyAssignment(p) &&
                            (ts.isFunctionExpression(unwrapAssertions(p.initializer)) ||
                              ts.isArrowFunction(unwrapAssertions(p.initializer)))),
                      ),
                    ),
                  )
                  .flatMap((o) =>
                    harvestObjectLiteralMethods(o, checker, relPath, undefined, conventions),
                  )
              : [];
          // A Ruby module nested in a plain-object module
          // (`LibXML::Conversions::Document`, `ForkTracker::CoreExt`) is a
          // capitalised member holding its own object literal that the file
          // mixes in with `include` / `prepend`. An `extend`ed one is a
          // `ClassMethods` half, which the class-path walk reaches through its
          // owner instead.
          if (objectLiteral) {
            mixedInPaths ??= collectMixedInPaths(sourceFile);
            for (const prop of literal.properties) {
              if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
              if (!/^[A-Z]/.test(prop.name.text) || isConstantCaseName(prop.name.text)) continue;
              const nested = unwrapAssertions(prop.initializer);
              if (!ts.isObjectLiteralExpression(nested)) continue;
              const nestedMethods = harvestObjectLiteralMethods(
                nested,
                checker,
                relPath,
                undefined,
                conventions,
              );
              const nestedKey = `${relPath}:${decl.name.text}.${prop.name.text}`;
              if (!mixedInPaths.has(`${decl.name.text}.${prop.name.text}`)) continue;
              if (nestedMethods.length === 0 || info.modules[nestedKey]) continue;
              info.modules[nestedKey] = {
                name: prop.name.text,
                file: relPath,
                includes: [],
                extends: [],
                instanceMethods: nestedMethods,
                classMethods: [],
                objectLiteral: true,
              };
              fileHasClassOrModule = true;
            }
          }
          if (methods.length === 0 && !isDefineModuleCall(unwrapAssertions(initializer))) continue;
          const modKey = `${relPath}:${decl.name.text}`;
          if (info.classes[modKey]) continue;
          const prior = info.modules[modKey];
          if (prior && !isAllBodyless(prior)) continue;
          const modReason = noRailsEquivalentReason(decl) ?? noRailsEquivalentReason(node);
          if (prior) {
            const bodied = new Set(methods.map((m) => m.name));
            prior.instanceMethods = [
              ...(objectLiteral
                ? methods.map((m) => ({ ...m, objectLiteralMember: true }))
                : methods),
              ...prior.instanceMethods.filter((m) => !bodied.has(m.name)),
            ];
            prior.noRailsEquivalent ??= modReason;
            continue;
          }
          info.modules[modKey] = {
            name: decl.name.text,
            file: relPath,
            includes: [],
            extends: [],
            instanceMethods: extendLiteral ? [] : methods,
            classMethods: extendLiteral ? methods.map((m) => ({ ...m, isStatic: true })) : [],
            ...(objectLiteral ? { objectLiteral: true } : {}),
            ...(modReason !== undefined ? { noRailsEquivalent: modReason } : {}),
          };
          fileHasClassOrModule = true;
        }
      } else if (
        (ts.isFunctionDeclaration(node) || ts.isVariableStatement(node)) &&
        !isExported(node)
      ) {
        // Non-exported file-local helpers map to Rails private methods
        // per the project mixin convention (docs/porting/modules.md). Record them as
        // internal so `--privates` mode can match them.
        for (const helper of extractFileLocalHelpers(node, relPath)) {
          if (publicSeats.has(helper.name)) helper.publicSeat = true;
          fileFunctions.push(helper);
        }
      }
    });

    for (const struct of structConstants(sourceFile, relPath)) {
      const key = `${relPath}:${struct.name}`;
      if (info.classes[key]) continue;
      info.classes[key] = struct;
      fileHasClassOrModule = true;
    }

    // Extract members from mixin functions that return a class (constructor type).
    // e.g., `export function Attributes<T>(Base: T) { class M { constructor(); get attributes() {} } return M; }`
    // The inner class is invisible to the top-level walker, but TypeScript's return
    // type inference gives us access to its members.
    ts.forEachChild(sourceFile, (node) => {
      if (!ts.isFunctionDeclaration(node) || !node.name || !isExported(node)) return;
      const sig = checker.getSignatureFromDeclaration(node);
      if (!sig) return;
      const returnType = checker.getReturnTypeOfSignature(sig);
      const constructSigs = returnType.getConstructSignatures();
      if (constructSigs.length === 0) return;

      const instanceType = constructSigs[0].getReturnType();
      const returnedClass = instanceType.getSymbol()?.declarations?.[0];
      if (
        returnedClass !== undefined &&
        returnedClass.getSourceFile() !== sourceFile &&
        !returnsOwnClass(node, checker)
      ) {
        return;
      }
      const mixinKey = `${relPath}:${node.name.text}__mixin`;
      const mixinMethods: MethodInfo[] = [];

      for (const prop of instanceType.getProperties()) {
        if (prop.flags & ts.SymbolFlags.Prototype) continue;
        const decl = prop.valueDeclaration ?? prop.declarations?.[0];
        if (!decl) continue;
        // `#private` fields surface in the symbol table with their
        // mangled name, not a literal leading `#`, so derive the flag
        // from the declaration's name node (same approach as `getVisibility`
        // below and the top-level class walker at line 707/727).
        const declNameNode = (decl as ts.NamedDeclaration).name;
        const isPrivateField = !!declNameNode && ts.isPrivateIdentifier(declNameNode);
        const hasPrivateMod = hasModifier(decl, ts.SyntaxKind.PrivateKeyword);
        const hasProtectedMod = hasModifier(decl, ts.SyntaxKind.ProtectedKeyword);
        const visibility: "public" | "private" | "protected" =
          isPrivateField || hasPrivateMod ? "private" : hasProtectedMod ? "protected" : "public";
        const internal = visibility !== "public" || internalJsDocTagApplies(decl);
        const line = decl.getSourceFile().getLineAndCharacterOfPosition(decl.getStart()).line + 1;
        const declFile = path.relative(srcDir, decl.getSourceFile().fileName).replace(/\\/g, "/");
        // Only a member DECLARED in this file carries its tag into the mixin
        // entry: `collectTsFileNames` skips foreign synthesized members, so a
        // tag copied off an inherited base-class method would never match here
        // and would read as stale on top of its correct match on the base file.
        const noRailsEquivalent = declFile === relPath ? noRailsEquivalentReason(decl) : undefined;
        mixinMethods.push({
          name: prop.name,
          visibility,
          ...declarationArity(decl, checker),
          isStatic: false,
          line,
          file: relPath,
          ...(declFile !== relPath ? { declaredIn: declFile } : {}),
          ...(internal ? { internal: true } : {}),
          ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
        });
      }

      // Add constructor. The inner class is invisible to the top-level walker,
      // so its `constructor` reaches this entry only through the construct
      // signature's declaration. Split the same way as the property loop
      // above: visibility comes off whichever declaration the signature
      // resolves to — its line points into that file too — a foreign one is
      // marked `declaredIn` so `collectTsFileNames` skips it as another file's
      // surface, and only the JSDoc reason is gated
      // on the declaration living in THIS file. An implicit constructor
      // resolves to no declaration at all, so its home comes off the returned
      // class instead — the constructor a foreign class never spells is still
      // that file's surface, not this one's.
      if (constructSigs.length > 0) {
        const sigDecl = constructSigs[0].getDeclaration();
        const ctorDecl =
          sigDecl !== undefined && ts.isConstructorDeclaration(sigDecl) ? sigDecl : undefined;
        const classDecl = instanceType.getSymbol()?.declarations?.[0];
        const homeDecl = ctorDecl ?? classDecl;
        const ctorDeclFile =
          homeDecl !== undefined
            ? path.relative(srcDir, homeDecl.getSourceFile().fileName).replace(/\\/g, "/")
            : undefined;
        const ownCtor = ctorDeclFile === relPath ? ctorDecl : undefined;
        const ctorVisibility = ctorDecl !== undefined ? memberVisibility(ctorDecl) : "public";
        const ctorReason = ownCtor !== undefined ? noRailsEquivalentReason(ownCtor) : undefined;
        // No home at all — neither a `constructor` declaration nor a class the
        // return type resolves to (a factory typed `new (...) => any`). There
        // is no source constructor anywhere for this to stand for, and no
        // declaration a `@noRailsEquivalent` receipt could sit on, so scoring
        // it against THIS file invents surface the file does not spell.
        if (homeDecl !== undefined) {
          const ctorNode = homeDecl;
          mixinMethods.push({
            name: "constructor",
            visibility: ctorVisibility,
            ...declarationArity(ctorDecl, checker),
            isStatic: false,
            line:
              ctorNode.getSourceFile().getLineAndCharacterOfPosition(ctorNode.getStart()).line + 1,
            file: relPath,
            ...(ctorDeclFile !== undefined && ctorDeclFile !== relPath
              ? { declaredIn: ctorDeclFile }
              : {}),
            ...(ctorVisibility !== "public" ||
            (ctorDecl !== undefined && internalJsDocTagApplies(ctorDecl))
              ? { internal: true }
              : {}),
            ...(ctorReason !== undefined ? { noRailsEquivalent: ctorReason } : {}),
          });
        }
      }

      for (const own of factoryClassMembers(node, checker, relPath, srcDir, conventions)) {
        const at = mixinMethods.findIndex(
          (m) => m.name === own.name && !!m.isStatic === !!own.isStatic,
        );
        if (at === -1) mixinMethods.push(own);
        else mixinMethods[at] = { ...mixinMethods[at], ...own, declaredIn: undefined };
      }

      if (mixinMethods.length > 0) {
        info.modules[mixinKey] = {
          name: `${node.name.text}__mixin`,
          file: relPath,
          includes: [],
          extends: [],
          instanceMethods: mixinMethods,
          classMethods: [],
          synthesizedMixin: true,
        };
        fileHasClassOrModule = true;
      }
    });

    const visitHookClasses = (node: ts.Node): void => {
      ts.forEachChild(node, visitHookClasses);
      if (!ts.isBlock(node) || ts.isSourceFile(node.parent)) return;
      for (const stmt of node.statements) {
        if (!ts.isClassDeclaration(stmt) || !stmt.name) continue;
        const name = stmt.name.text;
        const seated = node.statements.some(
          (other) =>
            ts.isExpressionStatement(other) &&
            ts.isBinaryExpression(other.expression) &&
            other.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            ts.isPropertyAccessExpression(other.expression.left) &&
            other.expression.left.name.text === name &&
            ts.isIdentifier(other.expression.right) &&
            other.expression.right.text === name,
        );
        if (!seated || info.classes[`${relPath}:${name}`]) continue;
        let hooked = false;
        for (let cur: ts.Node | undefined = node.parent; cur && !hooked; cur = cur.parent) {
          if (
            ts.isCallExpression(cur) &&
            ts.isIdentifier(cur.expression) &&
            cur.expression.text === "onLoad"
          ) {
            hooked = true;
          }
        }
        if (!hooked) continue;
        const classInfo = extractClass(stmt, checker, relPath, srcDir, undefined, conventions);
        if (classInfo) {
          info.classes[`${relPath}:${name}`] = classInfo;
          fileHasClassOrModule = true;
        }
      }
    };
    visitHookClasses(sourceFile);

    // `ConnectionPool.afterFork = function () {}` in a file that reopens a
    // class declared in another file under the `if` Ruby guards the reopen
    // with (connection_pool/fork.rb's `if Process.respond_to?(:fork)` arms of
    // `def self.after_fork`).
    const visitReopened = (statements: readonly ts.Statement[], guarded: boolean): void => {
      for (const stmt of statements) {
        if (ts.isIfStatement(stmt)) {
          for (const arm of [stmt.thenStatement, stmt.elseStatement]) {
            if (arm) visitReopened(ts.isBlock(arm) ? arm.statements : [arm], true);
          }
          continue;
        }
        if (!guarded) continue;
        if (!ts.isExpressionStatement(stmt) || !ts.isBinaryExpression(stmt.expression)) continue;
        const { left, right, operatorToken } = stmt.expression;
        if (operatorToken.kind !== ts.SyntaxKind.EqualsToken) continue;
        if (!ts.isPropertyAccessExpression(left) || !ts.isIdentifier(left.expression)) continue;
        if (!ts.isFunctionExpression(right) && !ts.isArrowFunction(right)) continue;
        const sym0 = checker.getSymbolAtLocation(left.expression);
        const sym =
          sym0 && sym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym0) : sym0;
        const decl = sym?.valueDeclaration;
        if (!decl || !ts.isClassDeclaration(decl) || decl.getSourceFile() === sourceFile) continue;
        if (path.relative(srcDir, decl.getSourceFile().fileName).startsWith("..")) continue;
        const name = left.expression.text;
        const cls = (info.classes[`${relPath}:${name}`] ??= {
          name,
          file: relPath,
          includes: [],
          extends: [],
          instanceMethods: [],
          classMethods: [],
        } as ClassInfo);
        if (cls.classMethods.some((m) => m.name === left.name.text)) continue;
        cls.classMethods.push({
          name: left.name.text,
          visibility: "public",
          params: extractParameters(right.parameters),
          line: sourceFile.getLineAndCharacterOfPosition(stmt.getStart()).line + 1,
          file: relPath,
          isStatic: true,
        });
        fileHasClassOrModule = true;
      }
    };
    visitReopened(sourceFile.statements, false);

    const staticBlockStatements = sourceFile.statements
      .filter(ts.isClassDeclaration)
      .flatMap((klass) => klass.members.filter(ts.isClassStaticBlockDeclaration))
      .flatMap((staticBlock) => [...staticBlock.body.statements]);
    // `ClassMethods.tasks = ClassMethods.commands;` — Ruby's
    // `alias_method :tasks, :commands` on a plain-object module whose literal
    // types the alias with a placeholder slot.
    for (const statement of [...sourceFile.statements, ...staticBlockStatements]) {
      const expr = ts.isExpressionStatement(statement) ? statement.expression : undefined;
      if (!expr || !ts.isBinaryExpression(expr)) continue;
      if (expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) continue;
      const { left, right } = expr;
      if (!ts.isPropertyAccessExpression(left) || !ts.isPropertyAccessExpression(right)) continue;
      const receiver = identifierChain(left.expression);
      if (receiver === undefined || receiver !== identifierChain(right.expression)) continue;
      const mod = info.modules[`${relPath}:${receiver}`];
      if (!mod) continue;
      for (const list of [mod.instanceMethods, mod.classMethods]) {
        const original = list.find((m) => m.name === right.name.text && !m.bodyless);
        const at = list.findIndex((m) => m.name === left.name.text);
        if (!original) continue;
        const {
          internal: _internal,
          inventedArms: _inventedArms,
          missingRailsRaises: _missingRailsRaises,
          ...body
        } = original;
        const own =
          (at >= 0 ? list[at].internal : undefined) ??
          (internalJsDocTagApplies(statement) || undefined);
        const aliased = {
          ...body,
          name: left.name.text,
          aliasOf: right.name.text,
          line: sourceFile.getLineAndCharacterOfPosition(statement.getStart()).line + 1,
          ...(own !== undefined ? { internal: own } : {}),
        };
        if (at >= 0) list[at] = aliased;
        else list.push(aliased);
      }
    }

    // `for (const element of ["h1", "p"]) (Mod as …)[`plainTextFor${camelize(element)}Node`] = Mod.plainTextForBlock;`
    // — Ruby's `%i[ h1 p ].each { |e| alias_method :"plain_text_for_#{e}_node", :plain_text_for_block }`
    // (actiontext/lib/action_text/plain_text_conversion.rb:38-40), unrolled per element.
    for (const statement of sourceFile.statements) {
      for (const alias of loopedAliasAssignments(statement)) {
        const mod = info.modules[`${relPath}:${alias.receiver}`];
        if (!mod) continue;
        const original = mod.instanceMethods.find((m) => m.name === alias.original && !m.bodyless);
        if (!original || mod.instanceMethods.some((m) => m.name === alias.name)) continue;
        const {
          internal: _internal,
          inventedArms: _inventedArms,
          missingRailsRaises: _missingRailsRaises,
          ...body
        } = original;
        mod.instanceMethods.push({
          ...body,
          name: alias.name,
          aliasOf: alias.original,
          line: sourceFile.getLineAndCharacterOfPosition(statement.getStart()).line + 1,
          ...(original.internal !== undefined ? { internal: original.internal } : {}),
        });
      }
    }

    for (const generated of collectAttributeMacroMembers(sourceFile.statements, conventions)) {
      if (!ATTRIBUTE_MACRO_CLASSES.has(`${relPath}:${generated.receiver}`)) continue;
      const entity = info.classes[`${relPath}:${generated.receiver}`];
      if (entity === undefined) continue;
      const at = entity.instanceMethods.findIndex((m) => m.name === generated.name);
      if (at !== -1 && entity.instanceMethods[at].bodyless !== true) continue;
      const method: MethodInfo = {
        name: generated.name,
        visibility: "public",
        params: [],
        isStatic: false,
        line:
          sourceFile.getLineAndCharacterOfPosition(generated.node.getStart(sourceFile)).line + 1,
        file: relPath,
      };
      if (at === -1) entity.instanceMethods.push(method);
      else entity.instanceMethods[at] = overDeclared(entity.instanceMethods[at], method);
    }

    for (const generated of collectDefineColumnMethodsMembers(sourceFile, undefined, conventions)) {
      const entity = info.classes[`${relPath}:${generated.receiver}`];
      if (entity === undefined) continue;
      const at = entity.instanceMethods.findIndex((m) => m.name === generated.name);
      if (at !== -1 && entity.instanceMethods[at].bodyless !== true) continue;
      const original =
        generated.aliasOf !== undefined
          ? entity.instanceMethods.find((m) => m.name === generated.aliasOf && !m.bodyless)
          : undefined;
      const method: MethodInfo = {
        name: generated.name,
        visibility: "public",
        params:
          original?.params ??
          (entity.instanceMethods[at]?.declared === true
            ? entity.instanceMethods[at].params
            : [{ name: "names", kind: "rest" }]),
        isStatic: false,
        line: generated.line,
        file: relPath,
        ...(generated.aliasOf !== undefined ? { aliasOf: generated.aliasOf } : {}),
      };
      if (at === -1) entity.instanceMethods.push(method);
      else entity.instanceMethods[at] = overDeclared(entity.instanceMethods[at], method);
    }

    // A top-level call on the file's own synthesized module (`mattrAccessor.call(Serializers, …)`
    // in serializers.ts) cannot resolve until that module is synthesized below, so it retries.
    const deferredAttributeCalls: ClassAttributeCall[] = [];
    // A module seated as an exported `const` with no functions of its own (active_storage.rb's
    // `module ActiveStorage`, all `mattr_accessor`s) is synthesized from its macro calls.
    const fileConsts = new Set(
      sourceFile.statements
        .filter(
          (st): st is ts.VariableStatement =>
            ts.isVariableStatement(st) &&
            (st.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false),
        )
        .flatMap((st) => st.declarationList.declarations)
        .map((decl) => decl.name)
        .filter(ts.isIdentifier)
        .map((name) => name.text),
    );
    for (const st of sourceFile.statements) {
      const bindings = ts.isImportDeclaration(st) ? st.importClause?.namedBindings : undefined;
      if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
      for (const element of bindings.elements) fileConsts.add(element.name.text);
    }
    const creditAttribute = (attr: ClassAttributeCall, retry: boolean): boolean => {
      const target =
        [attr.enclosing, attr.receiver]
          .filter((n): n is string => n !== undefined)
          .map((n) => `${relPath}:${n}`)
          .find((key) => info.classes[key] || info.modules[key]) ??
        (attr.enclosingSeatsModule === true ? `${relPath}:${attr.enclosing}` : undefined) ??
        (retry && attr.receiver !== undefined && fileConsts.has(attr.receiver)
          ? `${relPath}:${attr.receiver}`
          : undefined);
      if (target === undefined) {
        if (!retry && attr.enclosing === undefined && attr.receiver !== undefined) {
          deferredAttributeCalls.push(attr);
        }
        return false;
      }
      if (!info.classes[target] && !info.modules[target]) {
        info.modules[target] = {
          name: attr.enclosing ?? attr.receiver!,
          file: relPath,
          includes: [],
          extends: [],
          instanceMethods: [],
          classMethods: [],
        };
      }
      const entity = info.classes[target] ?? info.modules[target];
      for (const name of attr.names) {
        const seats: boolean[] = [true];
        if (attr.instanceReader || attr.instanceWriter) seats.push(false);
        const predicate = attr.instancePredicate
          ? name.replace(/^(_*)(.)/, (_m, lead: string, c: string) => `${lead}is${c.toUpperCase()}`)
          : undefined;
        for (const isStatic of seats) {
          const members = isStatic ? entity.classMethods : entity.instanceMethods;
          const generated: { name: string; writer: boolean }[] = [];
          if (isStatic ? attr.reader : attr.instanceReader) {
            generated.push({ name: name.replace(/=$/, ""), writer: name.endsWith("=") });
          }
          if (isStatic ? attr.writer : attr.instanceWriter) generated.push({ name, writer: true });
          if (predicate !== undefined && (isStatic ? attr.reader : attr.instanceReader)) {
            generated.push({ name: predicate, writer: false });
          }
          for (const { name: generatedName, writer } of generated) {
            const at = members.findIndex(
              (m) => m.name === generatedName && (m.writer === true) === writer,
            );
            if (at !== -1 && members[at].bodyless !== true) continue;
            const method: MethodInfo = {
              name: generatedName,
              visibility: "public",
              params: writer
                ? [{ name: "value", kind: "required" }]
                : (attr.params?.[generatedName] ?? []),
              isStatic,
              line: attr.line,
              file: relPath,
              ...(writer ? { writer: true } : {}),
              ...(attr.internal === true ? { internal: true } : {}),
              ...(entity.noRailsEquivalent !== undefined
                ? { noRailsEquivalent: entity.noRailsEquivalent, noRailsEquivalentInherited: true }
                : {}),
            };
            if (at === -1) members.push(method);
            else members[at] = overDeclared(members[at], method);
          }
        }
      }
      return true;
    };
    for (const attr of collectClassAttributeCalls(sourceFile)) {
      if (creditAttribute(attr, false)) fileHasClassOrModule = true;
    }

    for (const { owner, methods } of collectIncludedHelperBlockMembers(
      sourceFile,
      checker,
      relPath,
      conventions,
    )) {
      const mod = info.modules[`${relPath}:${owner}`];
      if (mod === undefined) continue;
      for (const method of methods) {
        const at = mod.instanceMethods.findIndex((m) => m.name === method.name);
        if (at !== -1 && mod.instanceMethods[at].bodyless !== true) continue;
        if (at === -1) mod.instanceMethods.push(method);
        else mod.instanceMethods[at] = method;
      }
    }

    // Also capture functions exported via `export { foo, bar }` (named export lists).
    // Resolve aliases so ExportSpecifier nodes reach the underlying FunctionDeclaration.
    const moduleSymbol = checker.getSymbolAtLocation(sourceFile);
    if (moduleSymbol) {
      const exports = checker.getExportsOfModule(moduleSymbol);
      for (const sym of exports) {
        // Keep _-prefixed exports — Rails has public methods like _load_from, _reflect_on_association
        if (fileFunctions.some((f) => f.name === sym.name)) continue;
        const resolved = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
        const decl = resolved.valueDeclaration ?? resolved.declarations?.[0];
        // A NAMED re-export — `export { parameterize } from "./transliterate.js"`
        // — is how TS spells a Ruby one-line delegation (`String#parameterize`
        // is `Inflector.parameterize(self, …)`, core_ext/string/inflections.rb:184).
        // The member really is part of this file's surface, so it counts here as
        // well as in the file that defines the body, exactly as Ruby counts it in
        // both `inflections.rb` and `transliterate.rb`. `export *` barrels declare
        // no specifier here and are unaffected.
        const namedReExport = sym.declarations?.some(
          (d) =>
            ts.isExportSpecifier(d) &&
            d.getSourceFile() === sourceFile &&
            d.parent.parent.moduleSpecifier !== undefined,
        );
        // Where that named re-export points, as a `<file>:<name>` key. The
        // barrel is a re-export site, not a port location, so extra-surface
        // scores the name against the DECLARING file's Rails counterpart.
        const reExportSpecifier = sym.declarations?.find(
          (d): d is ts.ExportSpecifier =>
            ts.isExportSpecifier(d) &&
            d.getSourceFile() === sourceFile &&
            d.parent.parent.moduleSpecifier !== undefined,
        );
        let reExportedFrom: string | undefined;
        if (reExportSpecifier !== undefined) {
          const spec = reExportSpecifier.parent.parent.moduleSpecifier;
          const targetRel =
            spec !== undefined && ts.isStringLiteral(spec)
              ? resolveRelModule(relPath, spec.text)
              : null;
          if (targetRel) {
            reExportedFrom = `${targetRel}:${(reExportSpecifier.propertyName ?? reExportSpecifier.name).text}`;
          }
        }
        if (decl && (decl.getSourceFile() === sourceFile || namedReExport === true)) {
          let params: ParamInfo[] = [];
          let isFunctionLike = false;
          const applyTrap =
            ts.isVariableDeclaration(decl) && decl.initializer
              ? callableClassApplyTrap(decl.initializer)
              : undefined;

          if (applyTrap) {
            isFunctionLike = true;
            params = extractParameters(applyTrap.parameters)
              .slice(2)
              .map((param) => ({ ...param, kind: "rest" }));
          } else if (ts.isFunctionDeclaration(decl)) {
            isFunctionLike = true;
            params = extractParameters(decl.parameters);
          } else if (ts.isVariableDeclaration(decl) && decl.initializer) {
            const init = decl.initializer;
            if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
              isFunctionLike = true;
              params = extractParameters(init.parameters);
            } else {
              // Handle `export const foo = existingFunction` aliases
              const type = checker.getTypeAtLocation(init);
              const signatures = type.getCallSignatures();
              if (signatures.length > 0) {
                isFunctionLike = true;
                const sigDecl = signatures[0].declaration;
                if (sigDecl && ts.isFunctionLike(sigDecl)) {
                  params = extractParameters(sigDecl.parameters);
                }
              }
            }
          }

          if (isFunctionLike) {
            const line =
              decl.getSourceFile().getLineAndCharacterOfPosition(decl.getStart()).line + 1;
            const body = applyTrap
              ? applyTrap.body
              : ts.isFunctionDeclaration(decl)
                ? decl.body
                : ts.isVariableDeclaration(decl) &&
                    decl.initializer &&
                    (ts.isArrowFunction(decl.initializer) ||
                      ts.isFunctionExpression(decl.initializer))
                  ? decl.initializer.body
                  : undefined;
            const calls = extractCalls(body, conventions);
            const callSeq = extractCallSeq(body, conventions);
            const callArgs = extractCallArgs(body);
            const skeleton = extractSkeleton(body);
            const shapeTokens = extractShapeTokens(body);
            const exportSectioned = sectionVisibility.get(sym.name);
            const internal = internalJsDocTagApplies(decl) || exportSectioned !== undefined;
            // A renamed export (`export { withRoutesHelpers as with }`) is its
            // own surface entry: the declaration's tag justifies the DECLARED
            // spelling, and inheriting it would manufacture a stale tag on the
            // alias whenever the alias is the Rails-matching name. So a renamed
            // alias carries only a tag written on the export itself — on the
            // specifier or on the `export { ... }` statement — which keeps an
            // alias that is genuinely extra surface taggable.
            const renamedSpecifier = sym.declarations?.find(
              (d): d is ts.ExportSpecifier =>
                ts.isExportSpecifier(d) && d.propertyName !== undefined,
            );
            const noRailsEquivalent =
              renamedSpecifier === undefined
                ? noRailsEquivalentReason(decl)
                : (noRailsEquivalentReason(renamedSpecifier) ??
                  noRailsEquivalentReason(renamedSpecifier.parent.parent));
            const trapMissingRailsArgs = applyTrap && missingRailsArgsTags(applyTrap);
            const trapInventedArms = applyTrap && inventedArmTags(applyTrap);
            const trapMissingRailsRaises = applyTrap && missingRailsRaiseTags(applyTrap);
            const exportedMissingRailsCalls = applyTrap
              ? missingRailsCallTags(applyTrap)
              : renamedSpecifier === undefined
                ? missingRailsCallTags(decl)
                : (missingRailsCallTags(renamedSpecifier) ??
                  missingRailsCallTags(renamedSpecifier.parent.parent));
            fileFunctions.push({
              name: sym.name,
              visibility: exportSectioned ?? "public",
              params,
              isStatic: false,
              line,
              file: relPath,
              ...(internal ? { internal: true } : {}),
              ...(reExportedFrom !== undefined ? { reExportedFrom } : {}),
              ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
              ...(calls !== undefined ? { calls } : {}),
              ...(callSeq !== undefined ? { callSeq } : {}),
              ...(callArgs !== undefined ? { callArgs } : {}),
              ...(skeleton !== undefined ? { skeleton } : {}),
              ...(shapeTokens !== undefined ? { shapeTokens } : {}),
              ...(exportedMissingRailsCalls !== undefined
                ? { missingRailsCalls: exportedMissingRailsCalls }
                : {}),
              ...(trapMissingRailsArgs ? { missingRailsArgs: trapMissingRailsArgs } : {}),
              ...(trapInventedArms ? { inventedArms: trapInventedArms } : {}),
              ...(trapMissingRailsRaises ? { missingRailsRaises: trapMissingRailsRaises } : {}),
            });
          }
        }
      }
    }

    for (const credited of creditMixinObjectLiteralKeys(
      sourceFile,
      checker,
      relPath,
      conventions,
    )) {
      if (fileFunctions.some((f) => f.name === credited.name)) continue;
      fileFunctions.push(credited);
    }

    // Always record file-level functions so compare.ts can match methods
    // against the file regardless of whether a class/interface wrapper exists.
    if (fileFunctions.length > 0) {
      info.fileFunctions[relPath] = fileFunctions;
    }

    const fileConstants = extractFileConstants(sourceFile);
    if (Object.keys(fileConstants).length > 0) info.fileConstants[relPath] = fileConstants;
    const internalConstants = extractInternalFileConstants(sourceFile);
    if (internalConstants.length > 0) info.fileInternalConstants[relPath] = internalConstants;
    const constantReceipts = extractFileConstantReceipts(sourceFile);
    if (Object.keys(constantReceipts).length > 0) {
      info.fileConstantNoRailsEquivalent[relPath] = constantReceipts;
    }
    const constReceipts = extractConstReceipts(sourceFile);
    if (Object.keys(constReceipts).length > 0) info.fileConstReceipts[relPath] = constReceipts;

    const fileReason = fileLevelNoRailsEquivalentReason(sourceFile);
    if (fileReason !== undefined) info.fileNoRailsEquivalent[relPath] = fileReason;

    // If a file has exported functions but no class/interface/namespace,
    // also create a module entry from the file name for backward compat.
    // Only count public functions: a file with only non-exported helpers
    // (all `internal: true`) shouldn't fabricate a module — there's no
    // public surface for the module to represent.
    // A function that only passes THROUGH this file (`export { buildQuoted }
    // from "./casted.js"`) is not a declaration here, so it cannot conjure a
    // module named after the barrel's filename — `nodes/index.ts` would
    // fabricate `Index`, a name nobody wrote and Rails does not have.
    const hasPublicFn = fileFunctions.some((fn) => !fn.internal && !fn.reExportedFrom);
    if (!fileHasClassOrModule && hasPublicFn) {
      const baseName = path.basename(relPath, ".ts");
      const moduleName = baseName
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join("");
      const autoModKey = `${relPath}:${moduleName}`;
      if (!info.modules[autoModKey] && !info.classes[autoModKey]) {
        info.modules[autoModKey] = {
          name: moduleName,
          file: relPath,
          includes: [],
          extends: [],
          instanceMethods: fileFunctions,
          classMethods: [],
          synthesizedFileModule: true,
        };
      }
    }
    for (const attr of deferredAttributeCalls) creditAttribute(attr, true);
    currentImportAliases = undefined;
  }

  // Post-pass: resolve named re-exports. For each `export { X } from
  // "./y.js"`, if ./y.js defined `X` (and we haven't already registered
  // `fromFile:X` via a local declaration), clone the class entry under
  // the re-exporting file's path so api-compare sees the class where
  // Rails expects it.
  //
  // A barrel may re-export from another barrel (`index.ts` ← `foo.ts` ←
  // `foo/bar.ts`), so a single pass in file-walk order resolves the outer hop
  // only when the intermediate clone happens to exist already. Iterating to a
  // FIXPOINT makes the cloned set independent of visit order; it terminates
  // because each round either adds an entry or stops, over a finite key space.
  //
  // `reExportedFrom` names the DECLARING entry, never an intermediate clone:
  // consumers skip a name already scored at its real home, and a chain of
  // clones pointing at each other leaves the outer hop looking declared here.
  const declaringKey = (key: string): string => {
    const seen = new Set<string>([key]);
    let current = key;
    for (;;) {
      const from = (info.classes[current] ?? info.modules[current])?.reExportedFrom;
      if (!from || seen.has(from)) return current;
      seen.add(from);
      current = from;
    }
  };

  let clonedThisRound = true;
  while (clonedThisRound) {
    clonedThisRound = false;
    for (const re of pendingReExports) {
      const key = `${re.fromFile}:${re.localName}`;
      if (info.classes[key] || info.modules[key]) continue;
      const targetRel = resolveRelModule(re.fromFile, re.moduleSpecifier);
      if (!targetRel) continue;
      const sourceKey = `${targetRel}:${re.sourceName}`;
      const sourceClass = info.classes[sourceKey];
      if (sourceClass) {
        info.classes[key] = {
          ...sourceClass,
          name: re.localName,
          file: re.fromFile,
          reExportedFrom: declaringKey(sourceKey),
        };
        clonedThisRound = true;
      }
    }
  }

  // Include-detection pass: every `include(Host, Mod)` call (imported from
  // {@link MIXIN_SPECIFIERS}) is recorded as `Host.extends += Mod`,
  // so compare.ts's existing `getInherited` walker folds Mod's methods
  // into Host's TS surface. Without this the host class's file looks
  // empty of the mixed-in methods even when Rails reports them as part
  // of the host's effective surface (see arel #814).
  //
  // We walk the whole file (not just top-level expression statements):
  // an `include` nested inside a function body still describes the host's
  // static mixin surface, so it must be attributed too.
  for (const sourceFile of program.getSourceFiles()) {
    if (!sourceFile.fileName.startsWith(srcDir)) continue;
    if (sourceFile.fileName.endsWith(".test.ts")) continue;
    if (sourceFile.fileName.endsWith(".d.ts")) continue;

    forEachMixinCall(sourceFile, "include", (call) => {
      if (call.arguments.length < 2) return;
      const [hostArg, modArg0] = call.arguments;
      if (!ts.isIdentifier(hostArg)) return;

      const hostSym0 = checker.getSymbolAtLocation(hostArg);
      if (!hostSym0) return;
      const hostSym =
        hostSym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(hostSym0) : hostSym0;
      let hostDecl: ts.Declaration | undefined =
        hostSym.valueDeclaration ?? hostSym.declarations?.[0];
      let hostName: string = hostSym.name;
      // Some sites bind the class through a const cast first, e.g.
      // `const _NodeExpression = NodeExpression as unknown as new (...) => ...`.
      // Walk the type's construct signature back to the original class.
      if (!hostDecl || !ts.isClassDeclaration(hostDecl)) {
        const t = checker.getTypeAtLocation(hostArg);
        const ctorSigs = t.getConstructSignatures();
        const inst = ctorSigs[0]?.getReturnType();
        const sym = inst?.getSymbol();
        const decl = sym?.valueDeclaration ?? sym?.declarations?.[0];
        if (decl && ts.isClassDeclaration(decl) && sym) {
          hostDecl = decl;
          hostName = sym.name;
        } else {
          return;
        }
      }
      const hostFile = path.relative(srcDir, hostDecl.getSourceFile().fileName).replace(/\\/g, "/");
      const hostKey = `${hostFile}:${hostName}`;
      const hostInfo = info.classes[hostKey];
      if (!hostInfo) return;

      const pushMethods = (methods: MethodInfo[], from?: ts.Node): void => {
        const fromFile =
          from === undefined
            ? hostInfo.file
            : path.relative(srcDir, from.getSourceFile().fileName).replace(/\\/g, "/");
        for (const m of methods) {
          if (isMixinHook(m.name)) continue;
          if (hostInfo.instanceMethods.some((existing) => existing.name === m.name)) continue;
          hostInfo.instanceMethods.push({
            ...m,
            file: hostInfo.file,
            ...(fromFile !== hostInfo.file ? { declaredIn: fromFile } : {}),
          });
        }
      };

      const includeOne = (modArg: ts.Expression): void => {
        // Inline object literal: `include(Host, { foo() {...}, bar: ... })`.
        // No module name to reference — push methods straight onto the host.
        if (ts.isObjectLiteralExpression(modArg)) {
          pushMethods(
            harvestObjectLiteralMethods(
              modArg,
              checker,
              hostInfo.file ?? "",
              undefined,
              conventions,
            ),
          );
          return;
        }

        // Property access: `include(Host, NS.InstanceMethods)`. The bare
        // name "InstanceMethods" collides heavily across files (every
        // concern declares one), so we can't push it onto host.extends
        // and rely on path-proximity resolution. Resolve the property
        // symbol back to its declaration and push its methods directly.
        if (ts.isPropertyAccessExpression(modArg) && ts.isIdentifier(modArg.name)) {
          const sym0 = checker.getSymbolAtLocation(modArg);
          const resolved =
            sym0 && sym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym0) : sym0;
          const propDecl = resolved?.valueDeclaration ?? resolved?.declarations?.[0];
          if (
            propDecl &&
            ts.isVariableDeclaration(propDecl) &&
            propDecl.initializer &&
            ts.isObjectLiteralExpression(propDecl.initializer)
          ) {
            pushMethods(
              harvestObjectLiteralMethods(
                propDecl.initializer,
                checker,
                hostInfo.file ?? "",
                undefined,
                conventions,
              ),
              propDecl,
            );
          }
          return;
        }

        // Bare identifier: `include(Host, Mod)`. Two sub-cases:
        //
        // (a) Mod is a class / interface — push its name onto host.extends so
        //     compare.ts's getInherited() walker resolves it via tsByShort.
        //     Imports may rebind (`import { Math as MathMixin }`), so follow
        //     the alias to the original symbol's name.
        //
        // (b) Mod is a `const` object literal (e.g. `export const QueryMethods
        //     = { foo, bar } as const`). The extractor never creates a class/module
        //     entry for plain objects, so pushing the name to extends would leave
        //     it unresolvable. Instead, harvest the object's method keys directly
        //     onto the host — same treatment as the inline-object and
        //     property-access branches above.
        //     `defineModule(...)` (activesupport/include.ts) composes one such
        //     module out of its sections, so its arguments are harvested instead.
        if (ts.isIdentifier(modArg)) {
          const sym0 = checker.getSymbolAtLocation(modArg);
          const sym =
            sym0 && sym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym0) : sym0;

          // (b): const object literal → harvest directly, then fall through to
          // also push the name onto extends for compare.ts resolution.
          for (const literal of moduleObjectLiterals(sym, checker)) {
            pushMethods(
              harvestObjectLiteralMethods(
                literal,
                checker,
                hostInfo.file ?? "",
                undefined,
                conventions,
              ),
              literal,
            );
          }

          // (a): class / interface / module — push name for later resolution.
          const modName = extendsModuleName(sym, modArg);
          if (!hostInfo.extends.includes(modName)) hostInfo.extends.push(modName);
          recordExtendsFile(hostInfo, modName, sym, srcDir);
        }
      };
      for (const modArg of loopedIncludeModules(modArg0, checker) ?? [modArg0]) includeOne(modArg);
    });
  }

  // Extend-detection pass: mirrors the include-detection pass above, but for
  // `extend(Host, Mod)` calls. `extend()` wires class-level (static) methods
  // whereas `include()` wires instance-level methods; both are tracked on the
  // same `extends` field because parity:api's expected set conflates them.
  for (const sourceFile of program.getSourceFiles()) {
    if (!sourceFile.fileName.startsWith(srcDir)) continue;
    if (sourceFile.fileName.endsWith(".test.ts")) continue;
    if (sourceFile.fileName.endsWith(".d.ts")) continue;

    forEachMixinCall(sourceFile, "extend", (call) => {
      if (call.arguments.length < 2) return;
      const [hostArg, modArg] = call.arguments;
      if (!ts.isIdentifier(hostArg)) return;

      const hostSym0 = checker.getSymbolAtLocation(hostArg);
      if (!hostSym0) return;
      const hostSym =
        hostSym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(hostSym0) : hostSym0;
      let hostDecl: ts.Declaration | undefined =
        hostSym.valueDeclaration ?? hostSym.declarations?.[0];
      let hostName: string = hostSym.name;
      if (!hostDecl || !ts.isClassDeclaration(hostDecl)) {
        const t = checker.getTypeAtLocation(hostArg);
        const ctorSigs = t.getConstructSignatures();
        const inst = ctorSigs[0]?.getReturnType();
        const sym = inst?.getSymbol();
        const decl = sym?.valueDeclaration ?? sym?.declarations?.[0];
        if (decl && ts.isClassDeclaration(decl) && sym) {
          hostDecl = decl;
          hostName = sym.name;
        } else {
          return;
        }
      }
      const hostFile = path.relative(srcDir, hostDecl.getSourceFile().fileName).replace(/\\/g, "/");
      const hostKey = `${hostFile}:${hostName}`;
      const hostInfo = info.classes[hostKey];
      if (!hostInfo) return;

      const pushMethods = (methods: MethodInfo[]): void => {
        for (const m of methods) {
          if (isMixinHook(m.name)) continue;
          if (hostInfo.classMethods.some((existing) => existing.name === m.name)) continue;
          hostInfo.classMethods.push({ ...m, file: hostInfo.file, isStatic: true });
        }
      };

      // Inline object literal: `extend(Host, { foo() {...}, bar: ... })`.
      if (ts.isObjectLiteralExpression(modArg)) {
        pushMethods(
          harvestObjectLiteralMethods(modArg, checker, hostInfo.file ?? "", undefined, conventions),
        );
        return;
      }

      // Property access: `extend(Host, NS.ClassMethods)`. "ClassMethods"
      // collides across files, so resolve to the declaration and push
      // methods directly rather than relying on name-based lookup.
      if (ts.isPropertyAccessExpression(modArg) && ts.isIdentifier(modArg.name)) {
        const sym0 = checker.getSymbolAtLocation(modArg);
        const resolved =
          sym0 && sym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym0) : sym0;
        const propDecl = resolved?.valueDeclaration ?? resolved?.declarations?.[0];
        if (
          propDecl &&
          ts.isVariableDeclaration(propDecl) &&
          propDecl.initializer &&
          ts.isObjectLiteralExpression(propDecl.initializer)
        ) {
          pushMethods(
            harvestObjectLiteralMethods(
              propDecl.initializer,
              checker,
              hostInfo.file ?? "",
              undefined,
              conventions,
            ),
          );
        }
        return;
      }

      // Bare identifier: `extend(Host, Mod)`.
      // (a) Class/interface — push name onto host.extends for compare.ts resolution.
      // (b) Const object literal — harvest methods directly (same as include pass).
      if (ts.isIdentifier(modArg)) {
        const sym0 = checker.getSymbolAtLocation(modArg);
        const sym =
          sym0 && sym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym0) : sym0;

        const valDecl = sym?.valueDeclaration ?? sym?.declarations?.[0];
        if (valDecl && ts.isVariableDeclaration(valDecl) && valDecl.initializer) {
          let init = valDecl.initializer;
          while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init)) {
            init = init.expression;
          }
          if (ts.isObjectLiteralExpression(init)) {
            pushMethods(
              harvestObjectLiteralMethods(
                init,
                checker,
                hostInfo.file ?? "",
                undefined,
                conventions,
              ),
            );
          }
        }

        const modName = extendsModuleName(sym, modArg);
        if (!hostInfo.extends.includes(modName)) hostInfo.extends.push(modName);
        recordExtendsFile(hostInfo, modName, sym, srcDir);
      }
    });
  }

  // A barrel clone is spread from its declaring entry BEFORE the two passes
  // above run, so it shares the `extends` array they push onto but not the
  // `extendsFiles` object they replace. Re-syncing the map keeps a re-exported
  // host's mixin edges resolvable: without it a cross-package edge
  // (`include(Json, Mutable)`, activemodel's module reached from
  // activerecord) arrives at the clone as a bare short name and resolves to
  // nothing, dropping the whole inheritance edge.
  for (const entity of [...Object.values(info.classes), ...Object.values(info.modules)]) {
    if (entity.reExportedFrom === undefined) continue;
    const source = info.classes[entity.reExportedFrom] ?? info.modules[entity.reExportedFrom];
    if (source?.extendsFiles === undefined) continue;
    entity.extendsFiles = { ...source.extendsFiles, ...(entity.extendsFiles ?? {}) };
  }

  // Object.defineProperty pass: detect two patterns that wire methods onto a
  // class prototype without going through include(). Both appear in base.ts:
  //
  //   Pattern A — string-literal key:
  //     Object.defineProperty(Cls.prototype, "methodName", { value: fn });
  //
  //   Pattern B — for-of loop over a [name, fn][] as-const array:
  //     for (const [name, fn] of [["m1", f1], ["m2", f2]] as const) {
  //       Object.defineProperty(Cls.prototype, name, { value: fn });
  //     }
  //
  // Without this pass, parity:api cannot see those methods on the host class.
  for (const sourceFile of program.getSourceFiles()) {
    if (!sourceFile.fileName.startsWith(srcDir)) continue;
    if (sourceFile.fileName.endsWith(".test.ts")) continue;
    if (sourceFile.fileName.endsWith(".d.ts")) continue;

    ts.forEachChild(sourceFile, (node) => {
      if (ts.isExpressionStatement(node)) {
        extractDefinePropertyDirect(node.expression, info, checker, srcDir);
      } else if (ts.isForOfStatement(node)) {
        extractDefinePropertyForOf(node, info, checker, srcDir);
      }
    });
  }

  for (const sourceFile of program.getSourceFiles()) {
    if (!sourceFile.fileName.startsWith(srcDir)) continue;
    if (sourceFile.fileName.endsWith(".test.ts")) continue;
    if (sourceFile.fileName.endsWith(".d.ts")) continue;

    const walk = (node: ts.Node): void => {
      if (ts.isForOfStatement(node)) {
        extractPrototypeAssignmentForOf(node, info, checker, srcDir, program);
        extractDefinePropertyAccessorForOf(node, info, checker, srcDir, program);
      } else if (ts.isExpressionStatement(node)) {
        extractDefinePropertyAccessorDirect(node.expression, info, checker, srcDir, program);
        extractOnLoadDefineProperty(node.expression, info, srcDir);
      }
      ts.forEachChild(node, walk);
    };
    ts.forEachChild(sourceFile, walk);
  }

  return info;
}

/**
 * The modules a looped `include` hands over: for
 * `for (const mod of API.MODULES) include(API, mod)`, the elements of the array
 * literal `MODULES` is initialized with. Rails writes the same loop
 * (`MODULES.each do |mod| include mod end`, action_controller/api.rb:148-150),
 * which `extract-ruby-api.rb` unrolls on its side. Undefined when `modArg` is
 * not such a loop variable.
 */
export function loopedIncludeModules(
  modArg: ts.Expression,
  checker: ts.TypeChecker,
): readonly ts.Expression[] | undefined {
  if (!ts.isIdentifier(modArg)) return undefined;
  const decl = checker.getSymbolAtLocation(modArg)?.valueDeclaration;
  if (!decl || !ts.isVariableDeclaration(decl)) return undefined;
  const loop = decl.parent.parent;
  if (!ts.isForOfStatement(loop) || loop.initializer !== decl.parent) return undefined;
  const list = checker.getSymbolAtLocation(loop.expression)?.valueDeclaration;
  if (!list || !(ts.isPropertyDeclaration(list) || ts.isVariableDeclaration(list))) {
    return undefined;
  }
  const init = list.initializer && unwrapAssertions(list.initializer);
  return init && ts.isArrayLiteralExpression(init) ? init.elements : undefined;
}

/**
 * Recursively visit every call of the `include` / `extend` that `sourceFile`
 * imports from {@link MIXIN_SPECIFIERS}, under the local name it binds. Calls nested inside a
 * module-level helper function (not just top-level expression statements) are
 * still attributed to the host class: see the include-detection pass for the
 * abstract-adapter.ts case.
 */
function forEachMixinCall(
  sourceFile: ts.SourceFile,
  name: "include" | "extend",
  visit: (call: ts.CallExpression) => void,
): void {
  const locals = new Set<string>();
  for (const node of sourceFile.statements) {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier) ||
      !MIXIN_SPECIFIERS.has(node.moduleSpecifier.text) ||
      !node.importClause?.namedBindings ||
      !ts.isNamedImports(node.importClause.namedBindings)
    ) {
      continue;
    }
    for (const el of node.importClause.namedBindings.elements) {
      if ((el.propertyName ?? el.name).text === name) locals.add(el.name.text);
    }
  }
  if (locals.size === 0) return;
  const walk = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && locals.has(n.expression.text)) {
      visit(n);
    }
    ts.forEachChild(n, walk);
  };
  ts.forEachChild(sourceFile, walk);
}

/**
 * Given a `Cls.prototype` expression, return the ClassInfo for Cls if it is
 * a known class in `info`. Returns null for any unrecognised shape.
 */
function classInfoForPrototype(
  expr: ts.Expression,
  info: PackageInfo,
  checker: ts.TypeChecker,
  srcDir: string,
): ClassInfo | null {
  if (!ts.isPropertyAccessExpression(expr)) return null;
  if (!ts.isIdentifier(expr.name) || expr.name.text !== "prototype") return null;
  const clsExpr = expr.expression;
  if (!ts.isIdentifier(clsExpr)) return null;
  const sym0 = checker.getSymbolAtLocation(clsExpr);
  if (!sym0) return null;
  const sym = sym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym0) : sym0;
  const decl = sym.valueDeclaration ?? sym.declarations?.[0];
  if (!decl || !ts.isClassDeclaration(decl)) return null;
  const file = path.relative(srcDir, decl.getSourceFile().fileName).replace(/\\/g, "/");
  return info.classes[`${file}:${sym.name}`] ?? null;
}

/**
 * The members, in the file the call sits in, that
 * `Object.defineProperty(Mod, "name", { value: fn })` adds to: the non-enumerable
 * seat of a Ruby `def self.name` on a module (root docs/porting/modules.md, "A Ruby module
 * is a JS object or a JS class").
 */
function moduleSingletonMembers(
  call: ts.CallExpression,
  target: ts.Expression,
  info: PackageInfo,
  checker: ts.TypeChecker,
  srcDir: string,
): { members: MethodInfo[]; file: string } | null {
  if (!ts.isIdentifier(target)) return null;
  const decl = resolvedDeclaration(target, checker);
  if (!decl || !ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name)) return null;
  const fileOf = (node: ts.Node) =>
    path.relative(srcDir, node.getSourceFile().fileName).replace(/\\/g, "/");
  const file = fileOf(call);
  const declFile = fileOf(decl);
  const moduleInfo = info.modules[`${declFile}:${decl.name.text}`];
  if (moduleInfo && file === declFile) return { members: moduleInfo.classMethods, file };
  if (declFile.startsWith("../") || !(moduleInfo || isObjectLiteralConst(decl))) return null;
  return { members: ((info.fileFunctions ??= {})[file] ??= []), file };
}

/** Push a method name onto classInfo if not already present. */
function pushDefinePropertyMethod(
  classInfo: ClassInfo,
  name: string,
  line: number,
  params: ParamInfo[] = [],
): void {
  if (classInfo.instanceMethods.some((m) => m.name === name)) return;
  classInfo.instanceMethods.push({
    name,
    visibility: "private",
    internal: true,
    params,
    line,
    file: classInfo.file,
  });
}

/** Params behind an `Object.defineProperty` `value:` — inline function or alias. */
function paramsOfDescriptorValue(value: ts.Expression, checker: ts.TypeChecker): ParamInfo[] {
  if (ts.isFunctionExpression(value) || ts.isArrowFunction(value)) {
    return extractParameters(value.parameters);
  }
  return paramsOfCallableRef(value, checker) ?? [];
}

/** The `value:` initializer of an `Object.defineProperty` descriptor, if any. */
function definePropertyValue(descriptor: ts.ObjectLiteralExpression): ts.Expression | null {
  for (const p of descriptor.properties) {
    if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "value") {
      return p.initializer;
    }
  }
  return null;
}

/**
 * Pattern A: direct `Object.defineProperty(Cls.prototype, "name", { value: fn })`.
 * If the property name is a string literal and the descriptor has a `value` key,
 * the method is credited to Cls.
 */
function extractDefinePropertyDirect(
  expr: ts.Expression,
  info: PackageInfo,
  checker: ts.TypeChecker,
  srcDir: string,
): void {
  if (!ts.isCallExpression(expr)) return;
  if (!ts.isPropertyAccessExpression(expr.expression)) return;
  const pa = expr.expression;
  if (!ts.isIdentifier(pa.expression) || pa.expression.text !== "Object") return;
  if (!ts.isIdentifier(pa.name) || pa.name.text !== "defineProperty") return;
  if (expr.arguments.length < 3) return;
  const [target, propNameExpr, descriptor] = expr.arguments;
  if (!ts.isStringLiteral(propNameExpr)) return;
  if (!ts.isObjectLiteralExpression(descriptor)) return;
  const value = definePropertyValue(descriptor);
  if (!value) return;
  const line = expr.getSourceFile().getLineAndCharacterOfPosition(expr.getStart()).line + 1;
  const seat =
    ts.isFunctionExpression(value) || ts.isArrowFunction(value)
      ? moduleSingletonMembers(expr, target, info, checker, srcDir)
      : null;
  if (seat) {
    const { members, file } = seat;
    if (members.some((m) => m.name === propNameExpr.text && !m.internal)) return;
    members.push({
      name: propNameExpr.text,
      visibility: "public",
      params: paramsOfDescriptorValue(value, checker),
      line,
      file,
      isStatic: true,
      ...(internalStatement(expr) ? { internal: true } : {}),
    });
    return;
  }
  const classInfo = classInfoForPrototype(target, info, checker, srcDir);
  if (!classInfo) return;
  pushDefinePropertyMethod(
    classInfo,
    propNameExpr.text,
    line,
    paramsOfDescriptorValue(value, checker),
  );
}

/**
 * The aliases a `for (const x of ["a", "b"]) Recv[`pre${camelize(x)}post`] = Recv.orig;`
 * loop defines: one `{ receiver, name, original }` per string element.
 */
export function loopedAliasAssignments(
  statement: ts.Statement,
): { receiver: string; name: string; original: string }[] {
  if (!ts.isForOfStatement(statement)) return [];
  const init = statement.initializer;
  if (!ts.isVariableDeclarationList(init) || init.declarations.length !== 1) return [];
  const loopVar = init.declarations[0].name;
  if (!ts.isIdentifier(loopVar)) return [];
  if (!ts.isArrayLiteralExpression(statement.expression)) return [];
  const elements = statement.expression.elements;
  if (!elements.every(ts.isStringLiteralLike)) return [];
  let body: ts.Statement = statement.statement;
  if (ts.isBlock(body)) {
    if (body.statements.length !== 1) return [];
    body = body.statements[0];
  }
  if (!ts.isExpressionStatement(body) || !ts.isBinaryExpression(body.expression)) return [];
  const { left, right, operatorToken } = body.expression;
  if (operatorToken.kind !== ts.SyntaxKind.EqualsToken) return [];
  if (!ts.isElementAccessExpression(left) || !ts.isPropertyAccessExpression(right)) return [];
  const receiver = identifierChain(unwrapTsExpression(left.expression));
  if (receiver === undefined || receiver !== identifierChain(right.expression)) return [];
  const key = left.argumentExpression;
  if (!ts.isTemplateExpression(key) || key.templateSpans.length !== 1) return [];
  const [span] = key.templateSpans;
  const call = span.expression;
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return [];
  if (call.expression.text !== "camelize" || call.arguments.length !== 1) return [];
  const [arg] = call.arguments;
  if (!ts.isIdentifier(arg) || arg.text !== loopVar.text) return [];
  return elements.map((el) => ({
    receiver,
    name: `${key.head.text}${(el as ts.StringLiteral).text
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join("")}${span.literal.text}`,
    original: right.name.text,
  }));
}

/**
 * `Object.defineProperty(this.prototype, "name", { value: fn })` inside an
 * `onLoad(hook, function () { ... })` callback: the port of a `def` written in
 * an `ActiveSupport.on_load` block (actiontext/lib/action_text/engine.rb:45-55).
 * `extract-ruby-api.rb` files such a `def` under the class lexically around the
 * block, so it is credited to the enclosing TS class.
 */
function extractOnLoadDefineProperty(expr: ts.Expression, info: PackageInfo, srcDir: string): void {
  if (!ts.isCallExpression(expr) || !ts.isPropertyAccessExpression(expr.expression)) return;
  const pa = expr.expression;
  if (!ts.isIdentifier(pa.expression) || pa.expression.text !== "Object") return;
  if (pa.name.text !== "defineProperty" || expr.arguments.length < 3) return;
  const [target, propNameExpr, descriptor] = expr.arguments;
  if (!ts.isStringLiteral(propNameExpr) || !ts.isObjectLiteralExpression(descriptor)) return;
  if (!ts.isPropertyAccessExpression(target) || target.name.text !== "prototype") return;
  if (target.expression.kind !== ts.SyntaxKind.ThisKeyword) return;
  const value = definePropertyValue(descriptor);
  if (!value || !(ts.isFunctionExpression(value) || ts.isArrowFunction(value))) return;
  let fn: ts.Node | undefined = expr.parent;
  while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
  if (!fn || !ts.isFunctionExpression(fn)) return;
  const onLoadCall = fn.parent;
  if (
    !ts.isCallExpression(onLoadCall) ||
    !ts.isIdentifier(onLoadCall.expression) ||
    onLoadCall.expression.text !== "onLoad" ||
    !onLoadCall.arguments.includes(fn)
  ) {
    return;
  }
  let klass: ts.ClassDeclaration | undefined;
  for (let cur: ts.Node | undefined = onLoadCall.parent; cur; cur = cur.parent) {
    if (ts.isClassDeclaration(cur)) {
      klass = cur;
      break;
    }
  }
  if (!klass?.name) return;
  const file = path.relative(srcDir, expr.getSourceFile().fileName).replace(/\\/g, "/");
  const classInfo = info.classes[`${file}:${klass.name.text}`];
  if (!classInfo || classInfo.instanceMethods.some((m) => m.name === propNameExpr.text)) return;
  const line = expr.getSourceFile().getLineAndCharacterOfPosition(expr.getStart()).line + 1;
  const internal = internalJsDocTagApplies(expr.parent);
  classInfo.instanceMethods.push({
    name: propNameExpr.text,
    visibility: internal ? "private" : "public",
    ...(internal ? { internal: true } : {}),
    params: extractParameters(value.parameters),
    line,
    file: classInfo.file,
  });
}

/**
 * Pattern B: for-of loop that calls `Object.defineProperty(Cls.prototype, nameVar, ...)`:
 *
 *   for (const [name, fn] of [["m1", f1], ["m2", f2]] as const) {
 *     Object.defineProperty(Cls.prototype, name, { value: fn });
 *   }
 *
 * Collects the string-literal first elements of the iterable and credits them
 * to the class whose prototype appears in the loop body.
 */
function extractDefinePropertyForOf(
  node: ts.ForOfStatement,
  info: PackageInfo,
  checker: ts.TypeChecker,
  srcDir: string,
): void {
  // Initializer must be `const [nameVar, ...]`.
  if (!ts.isVariableDeclarationList(node.initializer)) return;
  if (node.initializer.declarations.length !== 1) return;
  const bindingDecl = node.initializer.declarations[0];
  if (!ts.isArrayBindingPattern(bindingDecl.name) || bindingDecl.name.elements.length < 1) return;
  const firstBinding = bindingDecl.name.elements[0];
  if (!ts.isBindingElement(firstBinding) || !ts.isIdentifier(firstBinding.name)) return;
  const nameVar = firstBinding.name.text;

  // Iterable: [...] or [...] as const.
  let iterable = node.expression;
  if (ts.isAsExpression(iterable)) iterable = iterable.expression;
  if (!ts.isArrayLiteralExpression(iterable)) return;

  // Each element must be an array literal whose first element is a string literal.
  // The tuple's second element is the function bound to that name, so each
  // entry carries its own arity rather than sharing an empty list.
  const entries: { name: string; params: ParamInfo[] }[] = [];
  for (const el of iterable.elements) {
    if (!ts.isArrayLiteralExpression(el) || el.elements.length < 1) return;
    const first = el.elements[0];
    if (!ts.isStringLiteral(first)) return;
    const fn = el.elements[1];
    entries.push({ name: first.text, params: fn ? paramsOfDescriptorValue(fn, checker) : [] });
  }
  if (entries.length === 0) return;

  // Find `Object.defineProperty(Cls.prototype, nameVar, { value: ... })` in body.
  if (!ts.isBlock(node.statement)) return;
  let classInfo: ClassInfo | null = null;
  for (const stmt of node.statement.statements) {
    if (!ts.isExpressionStatement(stmt)) continue;
    const expr = stmt.expression;
    if (!ts.isCallExpression(expr)) continue;
    if (!ts.isPropertyAccessExpression(expr.expression)) continue;
    const pa = expr.expression;
    if (!ts.isIdentifier(pa.expression) || pa.expression.text !== "Object") continue;
    if (!ts.isIdentifier(pa.name) || pa.name.text !== "defineProperty") continue;
    if (expr.arguments.length < 3) continue;
    const [target, propNameExpr, descriptor] = expr.arguments;
    if (!ts.isIdentifier(propNameExpr) || propNameExpr.text !== nameVar) continue;
    if (!ts.isObjectLiteralExpression(descriptor)) continue;
    if (!definePropertyValue(descriptor)) continue;
    classInfo = classInfoForPrototype(target, info, checker, srcDir);
    break;
  }
  if (!classInfo) return;

  const line = node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
  for (const entry of entries) {
    pushDefinePropertyMethod(classInfo, entry.name, line, entry.params);
  }
}

/**
 * Strip `(x)` and `x as T` — the command-recorder loop writes
 * `(CommandRecorder.prototype as unknown as Record<string, unknown>)`.
 */
function unwrapTsExpression(expr: ts.Expression): ts.Expression {
  let e = expr;
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) e = e.expression;
  return e;
}

/**
 * The array of string literals an expression denotes, or null when any element
 * is not statically a string. Four shapes resolve and nothing else: an array
 * literal (spreads recursed into), an identifier bound to a const in the SAME
 * file, a property access naming a static of `ownerClass`, and
 * `Object.entries` / `Object.keys` of an object literal reached by one of
 * those — the port of a Ruby hash generator like
 * `Properties::DEFAULT_PROPERTIES.each do |name, key|`
 * (`activerecord/lib/active_record/encryption/properties.rb:31-39`). A list
 * from another module is null on purpose — the arms below would otherwise
 * credit a class with names this file never spells.
 */
function resolveStringLiteralList(
  expr: ts.Expression,
  checker: ts.TypeChecker,
  ownerClass: ts.ClassDeclaration | null,
  depth = 0,
): string[] | null {
  if (depth > 4) return null;
  const e = unwrapTsExpression(expr);

  if (
    ts.isCallExpression(e) &&
    ts.isPropertyAccessExpression(e.expression) &&
    ts.isIdentifier(e.expression.expression) &&
    e.expression.expression.text === "Object" &&
    (e.expression.name.text === "entries" || e.expression.name.text === "keys") &&
    e.arguments.length === 1
  ) {
    return resolveObjectLiteralKeys(e.arguments[0], checker, ownerClass, depth + 1);
  }

  if (ts.isArrayLiteralExpression(e)) {
    const out: string[] = [];
    for (const el of e.elements) {
      if (ts.isStringLiteral(el)) {
        out.push(el.text);
      } else if (ts.isSpreadElement(el)) {
        const nested = resolveStringLiteralList(el.expression, checker, ownerClass, depth + 1);
        if (nested === null) return null;
        out.push(...nested);
      } else {
        return null;
      }
    }
    return out;
  }

  if (ts.isIdentifier(e)) {
    const sym = checker.getSymbolAtLocation(e);
    const decl = sym?.valueDeclaration ?? sym?.declarations?.[0];
    if (!decl || !ts.isVariableDeclaration(decl) || !decl.initializer) return null;
    if (decl.getSourceFile() !== e.getSourceFile()) return null;
    return resolveStringLiteralList(decl.initializer, checker, ownerClass, depth + 1);
  }

  if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.name) && ownerClass) {
    for (const member of ownerClass.members) {
      if (!ts.isPropertyDeclaration(member)) continue;
      if (!ts.isIdentifier(member.name) || member.name.text !== e.name.text) continue;
      if (!member.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)) continue;
      if (!member.initializer) return null;
      return resolveStringLiteralList(member.initializer, checker, ownerClass, depth + 1);
    }
  }

  return null;
}

/**
 * The keys of the object literal an expression denotes, resolved through the
 * same three arms as `resolveStringLiteralList` — a same-file const or a static
 * of `ownerClass`. Null when the expression is not statically an object literal
 * or any key is computed.
 */
function resolveObjectLiteralKeys(
  expr: ts.Expression,
  checker: ts.TypeChecker,
  ownerClass: ts.ClassDeclaration | null,
  depth = 0,
): string[] | null {
  if (depth > 4) return null;
  const e = unwrapTsExpression(expr);

  if (ts.isObjectLiteralExpression(e)) {
    const out: string[] = [];
    for (const p of e.properties) {
      if (!ts.isPropertyAssignment(p) && !ts.isShorthandPropertyAssignment(p)) return null;
      if (ts.isIdentifier(p.name)) out.push(p.name.text);
      else if (ts.isStringLiteral(p.name)) out.push(p.name.text);
      else return null;
    }
    return out;
  }

  if (ts.isIdentifier(e)) {
    const sym = checker.getSymbolAtLocation(e);
    const decl = sym?.valueDeclaration ?? sym?.declarations?.[0];
    if (!decl || !ts.isVariableDeclaration(decl) || !decl.initializer) return null;
    if (decl.getSourceFile() !== e.getSourceFile()) return null;
    return resolveObjectLiteralKeys(decl.initializer, checker, ownerClass, depth + 1);
  }

  if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.name) && ownerClass) {
    for (const member of ownerClass.members) {
      if (!ts.isPropertyDeclaration(member)) continue;
      if (!ts.isIdentifier(member.name) || member.name.text !== e.name.text) continue;
      if (!member.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)) continue;
      if (!member.initializer) return null;
      return resolveObjectLiteralKeys(member.initializer, checker, ownerClass, depth + 1);
    }
  }

  return null;
}

/** A generator's host: the class declaration plus the ClassInfo to credit. */
interface PrototypeHost {
  classInfo: ClassInfo;
  decl: ts.ClassDeclaration;
}

/** The registered host for a class declaration, if the package has one. */
function hostForClassDeclaration(
  decl: ts.ClassDeclaration,
  info: PackageInfo,
  srcDir: string,
): PrototypeHost | null {
  const name = decl.name?.text;
  if (name === undefined) return null;
  const file = path.relative(srcDir, decl.getSourceFile().fileName).replace(/\\/g, "/");
  const classInfo = info.classes[`${file}:${name}`];
  return classInfo ? { classInfo, decl } : null;
}

/**
 * Every class an `X.prototype` receiver names. `X` is a class in the package,
 * or a PARAMETER of a same-package function — the shape a Rails `class_eval`
 * generator takes in trails, where the loop lives in the mixin's own file and
 * the host is handed to it (`defineValueMethods(Relation)`, relation.ts:2130).
 * A parameter resolves through EVERY call site, since Ruby's generator runs
 * once per class it is applied to; a generator nothing calls credits nothing.
 */
function resolvePrototypeHosts(
  expr: ts.Expression,
  info: PackageInfo,
  checker: ts.TypeChecker,
  srcDir: string,
  program: ts.Program,
): PrototypeHost[] {
  const e = unwrapTsExpression(expr);
  if (!ts.isPropertyAccessExpression(e)) return [];
  if (!ts.isIdentifier(e.name) || e.name.text !== "prototype") return [];
  const base = unwrapTsExpression(e.expression);

  const decl = ts.isIdentifier(base) ? resolvedDeclaration(base, checker) : null;
  if (decl && ts.isParameter(decl)) {
    return hostsPassedToParameter(decl, info, checker, srcDir, program);
  }
  const classDecl =
    decl && ts.isClassDeclaration(decl)
      ? decl
      : checker.getTypeAtLocation(base).getSymbol()?.valueDeclaration;
  if (!classDecl || !ts.isClassDeclaration(classDecl)) return [];
  const host = hostForClassDeclaration(classDecl, info, srcDir);
  return host ? [host] : [];
}

/** The declaration an identifier resolves to, through import aliases. */
function resolvedDeclaration(id: ts.Identifier, checker: ts.TypeChecker): ts.Declaration | null {
  const sym0 = checker.getSymbolAtLocation(id);
  if (!sym0) return null;
  const sym = sym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym0) : sym0;
  return sym.valueDeclaration ?? sym.declarations?.[0] ?? null;
}

/** Every class a same-package call site passes for `param`. */
function hostsPassedToParameter(
  param: ts.ParameterDeclaration,
  info: PackageInfo,
  checker: ts.TypeChecker,
  srcDir: string,
  program: ts.Program,
): PrototypeHost[] {
  const fn = param.parent;
  if (!ts.isFunctionDeclaration(fn) || !fn.name) return [];
  const index = fn.parameters.indexOf(param);
  if (index < 0) return [];
  const fnDecl = resolvedDeclaration(fn.name, checker) ?? fn;
  const fnName = fn.name.text;

  const hosts: PrototypeHost[] = [];
  for (const sourceFile of program.getSourceFiles()) {
    if (!sourceFile.fileName.startsWith(srcDir)) continue;
    if (sourceFile.fileName.endsWith(".test.ts")) continue;
    const walk = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === fnName) {
        const callee = resolvedDeclaration(n.expression, checker);
        const arg = n.arguments[index];
        if ((callee === null || callee === fnDecl) && arg !== undefined) {
          const argExpr = unwrapTsExpression(arg);
          const argDecl = ts.isIdentifier(argExpr) ? resolvedDeclaration(argExpr, checker) : null;
          if (argDecl && ts.isClassDeclaration(argDecl)) {
            const host = hostForClassDeclaration(argDecl, info, srcDir);
            if (host && !hosts.some((h) => h.decl === host.decl)) hosts.push(host);
          }
        }
      }
      ts.forEachChild(n, walk);
    };
    ts.forEachChild(sourceFile, walk);
  }
  return hosts;
}

/** The statements of a for-of body, whether or not it is a block. */
function loopBodyStatements(node: ts.ForOfStatement): readonly ts.Statement[] {
  return ts.isBlock(node.statement) ? node.statement.statements : [node.statement];
}

/** The single `const <ident> of ...` loop variable, or null for any other shape. */
function forOfElementName(node: ts.ForOfStatement): string | null {
  if (!ts.isVariableDeclarationList(node.initializer)) return null;
  if (node.initializer.declarations.length !== 1) return null;
  const name = node.initializer.declarations[0].name;
  if (ts.isIdentifier(name)) return name.text;
  // `for (const [name, key] of Object.entries(HASH))` — the port of Ruby's
  // two-parameter `HASH.each do |name, key|`; the first binding is the name.
  if (ts.isArrayBindingPattern(name) && name.elements.length > 0) {
    const first = name.elements[0];
    if (ts.isBindingElement(first) && ts.isIdentifier(first.name)) return first.name.text;
  }
  return null;
}

/**
 * The trails port of Ruby's name-array `class_eval` generator
 * (`activerecord/lib/active_record/migration/command_recorder.rb:125-132`) —
 * `for (const method of NAMES) { Cls.prototype[method] = function … }`. The Ruby
 * extractor credits the macro, so without this arm the port scores all-missing.
 */
function extractPrototypeAssignmentForOf(
  node: ts.ForOfStatement,
  info: PackageInfo,
  checker: ts.TypeChecker,
  srcDir: string,
  program: ts.Program,
): void {
  const nameVar = forOfElementName(node);
  if (nameVar === null) return;

  let hosts: PrototypeHost[] = [];
  let params: ParamInfo[] = [];
  for (const stmt of loopBodyStatements(node)) {
    if (!ts.isExpressionStatement(stmt)) continue;
    const expr = stmt.expression;
    const defined = definePropertyValueCall(expr, nameVar);
    if (defined !== null) {
      hosts = resolvePrototypeHosts(defined.target, info, checker, srcDir, program);
      if (hosts.length === 0) continue;
      params = paramsOfDescriptorValue(defined.value, checker);
      break;
    }
    if (!ts.isBinaryExpression(expr)) continue;
    if (expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) continue;
    const lhs = unwrapTsExpression(expr.left);
    if (!ts.isElementAccessExpression(lhs)) continue;
    const arg = lhs.argumentExpression;
    if (!ts.isIdentifier(arg) || arg.text !== nameVar) continue;
    hosts = resolvePrototypeHosts(lhs.expression, info, checker, srcDir, program);
    if (hosts.length === 0) continue;
    const rhs = unwrapTsExpression(expr.right);
    params =
      ts.isFunctionExpression(rhs) || ts.isArrowFunction(rhs)
        ? extractParameters(rhs.parameters)
        : (paramsOfCallableRef(rhs, checker) ?? []);
    break;
  }

  const line = node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
  for (const host of hosts) {
    const names = resolveStringLiteralList(node.expression, checker, host.decl);
    if (names === null) continue;
    for (const name of names) {
      if (host.classInfo.instanceMethods.some((m) => m.name === name)) continue;
      host.classInfo.instanceMethods.push({
        name,
        visibility: "public",
        params,
        line,
        file: host.classInfo.file,
        ...(internalJsDocTagApplies(node) ? { internal: true } : {}),
      });
    }
  }
}

/**
 * `Object.defineProperty(<target>, <nameVar>, { value: fn })`, the
 * non-enumerable spelling of `Cls.prototype[name] = fn` for a generator whose
 * Ruby methods are private (`date_helper.rb:867-876`).
 */
function definePropertyValueCall(
  expr: ts.Expression,
  nameVar: string,
): { target: ts.Expression; value: ts.Expression } | null {
  if (!ts.isCallExpression(expr) || !ts.isPropertyAccessExpression(expr.expression)) return null;
  const pa = expr.expression;
  if (!ts.isIdentifier(pa.expression) || pa.expression.text !== "Object") return null;
  if (pa.name.text !== "defineProperty" || expr.arguments.length < 3) return null;
  const [target, propName, descriptor] = expr.arguments;
  if (!ts.isIdentifier(propName) || propName.text !== nameVar) return null;
  if (!ts.isObjectLiteralExpression(descriptor)) return null;
  const value = definePropertyValue(descriptor);
  return value === null ? null : { target, value };
}

/** The `get` / `set` initializers of an `Object.defineProperty` descriptor. */
function definePropertyAccessors(descriptor: ts.ObjectLiteralExpression): {
  get: ts.Expression | ts.MethodDeclaration | null;
  set: ts.Expression | ts.MethodDeclaration | null;
} {
  let getter: ts.Expression | ts.MethodDeclaration | null = null;
  let setter: ts.Expression | ts.MethodDeclaration | null = null;
  for (const p of descriptor.properties) {
    if (!ts.isPropertyAssignment(p) && !ts.isMethodDeclaration(p)) continue;
    if (!ts.isIdentifier(p.name)) continue;
    const key = p.name.text;
    if (key !== "get" && key !== "set") continue;
    const value = ts.isPropertyAssignment(p) ? p.initializer : p;
    if (key === "get") getter = value;
    else setter = value;
  }
  return { get: getter, set: setter };
}

/** The parameters of a descriptor's `set` half, `this` included (arity.ts drops it). */
function setterParams(set: ts.Expression | ts.MethodDeclaration): ParamInfo[] {
  const node = set as ts.Node;
  if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node)) {
    return extractParameters(node.parameters);
  }
  return [];
}

/** An `Object.defineProperty(<target>, name, { get, … })` call, destructured. */
function findDefinePropertyAccessorCall(call: ts.CallExpression): {
  nameExpr: ts.Expression;
  target: ts.Expression;
  descriptor: ts.ObjectLiteralExpression;
} | null {
  if (!ts.isPropertyAccessExpression(call.expression)) return null;
  const pa = call.expression;
  if (!ts.isIdentifier(pa.expression) || pa.expression.text !== "Object") return null;
  if (!ts.isIdentifier(pa.name) || pa.name.text !== "defineProperty") return null;
  if (call.arguments.length < 3) return null;
  const [target, nameExpr, descriptor] = call.arguments;
  if (!ts.isObjectLiteralExpression(descriptor)) return null;
  if (definePropertyAccessors(descriptor).get === null) return null;
  return { nameExpr, target, descriptor };
}

/** Push the reader — and, for a `get`/`set` pair, the writer — of a generated accessor. */
function pushGeneratedAccessor(
  members: MethodInfo[],
  file: string,
  name: string,
  line: number,
  writerParams: ParamInfo[] | null,
  noRailsEquivalent?: string,
): void {
  if (!members.some((m) => m.name === name && m.writer !== true)) {
    members.push({
      name,
      visibility: "public",
      params: [],
      line,
      file,
      ...(noRailsEquivalent !== undefined && { noRailsEquivalent }),
    });
  }
  if (writerParams === null) return;
  if (members.some((m) => m.name === name && m.writer === true)) return;
  members.push({
    name,
    visibility: "public",
    params: writerParams,
    line,
    file,
    writer: true,
    ...(noRailsEquivalent !== undefined && { noRailsEquivalent }),
  });
}

/**
 * Where a generated accessor is credited: the host class when the generator
 * sits in the host's own file, else the file the generator sits in. Ruby's
 * `Relation::VALUE_METHODS.each` runs in `module QueryMethods`
 * (`activerecord/lib/active_record/relation/query_methods.rb:162-183`), so the
 * accessors are `QueryMethods` members that `Relation` reaches through
 * `include`, and the trails loop in relation/query-methods.ts is their body.
 */
function generatedAccessorMembers(
  node: ts.Node,
  host: PrototypeHost,
  info: PackageInfo,
  srcDir: string,
): { members: MethodInfo[]; file: string } {
  const file = path.relative(srcDir, node.getSourceFile().fileName).replace(/\\/g, "/");
  if (file === host.classInfo.file) return { members: host.classInfo.instanceMethods, file };
  return { members: ((info.fileFunctions ??= {})[file] ??= []), file };
}

/**
 * The property name a generated accessor takes for one value of the loop
 * variable: the loop variable itself, or a local assigned from an `if` chain
 * whose conditions are `<list>.includes(<var>)` and whose arms assign
 * `` `${var}Suffix` `` — the port of Rails' `#{name}_values` / `#{name}_value`
 * / `#{name}_clause` split (`query_methods.rb:162-186`). Anything else is null,
 * and the caller credits nothing.
 */
function evaluateGeneratedName(
  nameExpr: ts.Expression,
  nameVar: string,
  statements: readonly ts.Statement[],
  value: string,
  checker: ts.TypeChecker,
  ownerClass: ts.ClassDeclaration,
): string | null {
  if (ts.isStringLiteral(nameExpr)) return nameExpr.text;
  if (!ts.isIdentifier(nameExpr)) return null;
  if (nameExpr.text === nameVar) return value;

  const chain = statements.find(
    (s): s is ts.IfStatement =>
      ts.isIfStatement(s) && assignedExpression(s.thenStatement, nameExpr.text) !== null,
  );
  if (chain === undefined) return null;

  let stmt: ts.Statement | undefined = chain;
  for (;;) {
    if (stmt === undefined) return null;
    if (!ts.isIfStatement(stmt)) {
      return armName(assignedExpression(stmt, nameExpr.text), nameVar, value);
    }
    const list = includesMembershipList(stmt.expression, nameVar, checker, ownerClass);
    if (list === null) return null;
    if (list.includes(value)) {
      return armName(assignedExpression(stmt.thenStatement, nameExpr.text), nameVar, value);
    }
    stmt = stmt.elseStatement;
  }
}

/** The expression a statement (or single-statement block) assigns to `target`. */
function assignedExpression(stmt: ts.Statement | undefined, target: string): ts.Expression | null {
  if (stmt === undefined) return null;
  const candidates = ts.isBlock(stmt) ? stmt.statements : [stmt];
  for (const s of candidates) {
    if (!ts.isExpressionStatement(s)) continue;
    const expr = s.expression;
    if (!ts.isBinaryExpression(expr)) continue;
    if (expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) continue;
    if (!ts.isIdentifier(expr.left) || expr.left.text !== target) continue;
    return expr.right;
  }
  return null;
}

/** `` `${var}Suffix` `` or a plain string literal, evaluated for one loop value. */
function armName(expr: ts.Expression | null, nameVar: string, value: string): string | null {
  if (expr === null) return null;
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text;
  if (!ts.isTemplateExpression(expr)) return null;
  if (expr.head.text !== "" || expr.templateSpans.length !== 1) return null;
  const span = expr.templateSpans[0];
  if (!ts.isIdentifier(span.expression) || span.expression.text !== nameVar) return null;
  return value + span.literal.text;
}

/** The list behind a `<list>.includes(<nameVar>)` condition, or null. */
function includesMembershipList(
  cond: ts.Expression,
  nameVar: string,
  checker: ts.TypeChecker,
  ownerClass: ts.ClassDeclaration,
): string[] | null {
  if (!ts.isCallExpression(cond)) return null;
  if (!ts.isPropertyAccessExpression(cond.expression)) return null;
  if (!ts.isIdentifier(cond.expression.name) || cond.expression.name.text !== "includes") {
    return null;
  }
  const arg = cond.arguments[0];
  if (arg === undefined || !ts.isIdentifier(arg) || arg.text !== nameVar) return null;
  return resolveStringLiteralList(cond.expression.expression, checker, ownerClass);
}

/**
 * The trails port of Ruby's `Relation::VALUE_METHODS` accessor generator
 * (`activerecord/lib/active_record/relation/query_methods.rb:162-186`) — a loop
 * installing `Object.defineProperty(<host>.prototype, methodName, { get, set })`.
 * Credits each reader, plus its writer when the descriptor carries a `set`
 * half, the pair Ruby's `def name` / `def name=(value)` produces.
 */
function extractDefinePropertyAccessorForOf(
  node: ts.ForOfStatement,
  info: PackageInfo,
  checker: ts.TypeChecker,
  srcDir: string,
  program: ts.Program,
): void {
  const nameVar = forOfElementName(node);
  if (nameVar === null) return;

  const statements = loopBodyStatements(node);
  let call: ReturnType<typeof findDefinePropertyAccessorCall> = null;
  for (const stmt of statements) {
    if (!ts.isExpressionStatement(stmt)) continue;
    if (!ts.isCallExpression(stmt.expression)) continue;
    call = findDefinePropertyAccessorCall(stmt.expression);
    if (call) break;
  }
  if (!call) return;

  const set = definePropertyAccessors(call.descriptor).set;
  const writerParams = set === null ? null : setterParams(set);
  const line = node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;

  for (const host of resolvePrototypeHosts(call.target, info, checker, srcDir, program)) {
    const values = resolveStringLiteralList(node.expression, checker, host.decl);
    if (values === null) continue;
    const names: string[] = [];
    for (const value of values) {
      const name = evaluateGeneratedName(
        call.nameExpr,
        nameVar,
        statements,
        value,
        checker,
        host.decl,
      );
      if (name === null) break;
      names.push(name);
    }
    if (names.length !== values.length) continue;
    const { members, file } = generatedAccessorMembers(node, host, info, srcDir);
    for (const name of names) pushGeneratedAccessor(members, file, name, line, writerParams);
  }
}

/**
 * A single literal-named `Object.defineProperty(<host>.prototype, "name",
 * { get, set })` — the port of Rails' `alias extensions extending_values`
 * (`query_methods.rb:185`), which sits beside the loop rather than inside it.
 */
function extractDefinePropertyAccessorDirect(
  expr: ts.Expression,
  info: PackageInfo,
  checker: ts.TypeChecker,
  srcDir: string,
  program: ts.Program,
): void {
  if (!ts.isCallExpression(expr)) return;
  const call = findDefinePropertyAccessorCall(expr);
  if (!call || !ts.isStringLiteral(call.nameExpr)) return;
  const set = definePropertyAccessors(call.descriptor).set;
  const writerParams = set === null ? null : setterParams(set);
  const line = expr.getSourceFile().getLineAndCharacterOfPosition(expr.getStart()).line + 1;
  const receipt = ts.isExpressionStatement(expr.parent)
    ? noRailsEquivalentReason(expr.parent)
    : undefined;
  for (const host of resolvePrototypeHosts(call.target, info, checker, srcDir, program)) {
    const { members, file } = generatedAccessorMembers(expr, host, info, srcDir);
    pushGeneratedAccessor(members, file, call.nameExpr.text, line, writerParams, receipt);
  }
  if (isNamespaceSeat(call.target, checker) && ts.isSourceFile(expr.parent.parent)) {
    const file = path.relative(srcDir, expr.getSourceFile().fileName).replace(/\\/g, "/");
    const members = ((info.fileFunctions ??= {})[file] ??= []);
    pushGeneratedAccessor(members, file, call.nameExpr.text, line, writerParams, receipt);
  }
}

/**
 * A namespace object's member, `ActiveSupport.Cache`: a property-access chain
 * rooted at a `const` initialized with an object literal. An accessor seated
 * on one at a file's top level is the Ruby module's singleton `attr_accessor`
 * (`activesupport/lib/active_support/cache.rb:55-58`), credited beside the
 * file's module functions.
 */
function isNamespaceSeat(expr: ts.Expression, checker: ts.TypeChecker): boolean {
  let e = unwrapTsExpression(expr);
  if (!ts.isPropertyAccessExpression(e) || e.name.text === "prototype") return false;
  while (ts.isPropertyAccessExpression(e)) e = unwrapTsExpression(e.expression);
  if (!ts.isIdentifier(e)) return false;
  const decl = resolvedDeclaration(e, checker);
  return decl !== null && isObjectLiteralConst(decl);
}

function isObjectLiteralConst(decl: ts.Declaration): boolean {
  if (!ts.isVariableDeclaration(decl) || !decl.initializer) return false;
  let init: ts.Expression = decl.initializer;
  while (
    ts.isAsExpression(init) ||
    ts.isSatisfiesExpression(init) ||
    ts.isParenthesizedExpression(init)
  ) {
    init = init.expression;
  }
  return ts.isObjectLiteralExpression(init);
}

/**
 * Resolve a relative module specifier (e.g. "./migration-errors.js")
 * against a file's relative path. Returns the resolved file's path
 * in the same POSIX-normalized form used as PackageInfo keys, or
 * null if the specifier doesn't target a local file. Caller must
 * already have POSIX-normalized `fromRel`.
 */
/**
 * Extract file-local (non-exported) function helpers from a top-level
 * statement. These map to Rails private methods under the project's
 * mixin convention (docs/porting/modules.md): file-local helpers next to the class
 * that owns the Rails port. Returns one MethodInfo per helper found,
 * each tagged `internal: true` so `--privates` mode picks them up and
 * public mode filters them out.
 *
 * Handles two shapes:
 *   - `function helper(...) {}`
 *   - `const helper = (...) => {}` / `const helper = function (...) {}`
 *
 * Helpers whose body is just `throw new NotImplementedError(...)` are
 * skipped: they satisfy parity:api's name match but contribute no
 * behavior, and Rails reserves NotImplementedError for abstract methods
 * subclasses must override — they should not inflate the privates score.
 *
 * Caller must already have ensured `node` is not exported.
 */
/**
 * Params of the function an identifier / property-access reference points at,
 * or null when the expression isn't callable. Mirrors the alias resolution the
 * named-export path does for `export { foo }` so that a binding like
 * `readonlyAttribute: isReadonlyAttribute` reports the target's real arity
 * instead of an empty list. Returns `[]` for a callable with no reachable
 * declaration (a synthesized/ambient signature), which is what the pre-alias
 * behavior recorded.
 */
export function paramsOfCallableRef(
  expr: ts.Expression,
  checker: ts.TypeChecker,
): ParamInfo[] | null {
  const signatures = checker.getTypeAtLocation(expr).getCallSignatures();
  if (signatures.length === 0) return null;
  return paramsOfSignatures(signatures);
}

function widestMethodParams(prop: ts.Symbol): ParamInfo[] | undefined {
  const overloads = (prop.declarations ?? []).filter(ts.isMethodDeclaration);
  if (overloads.length === 0) return undefined;
  return extractParameters(
    overloads.reduce((a, b) => (b.parameters.length > a.parameters.length ? b : a)).parameters,
  );
}

/**
 * Params of the widest of a callable's signatures. An overloaded target exposes
 * one signature per overload; taking the widest makes the recorded arity span
 * every call it admits rather than silently truncating to whichever overload
 * was declared first. `[]` for a signature with no reachable declaration.
 */
function paramsOfSignatures(signatures: readonly ts.Signature[]): ParamInfo[] {
  const widest = signatures.reduce((a, b) => (b.parameters.length > a.parameters.length ? b : a));
  const decl = widest.declaration;
  return decl && ts.isFunctionLike(decl) ? extractParameters(decl.parameters) : [];
}

/**
 * The Ruby calls a declaration's leading JSDoc tags as deliberately not made
 * (`@missingRailsCall <call> — <reason>`), or undefined when it carries none.
 *
 * Read from the RAW comment text through the shared `suppressedCallsIn` parser
 * rather than `ts.getJSDocTags`, so the tag means exactly what parity:api:build and
 * parity:api:reasons already mean by it — including the empty-reason contract (a bare
 * tag throws here too) and the continuation rules that keep a Ruby ivar in the
 * reason prose from re-parsing as a tag boundary.
 *
 * Called from every extraction path that records a `calls` array: class
 * members (methods, constructor, accessors), object-literal members, top-level
 * `export function` declarations, and the named-export-list path — where a
 * RENAMED alias (`export { foo as bar }`) is its own surface entry and so
 * reads a tag written on the specifier, exactly as `noRailsEquivalentReason`
 * does. The paths that record no call-set (namespace and interface members,
 * the mixin pseudo-module's constructor) need no wiring: `checkCalls` skips a
 * pair with no TS call-set, so a call there is never flagged, never tagged by
 * parity:api:build, and has nothing to suppress.
 *
 * `fileHasMissingRailsCallTag` is declared with the imports, not next to this
 * function: a worker thread runs the whole extraction from the
 * `!isMainThread` block during module evaluation, so a `const` declared
 * further down the file is still in its temporal dead zone when this runs.
 */
export function missingRailsCallTags(node: ts.Node): string[] | undefined {
  return taggedCallsOn(node, MISSING_RAILS_CALL_TAG, fileHasMissingRailsCallTag, suppressedCallsIn);
}

/**
 * The Ruby calls a declaration's JSDoc tags as deliberately made with a
 * different argument list (`@missingRailsArgs <call> — <reason>`, RFC 0099), or
 * undefined when it carries none. The call-ARGUMENT twin of
 * {@link missingRailsCallTags}, read the same way and recorded at the same
 * extraction sites; compare.ts's `checkCallArgs` is what makes it load-bearing.
 */
export function missingRailsArgsTags(node: ts.Node): string[] | undefined {
  return taggedCallsOn(
    node,
    MISSING_RAILS_ARGS_TAG,
    fileHasMissingRailsArgsTag,
    suppressedArgCallsIn,
  );
}

/**
 * The Ruby identifiers a declaration's JSDoc receipts as a permanent `naming`
 * row (`@missingRailsName <identifier> — PERMANENT`, RFC 0153), or undefined.
 * compare.ts attaches them to the declaration's naming rows; lint-call-args.ts
 * is what makes them load-bearing.
 */
export function missingRailsNameTags(node: ts.Node): string[] | undefined {
  return taggedCallsOn(node, MISSING_RAILS_NAME_TAG, fileHasMissingRailsNameTag, suppressedNamesIn);
}

/**
 * The skeleton tokens a declaration's JSDoc receipts as arms or calls its body
 * adds to Rails' (`@inventedArm <token> — PERMANENT`), or undefined. compare.ts
 * carries them onto the pair's skeleton row; report-arms.ts and
 * lint-arm-throws.ts are what make them load-bearing.
 */
export function inventedArmTags(node: ts.Node): string[] | undefined {
  return taggedCallsOn(node, INVENTED_ARM_TAG, fileHasInventedArmTag, inventedArmsIn);
}

/**
 * The error classes a declaration's JSDoc receipts as raises its body makes
 * differently (`@missingRailsRaise <ErrorClass> — PERMANENT`), or undefined.
 * compare.ts carries them onto the pair's skeleton row for lint-raise-messages.ts.
 */
export function missingRailsRaiseTags(node: ts.Node): string[] | undefined {
  return taggedCallsOn(node, MISSING_RAILS_RAISE_TAG, fileHasMissingRailsRaiseTag, missingRaisesIn);
}

/**
 * The Ruby bodies a constructor's or method's JSDoc names as inlined into it
 * (`@inlinedFrom Module#method <citation>`, RFC 0188 / RFC 0197), in written
 * order, or undefined. compare.ts joins them to the member's Rails call set.
 */
export function inlinedFromTags(node: ts.Node): InlinedFrom[] | undefined {
  const tags = taggedCommentOf(node, INLINED_FROM_TAG, fileHasInlinedFromTag, inlinedFromIn);
  if (tags === undefined || tags.length === 0) return undefined;
  if (!ts.isConstructorDeclaration(node)) return tags;
  const guards = includedGuardsOf(node);
  return tags.map((tag) =>
    guards.some((guard) => guardNames(guard, tag)) ? { ...tag, guarded: true as const } : tag,
  );
}

/** A module a constructor's include guard tests, as {@link includedGuardsOf} reads it. */
interface IncludedGuard {
  /** The guard argument's name segments (`Attributes`, `Encryption.EncryptedFixtures`). */
  path: string[];
  /** The package the argument's import resolves to, where it is an imported binding. */
  pkg?: string;
}

/** Whether `guard` names the Ruby module `tag` cites, namespace and package included. */
function guardNames(guard: IncludedGuard, tag: InlinedFrom): boolean {
  const rubyPath = tag.module.split("::");
  if (guard.path.length > rubyPath.length) return false;
  const tail = rubyPath.slice(rubyPath.length - guard.path.length);
  if (tail.some((segment, i) => segment !== guard.path[i])) return false;
  if (guard.path.length > 1 && guard.path.length === rubyPath.length) return true;
  return guard.pkg === undefined || guard.pkg === tag.file.split("/")[0];
}

/**
 * The modules a constructor's top-level include guards test (docs/porting/modules.md, "A
 * module installed at run time is inlined behind a guard"): an
 * `if (isModuleIncluded(new.target, Mod))`, or an `if (pred(klass))` whose
 * `klass` is `new.target` and whose same-file `pred` answers
 * `isModuleIncluded(<its parameter>, Mod)` (a cached predicate). Either may
 * be any operand of an `&&` chain, as where `Mod` is read off `TopLevel` and
 * may be unset.
 */
function includedGuardsOf(ctor: ts.ConstructorDeclaration): IncludedGuard[] {
  const sf = ctor.getSourceFile();
  const isNewTarget = (e: ts.Expression) => ts.isMetaProperty(e) && e.name.text === "target";
  const newTargetLocals = new Set<string>();
  for (const stmt of ctor.body?.statements ?? []) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.initializer && isNewTarget(decl.initializer)) {
        newTargetLocals.add(decl.name.text);
      }
    }
  }
  const isTarget = (e: ts.Expression) =>
    isNewTarget(e) || (ts.isIdentifier(e) && newTargetLocals.has(e.text));
  const testedBy = (call: ts.CallExpression, target: (e: ts.Expression) => boolean) =>
    ts.isIdentifier(call.expression) &&
    call.expression.text === "isModuleIncluded" &&
    call.arguments.length === 2 &&
    target(call.arguments[0])
      ? call.arguments[1]
      : undefined;
  const predicateModule = (name: string): ts.Expression | undefined => {
    for (const stmt of sf.statements) {
      if (!ts.isFunctionDeclaration(stmt) || stmt.name?.text !== name) continue;
      const param = stmt.parameters[0]?.name;
      if (param === undefined || !ts.isIdentifier(param)) return undefined;
      let found: ts.Expression | undefined;
      const visit = (n: ts.Node) => {
        if (found === undefined && ts.isCallExpression(n)) {
          found = testedBy(n, (e) => ts.isIdentifier(e) && e.text === param.text);
        }
        if (found === undefined) ts.forEachChild(n, visit);
      };
      if (stmt.body) visit(stmt.body);
      return found;
    }
    return undefined;
  };
  const guards: IncludedGuard[] = [];
  for (const stmt of ctor.body?.statements ?? []) {
    if (!ts.isIfStatement(stmt)) continue;
    const operands: ts.Expression[] = [];
    const flatten = (e: ts.Expression): void => {
      if (
        ts.isBinaryExpression(e) &&
        e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
      ) {
        flatten(e.left);
        flatten(e.right);
      } else operands.push(e);
    };
    flatten(stmt.expression);
    const mod = operands
      .filter(ts.isCallExpression)
      .map(
        (call) =>
          testedBy(call, isTarget) ??
          (ts.isIdentifier(call.expression) &&
          call.arguments.length === 1 &&
          isTarget(call.arguments[0])
            ? predicateModule(call.expression.text)
            : undefined),
      )
      .find((found) => found !== undefined);
    if (mod === undefined) continue;
    let unwrapped = mod;
    while (ts.isAsExpression(unwrapped) || ts.isNonNullExpression(unwrapped)) {
      unwrapped = unwrapped.expression;
    }
    const path = unwrapped
      .getText(sf)
      .replace(/^TopLevel\??\./, "")
      .replace(/\?/g, "")
      .split(".");
    guards.push({ path, ...importedPackage(sf, path[0]) });
  }
  return guards;
}

/** The package an imported binding's specifier names: its own for a relative one. */
function importedPackage(sf: ts.SourceFile, binding: string): { pkg?: string } {
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const bindings = stmt.importClause?.namedBindings;
    const names = [
      stmt.importClause?.name?.text,
      ...(bindings && ts.isNamedImports(bindings)
        ? bindings.elements.map((e) => e.name.text)
        : bindings
          ? [bindings.name.text]
          : []),
    ];
    if (!names.includes(binding)) continue;
    const spec = stmt.moduleSpecifier.text;
    const pkg = spec.startsWith(".")
      ? /(?:^|\/)packages\/([^/]+)\//.exec(sf.fileName)?.[1]
      : /^@blazetrails\/([^/]+)/.exec(spec)?.[1];
    return pkg === undefined ? {} : { pkg };
  }
  return {};
}

/**
 * The reasons behind {@link missingRailsCallTags}' suppressions, keyed by Ruby
 * call — the artifact half of the permanence report (RFC 0099): a receipt's
 * `PERMANENT` / `CONVERGEABLE` claim is only separable downstream if the reason
 * that makes it travels with the suppression.
 */
export function missingRailsCallTagReasons(node: ts.Node): Record<string, string> | undefined {
  return taggedReasonsOn(
    node,
    MISSING_RAILS_CALL_TAG,
    fileHasMissingRailsCallTag,
    suppressedCallReasonsIn,
  );
}

/** The call-ARGUMENT twin of {@link missingRailsCallTagReasons}. */
export function missingRailsArgsTagReasons(node: ts.Node): Record<string, string> | undefined {
  return taggedReasonsOn(
    node,
    MISSING_RAILS_ARGS_TAG,
    fileHasMissingRailsArgsTag,
    suppressedArgReasonsIn,
  );
}

/** The shared read: the last leading `/** ... *\/` comment, parsed by the
 *  family's parser, with a per-file fast path off the tag's raw text. */
function taggedCallsOn(
  node: ts.Node,
  tag: string,
  seen: WeakMap<ts.SourceFile, boolean>,
  parse: (comment: string, origin: { fileName: string; startLine: number }) => string[],
): string[] | undefined {
  const calls = taggedCommentOf(node, tag, seen, parse);
  return calls !== undefined && calls.length > 0 ? calls : undefined;
}

/** {@link taggedCallsOn} for the call → reason map; empty means untagged. */
function taggedReasonsOn(
  node: ts.Node,
  tag: string,
  seen: WeakMap<ts.SourceFile, boolean>,
  parse: (
    comment: string,
    origin: { fileName: string; startLine: number },
  ) => Record<string, string>,
): Record<string, string> | undefined {
  const reasons = taggedCommentOf(node, tag, seen, parse);
  return reasons !== undefined && Object.keys(reasons).length > 0 ? reasons : undefined;
}

/** Find the declaration's tag-bearing JSDoc and hand it to `parse`. */
function taggedCommentOf<T>(
  node: ts.Node,
  tag: string,
  seen: WeakMap<ts.SourceFile, boolean>,
  parse: (comment: string, origin: { fileName: string; startLine: number }) => T,
): T | undefined {
  const sf = node.getSourceFile();
  let present = seen.get(sf);
  if (present === undefined) {
    present = sf.text.includes(tag);
    seen.set(sf, present);
  }
  if (!present) return undefined;
  const ranges = ts.getLeadingCommentRanges(sf.text, node.getFullStart()) ?? [];
  const range = ranges.filter((r) => sf.text.slice(r.pos, r.pos + 3) === "/**").at(-1);
  if (!range) return undefined;
  const comment = sf.text.slice(range.pos, range.end);
  if (!comment.includes(tag)) return undefined;
  return parse(comment, {
    fileName: sf.fileName,
    startLine: sf.getLineAndCharacterOfPosition(range.pos).line + 1,
  });
}

/**
 * True when a declaration's leading JSDoc carries an `@internal` tag. An
 * exported top-level function has no `private`/`protected` modifier to carry
 * the "wiring seam, not Rails-facing surface" signal (CONTRIBUTING.md), so
 * the tag is its only marker; consumers filter on `internal: true`.
 */
export function hasInternalJsDocTag(node: ts.Node): boolean {
  return ts
    .getJSDocTags(node)
    .some((tag) => tag.tagName.text === "internal" && isLineLeadingJsDocTag(tag));
}

/**
 * Whether a declaration's `@internal` JSDoc tag confers `internal: true`.
 *
 * `@internal` keeps its TypeDoc meaning, but a declaration that ALSO carries
 * `@noRailsEquivalent` has a receipt for being extra surface, and RFC 0121
 * makes that receipt win: the member re-enters the measured surface so
 * `parity:api:extra` scores it `Allowed` (PERMANENT / CONVERGEABLE) instead of
 * dropping it unmeasured. Only the JSDoc tag yields — a real TS
 * `private`/`protected` modifier or a `#` identifier still confers `internal`
 * unconditionally, and every call site keeps that half of the disjunction.
 *
 * A FILE-level receipt wins the same way. It is the one receipt a file whose
 * every name is extra can carry once (RFC 0072), and the only form that reaches
 * the synthesized container name the extractor mints from the file path, so
 * requiring a second per-declaration copy beside it is the duplication the
 * file-level form exists to remove — the same reading
 * `blazetrails/unbacked-internal-needs-receipt` already takes.
 */
export function internalJsDocTagApplies(node: ts.Node): boolean {
  if (!hasInternalJsDocTag(node)) return false;
  if (noRailsEquivalentReason(node) !== undefined) return false;
  const sourceFile = node.getSourceFile();
  let fileReceipt = fileLevelReceipts.get(sourceFile);
  if (fileReceipt === undefined) {
    fileReceipt = fileLevelNoRailsEquivalentReason(sourceFile) !== undefined;
    fileLevelReceipts.set(sourceFile, fileReceipt);
  }
  return !fileReceipt;
}

/**
 * Reason prose of a declaration's `@noRailsEquivalent` tag, or undefined when
 * the tag is absent. Unlike `@internal` (which removes the method from the
 * compared surface), this tag keeps the method counted and justifies it as
 * deliberate trails-only surface — extra-surface.ts reports it as allowlisted.
 * Read on members, statements and properties, and on class / interface /
 * namespace declarations (where it lands on `ClassInfo.noRailsEquivalent`) —
 * the latter is the only inline form available to an extra whose declaration
 * is the extra name itself, and on an `interface` it covers the members too
 * (see `collectTaggedEntries` in extra-surface.ts).
 * Continuation lines belong to the tag and are joined into one line; the prose
 * is otherwise preserved verbatim. An empty reason is a hard error: the tag is
 * the only thing standing between a name and the extra-surface count, so an
 * unjustified one would suppress drift with no argument for it (RFC 0080).
 * The family's empty-reason contract (shared with `@missingRailsCall`) is
 * stated in the tasks repo's archive/trails-docs/infrastructure/api-build-stub-generation-plan.md.
 */
/**
 * Ruby module-body visibility, read off `defineModule(pub, prot, priv)`
 * (`packages/ruby-compat/lib/include.ts`) — the single declaration site for a
 * mixin member's visibility, and the one syntactic shape this can key on.
 *
 * A member of `QueryMethodsPrivateInstanceMethods` is `private` in Rails
 * (`relation/query_methods.rb:1677`), but the TS port has to export it as an
 * ordinary top-level function so the section object can reference it — so it
 * extracted as `visibility: "public"` and `internal: false`, and every reader
 * of the manifest counted a Rails-private helper as public surface. The
 * `@internal` JSDoc tag `blazetrails/rails-private-jsdoc` requires is
 * documentary; a comment is not something the extractor reads for visibility.
 *
 * A section is read as its object literal — written inline, or, as both live
 * call sites spell it, a same-file `const QueryMethodsPrivateInstanceMethods =
 * {...}`; `defineModule(pub, undefined, priv)` (`spawn-methods.ts:78`) declines
 * a section rather than passing an empty one. An entry may be shorthand, a
 * renamed `key: fn`, or an ALIAS such as
 * `buildHavingClause: buildWhereClause` (`query_methods.rb:1654`) — an alias
 * stamps the function it REFERENCES, which is the entry the manifest carries.
 * A member written inline (`{ priv() {} }`) declares no top-level function and
 * so has nothing to stamp.
 *
 * Same-file only, matching the section objects' own contract: they can only
 * name what the file declares.
 */
function collectModuleSectionVisibility(
  sourceFile: ts.SourceFile,
): Map<string, "protected" | "private"> {
  const out = new Map<string, "protected" | "private">();

  const topLevelFunctions = new Set<string>();
  ts.forEachChild(sourceFile, (node) => {
    if (ts.isFunctionDeclaration(node) && node.name) topLevelFunctions.add(node.name.text);
    if (ts.isVariableStatement(node)) {
      for (const d of node.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) topLevelFunctions.add(d.name.text);
      }
    }
  });

  const unwrap = (e: ts.Expression): ts.Expression =>
    ts.isAsExpression(e) || ts.isParenthesizedExpression(e) || ts.isSatisfiesExpression(e)
      ? unwrap(e.expression)
      : e;

  const sectionObject = (arg: ts.Expression | undefined): ts.ObjectLiteralExpression | null => {
    if (!arg) return null;
    const e = unwrap(arg);
    if (ts.isObjectLiteralExpression(e)) return e;
    if (!ts.isIdentifier(e)) return null;
    let found: ts.ObjectLiteralExpression | null = null;
    ts.forEachChild(sourceFile, (node) => {
      if (!ts.isVariableStatement(node)) return;
      for (const d of node.declarationList.declarations) {
        if (!ts.isIdentifier(d.name) || d.name.text !== e.text || !d.initializer) continue;
        const init = unwrap(d.initializer);
        if (ts.isObjectLiteralExpression(init)) found = init;
      }
    });
    return found;
  };

  const record = (arg: ts.Expression | undefined, visibility: "protected" | "private"): void => {
    if (!arg) return;
    const e = unwrap(arg);
    if (ts.isIdentifier(e) && e.text === "undefined") return;
    const object = sectionObject(arg);
    if (object === null) throw new Error(unresolvedSectionMessage(arg, visibility));
    for (const prop of object.properties) {
      let name: string;
      if (ts.isShorthandPropertyAssignment(prop)) {
        name = prop.name.text;
      } else if (ts.isPropertyAssignment(prop)) {
        const init = unwrap(prop.initializer);
        if (!ts.isIdentifier(init)) continue;
        name = init.text;
      } else {
        continue;
      }
      if (!topLevelFunctions.has(name)) {
        throw new Error(unresolvedSectionMessage(prop, visibility));
      }
      out.set(name, visibility);
    }
  };

  ts.forEachChild(sourceFile, function visit(node: ts.Node): void {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "defineModule"
    ) {
      record(node.arguments[1], "protected");
      record(node.arguments[2], "private");
    }
    ts.forEachChild(node, visit);
  });

  return out;
}

function collectPublicSeats(sourceFile: ts.SourceFile): Set<string> {
  const seats = new Set<string>();
  const read = (value: ts.Expression | undefined): void => {
    if (value === undefined) return;
    const e = unwrapAssertions(value);
    if (isDefineModuleCall(e)) return read(e.arguments[0]);
    if (!ts.isObjectLiteralExpression(e)) return;
    for (const prop of e.properties) {
      if (ts.isShorthandPropertyAssignment(prop)) seats.add(prop.name.text);
      else if (ts.isPropertyAssignment(prop)) {
        const init = unwrapAssertions(prop.initializer);
        if (ts.isIdentifier(init)) seats.add(init.text);
      }
    }
  };
  for (const node of sourceFile.statements)
    if (ts.isVariableStatement(node))
      for (const d of node.declarationList.declarations)
        if (/^[A-Z]\w*[a-z]/.test(d.name.getText())) read(d.initializer);
  for (const name of collectModuleSectionVisibility(sourceFile).keys()) seats.delete(name);
  return seats;
}

/** A `defineModule` section entry that names nothing this file declares — a
 *  hole in the stamp, so it is reported rather than silently left public. */
function unresolvedSectionMessage(node: ts.Node, visibility: string): string {
  const sf = node.getSourceFile();
  const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  return (
    `defineModule ${visibility} section entry does not resolve to a same-file ` +
    `top-level function: ${sf.fileName}:${line}`
  );
}

export function noRailsEquivalentReason(node: ts.Node): string | undefined {
  for (const tag of ts.getJSDocTags(node)) {
    if (tag.tagName.text !== "noRailsEquivalent" || !isLineLeadingJsDocTag(tag)) continue;
    const reason = (ts.getTextOfJSDocComment(tag.comment) ?? "").replace(/\s+/g, " ").trim();
    if (reason === "") {
      const sf = node.getSourceFile();
      const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      throw new Error(
        `@noRailsEquivalent needs a reason: ${sf.fileName}:${line} — ` +
          "state why this surface has no Rails counterpart.",
      );
    }
    const sf = node.getSourceFile();
    const line = sf.getLineAndCharacterOfPosition(tag.getStart()).line + 1;
    if (!hasConvergeableStoryId(reason)) {
      throw new Error(
        `@noRailsEquivalent CONVERGEABLE needs a story id: ${sf.fileName}:${line} — ` +
          "write `CONVERGEABLE <story-id>` with the bare kebab-case id of the story " +
          "that removes this surface, or `PERMANENT` if nothing ever will.",
      );
    }
    const proseTag = proseTagAfter(tag);
    if (proseTag !== undefined) {
      throw new Error(
        `@noRailsEquivalent reason is truncated by a bare \`@${proseTag.name}\` in its ` +
          `prose: ${sf.fileName}:${line} — TypeScript parses it as a real JSDoc tag, ` +
          "so the reason is cut short and the declaration can drop out of the " +
          "compared surface entirely. Reword the prose to avoid the tag form" +
          (proseTag.lineLeading
            ? `, or — if the \`@${proseTag.name}\` is deliberate — move it above ` +
              "`@noRailsEquivalent`, which every deliberate tag of its kind must precede."
            : "."),
      );
    }
    const receipt = NAMES_ITS_MRI_SOURCE.test(sf.fileName)
      ? reason.replace(/^PERMANENT\b.*/, "PERMANENT")
      : reason;
    const defect = receiptDefect(
      receipt.replace(/\bMOVED-BY-SHORT-NAME:\s*[\w$]+(?:,\s*[\w$]+)*/, ""),
    );
    if (defect !== null) {
      throw new Error(
        `@noRailsEquivalent is malformed: ${sf.fileName}:${line} — ${defect}. ${RECEIPT_SHAPES}.`,
      );
    }
    return receipt;
  }
  return undefined;
}

/**
 * False only for a `CONVERGEABLE` reason whose next token is not a story id
 * (bare kebab-case, no RFC prefix). The shape is checked, not the story's
 * existence, which needs the tasks checkout (RFC 0120).
 */
export function hasConvergeableStoryId(reason: string): boolean {
  const claim = /^CONVERGEABLE\b\s*(\S*)/.exec(reason);
  return claim === null || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(claim[1]);
}

/**
 * Reason prose of a FILE-level `@noRailsEquivalent` tag, or undefined when the
 * file carries none.
 *
 * The declaration-level tag answers "this NAME has no Rails counterpart". Some
 * whole files are in that position — `better-sqlite3-adapter.ts` exists because
 * the JS ecosystem has several interchangeable SQLite clients where Ruby binds
 * one gem — and writing the same reason on every declaration in them is pure
 * repetition (RFC 0072). The file-level form states it once.
 *
 * Two placements carry it, and both are ones TypeScript does NOT bind to a
 * declaration:
 *
 *   - a block above the IMPORTS, which TypeScript binds to that first import; and
 *   - a DETACHED block — one separated from whatever follows it by a blank line
 *     — which TypeScript binds to nothing at all.
 *
 * The invariant both preserve is the same: a block written directly ABOVE a
 * declaration is that declaration's own doc block (`noRailsEquivalentReason`
 * already reads it there), and reading it as file-level too would silently
 * widen every such tag into a blanket. The blank line is what separates the two
 * cases, which is why an import-less file could not carry the tag at all before
 * RFC 0121 — `temporal-tag.ts` and the former `ruby-truthy.ts` had no runtime imports by
 * design and nothing to hang it on.
 *
 * Both placements reach the SAME parse as the declaration-level tag, and so
 * inherit both of its hard errors: an empty reason, and a reason truncated by a
 * bare `@word` in its prose. A claim that could be silently cut short would not
 * be a checked one. The detached path gets there by re-parsing the file text up
 * to the end of the block with a synthetic declaration appended, so the tag is
 * read off a real node — the file name and line numbers in either error still
 * point at the real source.
 */
export function fileLevelNoRailsEquivalentReason(sourceFile: ts.SourceFile): string | undefined {
  const first = sourceFile.statements[0];
  if (first === undefined) return undefined;
  if (ts.isImportDeclaration(first)) return noRailsEquivalentReason(first);
  const detached = detachedLeadingJsDoc(sourceFile, first);
  if (detached === undefined) return undefined;
  const text = `${sourceFile.text.slice(0, detached.end)}\nexport const __fileLevelTag = 0;\n`;
  const reparsed = ts.createSourceFile(sourceFile.fileName, text, ts.ScriptTarget.Latest, true);
  const anchor = reparsed.statements[reparsed.statements.length - 1];
  return anchor === undefined ? undefined : noRailsEquivalentReason(anchor);
}

/**
 * The last JSDoc block in `first`'s leading trivia that a blank line separates
 * from what follows it — the detached form of the file-level tag.
 *
 * Walking from the end is what lets a file carry both: a detached overview
 * block AND a doc block bound to the first declaration. The first range that is
 * followed by a blank line is the detached one; anything after it abuts the
 * declaration and belongs to it.
 */
function detachedLeadingJsDoc(
  sourceFile: ts.SourceFile,
  first: ts.Statement,
): ts.CommentRange | undefined {
  const text = sourceFile.text;
  const ranges = ts.getLeadingCommentRanges(text, first.getFullStart()) ?? [];
  if (ranges.length === 0) return undefined;
  const followedBy = [...ranges.slice(1).map((r) => r.pos), first.getStart(sourceFile)];
  for (let i = ranges.length - 1; i >= 0; i--) {
    const range = ranges[i];
    if (!text.startsWith("/**", range.pos)) continue;
    const gap = text.slice(range.end, followedBy[i]);
    // Two newlines is one blank line: the one ending the comment's own line and
    // the one ending the blank line itself.
    if ((gap.match(/\n/g) ?? []).length >= 2) return range;
  }
  return undefined;
}

/**
 * The first JSDoc tag that follows `tag` in the same comment and is a bare
 * `@word` from the reason prose rather than a deliberate tag. TypeScript parses
 * either shape as a real tag, which silently truncates the reason (and, for
 * `@internal`, drops the declaration from the extracted surface).
 *
 * A mid-line tag is prose by construction. A *line-leading* one is textually
 * identical to a deliberate tag, so it is judged by name: the structural tags
 * in `TAGS_ALLOWED_AFTER_NO_RAILS_EQUIVALENT` are accepted, and anything else
 * — `@internal` above all — is prose that wrapped onto a continuation line.
 * That makes tag order load-bearing: a deliberate `@internal` must precede
 * `@noRailsEquivalent`. `lineLeading` rides along so the caller can point at the fix that
 * actually applies.
 */
function proseTagAfter(tag: ts.JSDocTag): { name: string; lineLeading: boolean } | undefined {
  const jsDoc = tag.parent;
  if (!ts.isJSDoc(jsDoc) || jsDoc.tags === undefined) return undefined;
  const text = jsDoc.getSourceFile().text;
  for (const other of jsDoc.tags) {
    if (other.getStart() <= tag.getStart()) continue;
    const name = other.tagName.text;
    const lineLeading = isLineLeading(text, other.getStart());
    if (!lineLeading || !TAGS_ALLOWED_AFTER_NO_RAILS_EQUIVALENT.has(name)) {
      return { name, lineLeading };
    }
  }
  return undefined;
}

/**
 * True when a JSDoc tag OPENS its line, by the shared `ANY_TAG_LINE`
 * (`missing-rails-call-tags.ts`) — the single anchor every tag reader here
 * shares with the raw-text parser.
 *
 * TypeScript parses `@word` as a real tag wherever it appears, including
 * mid-sentence inside another tag's reason prose. A curated
 * `@missingRailsCall` reason naming another tag family — the reasons arguing a
 * language shortcoming routinely name `@noRailsEquivalent` — therefore minted a
 * PHANTOM tag on the enclosing declaration, with whatever prose followed it as
 * its "reason" (hit for real in trails#6898). `missing-rails-call-tags.ts`
 * already ends a reason only at a LINE-leading tag, so without this the two
 * halves of one tag family disagreed about what counts as a tag; a mid-line
 * mention is prose to both of them now.
 */
export function isLineLeadingJsDocTag(tag: ts.JSDocTag): boolean {
  return isLineLeading(tag.getSourceFile().text, tag.getStart());
}

/**
 * True when a tag at `pos` opens its line, by `ANY_TAG_LINE` — the rule
 * `missing-rails-call-tags.ts` already applies to the raw comment text, shared
 * rather than re-derived, so `*   @foo` is a continuation to both readers.
 *
 * The one normalization is the `/**` opener of a one-line comment, rewritten to
 * the `*` frame `ANY_TAG_LINE` expects: `splitCommentLines` lifts a one-line
 * comment's tags the same way before the parser walks them.
 */
function isLineLeading(text: string, pos: number): boolean {
  const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
  return ANY_TAG_LINE.test(text.slice(lineStart, pos + 2).replace(/^(\s*)\/\*\*/, "$1*"));
}

/**
 * `@noRailsEquivalent` reason reached through a symbol, for object-literal
 * bindings (`{ foo }` / `{ foo: NS.bar }`) whose tag lives on the referenced
 * declaration rather than the property. Mirrors `isInternalSymbol`.
 */
function noRailsEquivalentOfSymbol(
  symbol: ts.Symbol | undefined,
  checker: ts.TypeChecker,
): string | undefined {
  let target = symbol;
  if (target && target.flags & ts.SymbolFlags.Alias) target = checker.getAliasedSymbol(target);
  for (const d of target?.declarations ?? []) {
    const reason = noRailsEquivalentReason(d);
    if (reason !== undefined) return reason;
  }
  return undefined;
}

/**
 * True when `symbol` resolves to a declaration tagged `@internal`. A mixin
 * object re-exports one declaration under many hosts (ClassMethods, the Base
 * class surface, the index re-export), so the tag is read once at the
 * declaration rather than re-applied at every install site. Callers must pass
 * the *value* symbol — a shorthand's own name resolves to the property symbol.
 */
function isInternalSymbol(symbol: ts.Symbol | undefined, checker: ts.TypeChecker): boolean {
  let target = symbol;
  if (target && target.flags & ts.SymbolFlags.Alias) target = checker.getAliasedSymbol(target);
  return (target?.declarations ?? []).some((d) => internalJsDocTagApplies(d));
}

function isInternalCallableRef(expr: ts.Expression, checker: ts.TypeChecker): boolean {
  if (isInternalSymbol(checker.getSymbolAtLocation(expr), checker)) return true;
  // A property access resolves to the property, not the function it holds;
  // fall through to the call signature's declaration, as paramsOfCallableRef does.
  return checker
    .getTypeAtLocation(expr)
    .getCallSignatures()
    .some((sig) => sig.declaration != null && internalJsDocTagApplies(sig.declaration));
}

/**
 * Extract method names from an object literal — covers the four shapes
 * Rails-style mixin modules use:
 *
 *   export const Mod = {
 *     foo() { ... },                         // MethodDeclaration
 *     bar: function () { ... },              // PropertyAssignment + FunctionExpression
 *     baz: () => { ... },                    // PropertyAssignment + ArrowFunction
 *     qux,                                   // ShorthandPropertyAssignment
 *     quux: SomeNamespace.qux,               // PropertyAssignment + identifier/property-access (callable)
 *   };
 *
 * Used both for `export const Mod = { ... }` module discovery and for
 * resolving inline / property-access mod args to `include(Host, Mod)`.
 */
/**
 * The members of the class a mixin factory returns —
 * `export function Fallbacks(Superclass) { abstract class Fallbacks extends
 * Superclass { ... } return Fallbacks; }`
 * (packages/i18n/lib/backend/fallbacks.ts, the port of Ruby's
 * `include I18n::Backend::Fallbacks`).
 *
 * The class is a local declaration inside the function body, so the top-level
 * walker never sees it, and the factory's declared return type hides whatever
 * the class marks `protected`. Reading the declaration recovers both, with
 * `extractClass` so member shape (arity, visibility, calls, JSDoc tags) matches
 * every other class in the manifest.
 */
function returnsOwnClass(fn: ts.FunctionDeclaration, checker: ts.TypeChecker): boolean {
  const isOwnClass = (expr: ts.Expression): boolean => {
    while (
      ts.isParenthesizedExpression(expr) ||
      ts.isAsExpression(expr) ||
      ts.isSatisfiesExpression(expr) ||
      ts.isNonNullExpression(expr)
    ) {
      expr = expr.expression;
    }
    if (ts.isClassExpression(expr)) return true;
    if (!ts.isIdentifier(expr)) return false;
    const decl = checker.getSymbolAtLocation(expr)?.valueDeclaration;
    return (
      decl !== undefined &&
      (ts.isClassDeclaration(decl) ||
        (ts.isVariableDeclaration(decl) &&
          decl.initializer !== undefined &&
          ts.isClassExpression(decl.initializer))) &&
      decl.pos >= fn.pos &&
      decl.end <= fn.end
    );
  };
  const returned: ts.Expression[] = [];
  let bareReturn = false;
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) return;
    if (ts.isReturnStatement(node)) {
      if (node.expression === undefined) bareReturn = true;
      else returned.push(node.expression);
      return;
    }
    ts.forEachChild(node, visit);
  };
  if (fn.body === undefined) return false;
  ts.forEachChild(fn.body, visit);
  return !bareReturn && returned.length > 0 && returned.every(isOwnClass);
}

export function factoryClassMembers(
  fn: ts.FunctionDeclaration,
  checker: ts.TypeChecker,
  file: string,
  srcDir?: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
): MethodInfo[] {
  if (!fn.body) return [];
  const out: MethodInfo[] = [];
  for (const stmt of fn.body.statements) {
    if (!ts.isClassDeclaration(stmt) || !stmt.name) continue;
    const info = extractClass(stmt, checker, file, srcDir, undefined, conventions);
    if (!info) continue;
    out.push(...info.instanceMethods, ...info.classMethods);
  }
  return out;
}

/**
 * True for a SCREAMING_SNAKE binding — a Ruby *constant* holding data rather
 * than a `module`. Ruby module names are CamelCase, so constant case is the
 * discriminator between a mixin object literal and a method table such as
 * `ActiveSupport::Deprecation::DEFAULT_BEHAVIORS` (deprecation/behaviors.rb:13-63),
 * whose keys are Symbols no Ruby caller invokes as methods. Counting those keys
 * as ported members makes `isPortedWithArgs("raise")` true package-wide and
 * turns every Rails `raise` in the package into a call-mismatch row (RFC 0108).
 * An acronym module name (`TSE`) is also all-caps, so the underscore is required.
 */
export function isConstantCaseName(name: string): boolean {
  return /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(name);
}

/**
 * Readers a top-level `Klass.attribute("name", …)` call generates, the TS twin
 * of MiniMagick::Image's `attribute` macro
 * (`vendor/mini_magick/v5.3.1/lib/mini_magick/image.rb:118-128`). The class
 * types them through a merged interface, which alone reads as
 * declaration-only; the macro call is the body. Calls inside a top-level
 * block are read too. Only classes in `ATTRIBUTE_MACRO_CLASSES` are credited.
 */
function collectAttributeMacroMembers(
  statements: Iterable<ts.Statement>,
  conventions: Conventions,
): { receiver: string; name: string; node: ts.Node }[] {
  const out: { receiver: string; name: string; node: ts.Node }[] = [];
  for (const statement of statements) {
    if (ts.isBlock(statement)) {
      out.push(...collectAttributeMacroMembers(statement.statements, conventions));
      continue;
    }
    if (!ts.isExpressionStatement(statement)) continue;
    const expr = statement.expression;
    if (!ts.isCallExpression(expr) || !ts.isPropertyAccessExpression(expr.expression)) continue;
    if (expr.expression.name.text !== "attribute") continue;
    if (!ts.isIdentifier(expr.expression.expression)) continue;
    const [name] = expr.arguments;
    if (!name || !ts.isStringLiteralLike(name)) continue;
    out.push({
      receiver: expr.expression.expression.text,
      name: snakeToCamel(name.text, conventions),
      node: name,
    });
  }
  return out;
}

/**
 * Members a top-level `Klass.defineColumnMethods("a", "b_c", …)` call installs on
 * `Klass.prototype`, the TS twin of extract-ruby-api.rb#process_define_column_methods
 * (`abstract/schema_definitions.rb:332-341`). The class types them through a
 * merged `interface Klass extends ColumnMethods`, which alone reads as
 * declaration-only; the generator call is the body. `Klass.prototype.a =
 * Klass.prototype.b` beside it is Ruby's `alias :a :b` (`:328`) and is credited
 * with `aliasOf`, so the compare's alias arm pairs it.
 *
 * Only literal column types on an identifier receiver are credited.
 *
 * Inside a module's `X[included] = function (base) { … }` hook (Ruby's
 * `included do`, `:323-329`) the same two statements on `base` are credited to
 * every class the file hands to `include(Klass, X)`.
 */
interface DefineColumnMethodsMember {
  receiver: string;
  name: string;
  aliasOf?: string;
  line: number;
}

function collectDefineColumnMethodsMembers(
  sourceFile: ts.SourceFile,
  statements: Iterable<ts.Statement> = sourceFile.statements,
  conventions: Conventions,
): DefineColumnMethodsMember[] {
  const out: DefineColumnMethodsMember[] = [];
  const lineOf = (node: ts.Node): number =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
  const prototypeMember = (expr: ts.Expression): { receiver: string; name: string } | null =>
    ts.isPropertyAccessExpression(expr) &&
    ts.isPropertyAccessExpression(expr.expression) &&
    expr.expression.name.text === "prototype" &&
    ts.isIdentifier(expr.expression.expression)
      ? { receiver: expr.expression.expression.text, name: expr.name.text }
      : null;
  for (const statement of statements) {
    if (!ts.isExpressionStatement(statement)) continue;
    const expr = statement.expression;
    if (
      ts.isCallExpression(expr) &&
      ts.isPropertyAccessExpression(expr.expression) &&
      expr.expression.name.text === "defineColumnMethods" &&
      ts.isIdentifier(expr.expression.expression)
    ) {
      for (const arg of expr.arguments) {
        if (!ts.isStringLiteralLike(arg)) continue;
        out.push({
          receiver: expr.expression.expression.text,
          name: snakeToCamel(arg.text, conventions),
          line: lineOf(arg),
        });
      }
    } else if (
      ts.isBinaryExpression(expr) &&
      expr.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      const left = prototypeMember(expr.left);
      const right = prototypeMember(expr.right);
      if (left === null || right === null || left.receiver !== right.receiver) continue;
      out.push({
        receiver: left.receiver,
        name: left.name,
        aliasOf: right.name,
        line: lineOf(expr),
      });
    }
  }
  if (statements !== sourceFile.statements) return out;

  const hooks = new Map<string, DefineColumnMethodsMember[]>();
  for (const statement of statements) {
    if (!ts.isExpressionStatement(statement)) continue;
    const expr = statement.expression;
    const owner = includedHookOwner(expr);
    if (owner === undefined || !ts.isBinaryExpression(expr)) continue;
    const hook = expr.right;
    const base = ts.isFunctionExpression(hook) ? hook.parameters[0]?.name : undefined;
    if (!ts.isFunctionExpression(hook) || !base || !ts.isIdentifier(base)) continue;
    hooks.set(
      owner,
      collectDefineColumnMethodsMembers(sourceFile, hook.body.statements, conventions).filter(
        (member) => member.receiver === base.text,
      ),
    );
  }
  for (const statement of statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression))
      continue;
    const { expression: callee, arguments: args } = statement.expression;
    if (!ts.isIdentifier(callee) || callee.text !== "include") continue;
    const [klass, mod] = args;
    if (!klass || !mod || !ts.isIdentifier(klass) || !ts.isIdentifier(mod)) continue;
    for (const member of hooks.get(mod.text) ?? []) out.push({ ...member, receiver: klass.text });
  }
  return out;
}

/**
 * A `classAttribute.call(Host, "name", { … })` site — the trails port of Ruby's
 * `class_attribute` macro (activesupport/lib/class-attribute.ts), which is how
 * an `included do class_attribute :foo end` block is spelled here (docs/porting/modules.md,
 * _Module mixins_). Ruby's macro defines `foo`, `foo?` and `foo=`, and
 * extract-ruby-api.rb#process_mattr credits all three; ours installs the same
 * accessors on the class at load time, so the extractor credits them the same
 * way rather than leaving them to score against the host interface that types
 * them (i.e. declaration-only).
 *
 * `enclosing` is the nearest named class or `const` the call sits inside — the
 * structural twin of `process_mattr`'s `current_fqn`; `receiver` is the `.call`
 * receiver, which is all a top-level call site (`classAttribute.call(Base, …)`)
 * states. One site credits nothing: a non-literal attribute name, which leaves
 * nothing to install an accessor under. Every literal name is credited on the
 * resolved class or module whether or not the file also declares it, exactly as
 * `process_mattr` credits every `class_attribute` name unconditionally.
 *
 * `instanceReader` / `instanceWriter` each fall back to `instanceAccessor`,
 * which defaults to true, exactly as Ruby's do
 * (core_ext/class/attribute.rb:80-84). `instancePredicate` drives the `foo?`
 * seat, which conventions.ts spells `isFoo` and class-attribute.ts installs on
 * the class, plus on the prototype when there is an instance reader.
 */
interface ClassAttributeCall {
  enclosing?: string;
  internal?: boolean;
  enclosingSeatsModule?: boolean;
  receiver?: string;
  names: string[];
  reader: boolean;
  writer: boolean;
  instanceReader: boolean;
  instanceWriter: boolean;
  instancePredicate: boolean;
  params?: Readonly<Record<string, ParamInfo[]>>;
  line: number;
}

function collectClassAttributeCalls(sourceFile: ts.SourceFile): ClassAttributeCall[] {
  const out: ClassAttributeCall[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && isClassAttributeCallee(node.expression)) {
      const call = readClassAttributeCall(node, sourceFile);
      if (call) out.push(call);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sourceFile, visit);
  return out;
}

/**
 * The `.call` receivers credited like `classAttribute`, keyed to the halves each
 * installs — `extract-ruby-api.rb#process_mattr`'s `reader:` / `writer:` /
 * `predicate:` arguments for `class_attribute` and the `mattr_*` / `cattr_*`
 * macros (module-ext.ts is their port).
 */
function attributeMacro(
  name: string,
): { reader: boolean; writer: boolean; predicate: boolean } | undefined {
  switch (name) {
    case "classAttribute":
      return { reader: true, writer: true, predicate: true };
    case "mattrAccessor":
    case "cattrAccessor":
    case "threadMattrAccessor":
    case "threadCattrAccessor":
      return { reader: true, writer: true, predicate: false };
    case "mattrReader":
    case "cattrReader":
    case "threadMattrReader":
    case "threadCattrReader":
      return { reader: true, writer: false, predicate: false };
    case "mattrWriter":
    case "cattrWriter":
    case "threadMattrWriter":
    case "threadCattrWriter":
      return { reader: false, writer: true, predicate: false };
    default:
      return undefined;
  }
}

function attrMacro(name: string): { reader: boolean; writer: boolean } | undefined {
  switch (name) {
    case "attrReader":
      return { reader: true, writer: false };
    case "attrWriter":
      return { reader: false, writer: true };
    default:
      return undefined;
  }
}

/**
 * ruby-compat's `rb_mod_attr_reader` / `rb_mod_attr_writer` ports
 * (`vendor/ruby/v3.3.11/object.c`), called as `rbModAttrReader(klass, "x")` — Ruby's
 * `attr_reader :x`, typically inside an `included do` hook.
 */
function rbModAttrMacro(name: string): { reader: boolean; writer: boolean } | undefined {
  switch (name) {
    case "rbModAttrReader":
      return { reader: true, writer: false };
    case "rbModAttrWriter":
      return { reader: false, writer: true };
    default:
      return undefined;
  }
}

/**
 * The `.call` receivers of `attr_internal_*` (`core_ext/module/attr_internal.rb:5-23`),
 * which define instance methods only: `attrInternal.call(m, "x")` is `x` and `x=`
 * on `m`, the module it is called inside.
 */
function attrInternalMacro(name: string): { reader: boolean; writer: boolean } | undefined {
  switch (name) {
    case "attrInternal":
    case "attrInternalAccessor":
      return { reader: true, writer: true };
    case "attrInternalReader":
      return { reader: true, writer: false };
    case "attrInternalWriter":
      return { reader: false, writer: true };
    default:
      return undefined;
  }
}

function importedName(id: ts.Identifier, sourceFile: ts.SourceFile): string {
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      if (element.name.text === id.text) return (element.propertyName ?? element.name).text;
    }
  }
  return id.text;
}

function isClassAttributeCallee(expr: ts.Expression): boolean {
  if (isConfigAccessorCallee(expr)) return true;
  if (ts.isIdentifier(expr) && rbModAttrMacro(importedName(expr, expr.getSourceFile())))
    return true;
  return (
    ts.isPropertyAccessExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    (expr.name.text === "call"
      ? attributeMacro(expr.expression.text) !== undefined ||
        attrInternalMacro(expr.expression.text) !== undefined ||
        importedName(expr.expression, expr.getSourceFile()) === "delegate" ||
        importedName(expr.expression, expr.getSourceFile()) === "delegateMissingTo"
      : attrMacro(expr.name.text) !== undefined)
  );
}

/**
 * `classAttribute.call(this._modelClass, …)`: Ruby's `@model_class.class_attribute`,
 * which defines on a class the instance holds and not on this file's own.
 * `extract-ruby-api.rb` reads no attribute off that receiver either.
 */
function isAnotherObjectsClass(recv: ts.Expression | undefined): boolean {
  return (
    recv !== undefined &&
    ts.isPropertyAccessExpression(recv) &&
    recv.expression.kind === ts.SyntaxKind.ThisKeyword &&
    recv.name.text !== "prototype" &&
    recv.name.text !== "constructor"
  );
}

function readClassAttributeCall(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
): ClassAttributeCall | null {
  if (isAnotherObjectsClass(node.arguments[0])) return null;
  if (isConfigAccessorCallee(node.expression)) return readConfigAccessorCall(node, sourceFile);
  if (ts.isIdentifier(node.expression)) {
    const attr = rbModAttrMacro(importedName(node.expression, sourceFile))!;
    const names = node.arguments
      .slice(1)
      .filter(ts.isStringLiteralLike)
      .map((arg) => arg.text);
    if (names.length === 0 || names.length !== node.arguments.length - 1) return null;
    const enclosing = enclosingEntity(node);
    const receiver = rbModAttrReceiver(node.arguments[0], sourceFile);
    return {
      ...(enclosing !== undefined ? { enclosing: enclosing.name } : {}),
      ...(enclosing === undefined && receiver !== undefined ? { receiver } : {}),
      ...(internalStatement(node) ? { internal: true } : {}),
      names,
      reader: false,
      writer: false,
      instanceReader: attr.reader,
      instanceWriter: attr.writer,
      instancePredicate: false,
      line: sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1,
    };
  }
  const callee = node.expression as ts.PropertyAccessExpression;
  if (
    callee.name.text === "call" &&
    importedName(callee.expression as ts.Identifier, sourceFile) === "delegate"
  ) {
    return readPrototypeDelegateCall(node, sourceFile);
  }
  if (
    callee.name.text === "call" &&
    importedName(callee.expression as ts.Identifier, sourceFile) === "delegateMissingTo"
  ) {
    return readDelegateMissingToCall(node, sourceFile);
  }
  const internal =
    callee.name.text === "call"
      ? attrInternalMacro(importedName(callee.expression as ts.Identifier, sourceFile))
      : undefined;
  const attr = callee.name.text === "call" ? internal : attrMacro(callee.name.text);
  if (attr !== undefined) {
    const args: readonly ts.Expression[] =
      internal !== undefined ? node.arguments.slice(1) : node.arguments;
    const names = args.filter(ts.isStringLiteralLike).map((arg) => arg.text);
    if (names.length === 0 || names.length !== args.length) return null;
    const enclosing = enclosingEntity(node);
    const recv = internal !== undefined ? node.arguments[0] : callee.expression;
    const prototypeOf = recv !== undefined ? prototypeReceiver(recv) : undefined;
    return {
      ...(enclosing !== undefined ? { enclosing: enclosing.name } : {}),
      ...(internal !== undefined && enclosing?.seatsModule === true
        ? { enclosingSeatsModule: true }
        : {}),
      ...(internal !== undefined && internalStatement(node) ? { internal: true } : {}),
      ...(ts.isIdentifier(recv) ? { receiver: importedName(recv, sourceFile) } : {}),
      ...(internal !== undefined && prototypeOf !== undefined ? { receiver: prototypeOf } : {}),
      names,
      reader: false,
      writer: false,
      instanceReader: attr.reader,
      instanceWriter: attr.writer,
      instancePredicate: false,
      line: sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1,
    };
  }
  const [recv, ...rest] = node.arguments;
  if (recv === undefined) return null;
  const names: string[] = [];
  for (const arg of rest) {
    if (ts.isStringLiteralLike(arg)) names.push(arg.text);
  }
  if (names.length === 0) return null;
  const opts = rest.at(-1);
  const options = opts !== undefined && ts.isObjectLiteralExpression(opts) ? opts : undefined;
  const instanceAccessor = optionBool(options, "instanceAccessor") ?? true;
  const macro = attributeMacro(
    ((node.expression as ts.PropertyAccessExpression).expression as ts.Identifier).text,
  )!;
  const enclosing = enclosingEntity(node);
  return {
    ...(enclosing !== undefined ? { enclosing: enclosing.name } : {}),
    ...(enclosing?.seatsModule === true ? { enclosingSeatsModule: true } : {}),
    ...(macro.predicate === false && internalStatement(node) ? { internal: true } : {}),
    ...(ts.isIdentifier(recv) ? { receiver: recv.text } : {}),
    names,
    reader: macro.reader,
    writer: macro.writer,
    instanceReader: macro.reader && (optionBool(options, "instanceReader") ?? instanceAccessor),
    instanceWriter: macro.writer && (optionBool(options, "instanceWriter") ?? instanceAccessor),
    instancePredicate: macro.predicate && (optionBool(options, "instancePredicate") ?? true),
    line: sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1,
  };
}

/** `Klass.prototype`, a top-level macro's receiver for a class module's instance side. */
/**
 * The module a top-level `rbModAttrReader(X, …)` installs on: `X`, or `X` for
 * the `{ prototype: X }` shape a plain-object module passes, whose own members
 * are its instance methods.
 */
function rbModAttrReceiver(
  expr: ts.Expression | undefined,
  sourceFile: ts.SourceFile,
): string | undefined {
  if (expr === undefined) return undefined;
  if (ts.isIdentifier(expr)) return importedName(expr, sourceFile);
  if (!ts.isObjectLiteralExpression(expr)) return undefined;
  for (const prop of expr.properties) {
    if (
      ts.isPropertyAssignment(prop) &&
      ts.isIdentifier(prop.name) &&
      prop.name.text === "prototype" &&
      ts.isIdentifier(prop.initializer)
    ) {
      return importedName(prop.initializer, sourceFile);
    }
  }
  return undefined;
}

function prototypeReceiver(expr: ts.Expression): string | undefined {
  return ts.isPropertyAccessExpression(expr) &&
    expr.name.text === "prototype" &&
    ts.isIdentifier(expr.expression)
    ? expr.expression.text
    : undefined;
}

/** `A` or `A.B.C` for an identifier or a chain of identifier property reads. */
function identifierChain(expr: ts.Expression): string | undefined {
  if (ts.isIdentifier(expr)) return expr.text;
  if (!ts.isPropertyAccessExpression(expr)) return undefined;
  const head = identifierChain(expr.expression);
  return head === undefined ? undefined : `${head}.${expr.name.text}`;
}

/** `NAME` when this file declares `const NAME = { … }`, a plain-object module. */
function sameFileObjectModule(name: string, sourceFile: ts.SourceFile): string | undefined {
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.name.text !== name) continue;
      return decl.initializer !== undefined &&
        ts.isObjectLiteralExpression(unwrapAssertions(decl.initializer))
        ? name
        : undefined;
    }
  }
  return undefined;
}

/** A same-file `const NAME = ["a", "b"] as const`'s strings, for a `...NAME` macro argument. */
function sameFileConstStrings(name: string, sourceFile: ts.SourceFile): string[] | undefined {
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.name.text !== name || !decl.initializer) continue;
      const init = unwrapAssertions(decl.initializer);
      if (!ts.isArrayLiteralExpression(init)) return undefined;
      if (!init.elements.every(ts.isStringLiteralLike)) return undefined;
      return init.elements.map((e) => (e as ts.StringLiteralLike).text);
    }
  }
  return undefined;
}

/** The base parameter's name when `node` sits in the `[included](base)` of a module literal or a module class. */
function includedHookBase(node: ts.Node): string | undefined {
  for (let cur: ts.Node | undefined = node.parent; cur; cur = cur.parent) {
    if (
      ts.isMethodDeclaration(cur) &&
      ts.isComputedPropertyName(cur.name) &&
      ts.isIdentifier(cur.name.expression) &&
      cur.name.expression.text === "included" &&
      (ts.isObjectLiteralExpression(cur.parent) || ts.isClassDeclaration(cur.parent))
    ) {
      const base = cur.parameters[0]?.name;
      return base && ts.isIdentifier(base) ? base.text : undefined;
    }
  }
  return undefined;
}

/**
 * `delegate.call(Klass.prototype, "m", …, { to: "target" })`, or
 * `delegate.call(PlainModule, …)` for a plain-object module, at a file's top level —
 * Ruby's `delegate :m, to: :target` in a class module's body
 * (`core_ext/module/delegation.rb:171`), which defines instance methods. In an
 * `[included](base)` hook, `delegate.call(base, …)` is `singleton_class.delegate`, on the class.
 */
function readPrototypeDelegateCall(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
): ClassAttributeCall | null {
  const [recv, ...rest] = node.arguments;
  const enclosing = enclosingEntity(node);
  const hookBase = includedHookBase(node);
  const isOnBase = recv !== undefined && ts.isIdentifier(recv) && recv.text === hookBase;
  const receiver =
    recv === undefined
      ? undefined
      : hookBase !== undefined
        ? isOnBase || prototypeReceiver(recv) === hookBase
          ? enclosing?.name
          : undefined
        : ts.isIdentifier(recv)
          ? sameFileObjectModule(recv.text, sourceFile)
          : prototypeReceiver(recv);
  if (receiver === undefined || (enclosing !== undefined && hookBase === undefined)) return null;
  const opts = rest.at(-1);
  const options = opts !== undefined && ts.isObjectLiteralExpression(opts) ? opts : undefined;
  if (
    options === undefined ||
    options.properties.some(
      (p) =>
        !ts.isPropertyAssignment(p) ||
        !ts.isIdentifier(p.name) ||
        (p.name.text !== "to" && p.name.text !== "allowNil"),
    )
  ) {
    return null;
  }
  const names: string[] = [];
  for (const arg of rest.slice(0, -1)) {
    if (ts.isStringLiteralLike(arg)) names.push(arg.text);
    else if (ts.isSpreadElement(arg) && ts.isIdentifier(arg.expression)) {
      const spread = sameFileConstStrings(arg.expression.text, sourceFile);
      if (spread === undefined) return null;
      names.push(...spread);
    } else return null;
  }
  if (names.length === 0) return null;
  return {
    receiver,
    names,
    reader: isOnBase,
    writer: false,
    instanceReader: !isOnBase,
    instanceWriter: false,
    instancePredicate: false,
    line: sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1,
  };
}

/**
 * `delegateMissingTo.call(Klass, "target", …)` at a file's top level — Ruby's
 * `delegate_missing_to :target`, whose `generate_method_missing`
 * (`active_support/delegation.rb:150-187`) defines `respond_to_missing?` and
 * `method_missing` on the owner.
 */
function readDelegateMissingToCall(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
): ClassAttributeCall | null {
  const [recv, target] = node.arguments;
  if (enclosingEntity(node) !== undefined) return null;
  if (recv === undefined || !ts.isIdentifier(recv)) return null;
  if (target === undefined || !ts.isStringLiteralLike(target)) return null;
  return {
    receiver: importedName(recv, sourceFile),
    names: ["respondToMissing", "methodMissing"],
    params: {
      respondToMissing: [
        { name: "name", kind: "required" },
        { name: "includePrivate", kind: "optional", default: "false" },
      ],
      methodMissing: [
        { name: "method", kind: "required" },
        { name: "args", kind: "rest" },
      ],
    },
    reader: false,
    writer: false,
    instanceReader: true,
    instanceWriter: false,
    instancePredicate: false,
    line: sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1,
  };
}

function isConfigAccessorCallee(expr: ts.Expression): boolean {
  return (
    ts.isPropertyAccessExpression(expr) &&
    expr.name.text === "configAccessor" &&
    (ts.isIdentifier(expr.expression) || expr.expression.kind === ts.SyntaxKind.ThisKeyword)
  );
}

function readConfigAccessorCall(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
): ClassAttributeCall | null {
  const names = node.arguments.filter(ts.isStringLiteralLike).map((arg) => arg.text);
  if (names.length === 0) return null;
  const opts = node.arguments.at(-1);
  const options = opts !== undefined && ts.isObjectLiteralExpression(opts) ? opts : undefined;
  const instanceAccessor = optionBool(options, "instanceAccessor") ?? true;
  const enclosing = enclosingEntity(node);
  return {
    ...(enclosing !== undefined ? { enclosing: enclosing.name } : {}),
    ...(enclosing?.seatsModule === true ? { enclosingSeatsModule: true } : {}),
    names,
    reader: true,
    writer: true,
    instanceReader: instanceAccessor && optionBool(options, "instanceReader") !== false,
    instanceWriter: instanceAccessor && optionBool(options, "instanceWriter") !== false,
    instancePredicate: false,
    line: sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1,
  };
}

/** Whether the statement a macro call sits in carries `@internal`, Ruby's `private` above it. */
function internalStatement(node: ts.Node): boolean {
  for (let cur: ts.Node | undefined = node.parent; cur; cur = cur.parent) {
    if (ts.isExpressionStatement(cur) && internalJsDocTagApplies(cur)) return true;
  }
  return false;
}

function optionBool(
  options: ts.ObjectLiteralExpression | undefined,
  key: string,
): boolean | undefined {
  for (const prop of options?.properties ?? []) {
    if (!ts.isPropertyAssignment(prop)) continue;
    if (!ts.isIdentifier(prop.name) || prop.name.text !== key) continue;
    if (prop.initializer.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (prop.initializer.kind === ts.SyntaxKind.FalseKeyword) return false;
  }
  return undefined;
}

function enclosingEntity(node: ts.Node): { name: string; seatsModule: boolean } | undefined {
  for (let cur: ts.Node | undefined = node.parent; cur; cur = cur.parent) {
    if (ts.isClassDeclaration(cur) && cur.name) return { name: cur.name.text, seatsModule: false };
    if (ts.isVariableDeclaration(cur) && ts.isIdentifier(cur.name)) {
      const seatsModule =
        cur.initializer !== undefined &&
        ts.isObjectLiteralExpression(cur.initializer) &&
        ts.isVariableStatement(cur.parent.parent) &&
        isExported(cur.parent.parent) &&
        !isConstantCaseName(cur.name.text) &&
        cur.initializer.properties.some(
          (prop) =>
            prop.name !== undefined &&
            ts.isComputedPropertyName(prop.name) &&
            ts.isIdentifier(prop.name.expression) &&
            (prop.name.expression.text === "included" || prop.name.expression.text === "extended"),
        );
      return { name: cur.name.text, seatsModule };
    }
    if (ts.isExpressionStatement(cur) && ts.isSourceFile(cur.parent)) {
      const hook = onLoadHookModule(cur.expression);
      if (hook !== undefined) return { name: hook, seatsModule: true };
      const name = includedHookOwner(cur.expression);
      if (name !== undefined) {
        return {
          name,
          seatsModule: isExportedConst(cur.parent, name),
        };
      }
    }
  }
  return undefined;
}

function onLoadHookModule(expr: ts.Expression): string | undefined {
  if (!ts.isCallExpression(expr) || !ts.isIdentifier(expr.expression)) return undefined;
  if (expr.expression.text !== "onLoad") return undefined;
  const [hook] = expr.arguments;
  if (hook === undefined || !ts.isStringLiteralLike(hook)) return undefined;
  const frameworkHooks = [
    "action_cable",
    "action_controller",
    "action_dispatch",
    "action_mailer",
    "action_view",
    "active_job",
    "active_model",
    "active_record",
    "active_storage",
    "active_support",
  ];
  if (!frameworkHooks.includes(hook.text)) return undefined;
  return hook.text
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

/**
 * The module a top-level `included do ... end` port hangs its block on:
 * `X.included(null, fn)`, `Concern.included.call(X, null, fn)` or
 * `X[included] = fn`, where the block's `this` is the includer and so names no
 * entity itself.
 */
function includedHookOwner(expr: ts.Expression): string | undefined {
  if (
    ts.isCallExpression(expr) &&
    ts.isPropertyAccessExpression(expr.expression) &&
    expr.expression.name.text === "call" &&
    ts.isPropertyAccessExpression(expr.expression.expression) &&
    ts.isIdentifier(expr.expression.expression.expression) &&
    expr.expression.expression.expression.text === "Concern" &&
    expr.expression.expression.name.text === "included"
  ) {
    let owner: ts.Expression | undefined = expr.arguments[0];
    while (owner && (ts.isParenthesizedExpression(owner) || ts.isAsExpression(owner)))
      owner = owner.expression;
    return owner && ts.isIdentifier(owner) ? owner.text : undefined;
  }
  const hook =
    ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression)
      ? expr.expression
      : ts.isBinaryExpression(expr) &&
          expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
          ts.isElementAccessExpression(expr.left)
        ? expr.left
        : undefined;
  if (hook === undefined) return undefined;
  let owner: ts.Expression = hook.expression;
  while (ts.isParenthesizedExpression(owner) || ts.isAsExpression(owner)) owner = owner.expression;
  // `extend(X, Concern).included(...)` is Rails' `extend Concern; included do … end`
  // (`activesupport/lib/active_support/rescuable.rb:12-16`): `extend` answers `X`.
  if (
    ts.isCallExpression(owner) &&
    ts.isIdentifier(owner.expression) &&
    owner.expression.text === "extend" &&
    owner.arguments.length === 2 &&
    ts.isIdentifier(owner.arguments[1]) &&
    owner.arguments[1].text === "Concern"
  ) {
    owner = owner.arguments[0];
  }
  if (!ts.isIdentifier(owner)) return undefined;
  const name = ts.isPropertyAccessExpression(hook) ? hook.name : hook.argumentExpression;
  return ts.isIdentifier(name) && name.text === "included" ? owner.text : undefined;
}

/**
 * The methods of a `helper do ... end` block inside an `included do` port:
 * `X.included(null, function () { this.helper((helper) => { Object.assign(helper, { ... }) }) })`.
 * `extract-ruby-api.rb` files the block's `def`s under `X`
 * (`action_view/test_case.rb:209-217`), so they are credited to `X` here.
 */
function collectIncludedHelperBlockMembers(
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  relPath: string,
  conventions: Conventions,
): { owner: string; methods: MethodInfo[] }[] {
  const out: { owner: string; methods: MethodInfo[] }[] = [];
  for (const stmt of sourceFile.statements) {
    if (!ts.isExpressionStatement(stmt)) continue;
    const owner = includedHookOwner(stmt.expression);
    if (owner === undefined) continue;
    const visit = (node: ts.Node, inHelper: boolean): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
        node.expression.name.text === "helper"
      ) {
        node.arguments.forEach((arg) => visit(arg, true));
        return;
      }
      if (
        inHelper &&
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "Object" &&
        node.expression.name.text === "assign"
      ) {
        for (const arg of node.arguments.slice(1)) {
          if (ts.isObjectLiteralExpression(arg)) {
            out.push({
              owner,
              methods: harvestObjectLiteralMethods(arg, checker, relPath, undefined, conventions),
            });
          }
        }
        return;
      }
      ts.forEachChild(node, (child) => visit(child, inHelper));
    };
    visit(stmt.expression, false);
  }
  return out;
}

function isExportedConst(sourceFile: ts.SourceFile, name: string): boolean {
  return sourceFile.statements.some(
    (stmt) =>
      ts.isVariableStatement(stmt) &&
      isExported(stmt) &&
      stmt.declarationList.declarations.some(
        (decl) => ts.isIdentifier(decl.name) && decl.name.text === name,
      ),
  );
}

/**
 * Does every member this entity declares arrive as a bodyless signature?
 *
 * The settled trails mixin shape declares `interface X` beside `const X = {…}`
 * — the interface types the bodies the literal carries. Interfaces are
 * harvested first, so without this the signature-only half wins the file:name
 * slot and every member scores declaration-only. An entity with ANY bodied
 * member is a real merge target and is left alone.
 */
function isAllBodyless(mod: ClassInfo): boolean {
  const members = [...mod.instanceMethods, ...mod.classMethods];
  return members.length > 0 && members.every((m) => m.bodyless === true);
}

function moduleObjectLiterals(
  sym: ts.Symbol | undefined,
  checker: ts.TypeChecker,
): ts.ObjectLiteralExpression[] {
  const decl = sym?.valueDeclaration ?? sym?.declarations?.[0];
  if (!decl || !ts.isVariableDeclaration(decl) || !decl.initializer) return [];
  const init = unwrapAssertions(decl.initializer);
  if (ts.isObjectLiteralExpression(init)) return [init];
  if (!ts.isCallExpression(init)) return [];
  if (!ts.isIdentifier(init.expression) || init.expression.text !== "defineModule") return [];
  const out: ts.ObjectLiteralExpression[] = [];
  for (const arg of init.arguments) {
    const section = unwrapAssertions(arg);
    if (ts.isObjectLiteralExpression(section)) {
      out.push(section);
      continue;
    }
    if (!ts.isIdentifier(section)) continue;
    const argSym0 = checker.getSymbolAtLocation(section);
    const argSym =
      argSym0 && argSym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(argSym0) : argSym0;
    out.push(...moduleObjectLiterals(argSym, checker));
  }
  return out;
}

function isDefineModuleCall(expr: ts.Expression): expr is ts.CallExpression {
  return (
    ts.isCallExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === "defineModule"
  );
}

/**
 * `flashKeys: ["notice", "alert"] as string[]` — the default a module's
 * `class << self; attr_accessor :flash_keys; end` is assigned
 * (responders/flash_responder.rb:88-93): an array, boolean or numeric literal.
 */
function isAccessorDefault(expr: ts.Expression): boolean {
  const e = unwrapAssertions(expr);
  return (
    ts.isArrayLiteralExpression(e) ||
    ts.isNumericLiteral(e) ||
    e.kind === ts.SyntaxKind.TrueKeyword ||
    e.kind === ts.SyntaxKind.FalseKeyword
  );
}

/** An object-literal value that holds no value yet: `undefined` / `null`, through `as` casts. */
function isUnsetSlot(expr: ts.Expression): boolean {
  const e = unwrapAssertions(expr);
  return (ts.isIdentifier(e) && e.text === "undefined") || e.kind === ts.SyntaxKind.NullKeyword;
}

/**
 * `const ContentTypeStruct = Struct.new("mainType", "subType")`, ruby-compat's
 * `Struct.new` (MRI `rb_struct_s_def`), as the class it answers: one accessor
 * per member, both halves (`Struct.new` defines `main_type` and `main_type=`),
 * and an `initialize` taking each member optionally
 * (mail/parsers/content_type_parser.rb:13). A `class X extends Struct.new(...)`
 * is a class declaration and is read by `extractClass`. A trailing
 * `{ keywordInit: true }` is `Struct.new`'s `keyword_init:` option, not a member.
 */
export function structConstants(sourceFile: ts.SourceFile, file: string): ClassInfo[] {
  const out: ClassInfo[] = [];
  for (const stmt of sourceFile.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
      const call = unwrapAssertions(decl.initializer);
      if (
        !ts.isCallExpression(call) ||
        !ts.isPropertyAccessExpression(call.expression) ||
        !ts.isIdentifier(call.expression.expression) ||
        call.expression.expression.text !== "Struct" ||
        call.expression.name.text !== "new"
      ) {
        continue;
      }
      const last = call.arguments[call.arguments.length - 1];
      const members =
        last && ts.isObjectLiteralExpression(last) ? call.arguments.slice(0, -1) : call.arguments;
      if (members.length === 0 || !members.every(ts.isStringLiteralLike)) continue;
      const line = sourceFile.getLineAndCharacterOfPosition(decl.getStart()).line + 1;
      const names = members.map((a) => (a as ts.StringLiteralLike).text);
      out.push({
        name: decl.name.text,
        file,
        includes: [],
        extends: [],
        instanceMethods: [
          ...names.map((name) => ({ name, visibility: "public" as const, params: [], line, file })),
          {
            name: "constructor",
            visibility: "public" as const,
            params: names.map((name) => ({ name, kind: "optional" as const })),
            line,
            file,
          },
        ],
        classMethods: [],
      });
    }
  }
  return out;
}

/**
 * The object literal of `extend({ ... }, Mod)`, a Ruby module's singleton
 * methods built inline and extended with another module (ruby-compat's
 * `extend`, which answers its first argument): `ContentTypeParser =
 * extend({ parse() {} }, ParserTools)` is `module ContentTypeParser; extend
 * Mail::ParserTools` (mail/parsers/content_type_parser.rb:9-10).
 */
export function extendModuleLiteral(init: ts.Expression): ts.ObjectLiteralExpression | undefined {
  const call = unwrapAssertions(init);
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return undefined;
  if (call.expression.text !== "extend" || call.arguments.length < 2) return undefined;
  const literal = unwrapAssertions(call.arguments[0]);
  return ts.isObjectLiteralExpression(literal) ? literal : undefined;
}

/**
 * The object literal an exported const re-seats under the module's name,
 * `export const FileUtilsExt = fileUtilsExt as typeof fileUtilsExt & Commands`
 * (rake/file-utils-ext.ts), where `fileUtilsExt` is a same-file `const` bound
 * to the literal holding `module FileUtilsExt`'s bodies (rake/file_utils_ext.rb).
 */
function sameFileLiteralAlias(
  init: ts.Expression,
  checker: ts.TypeChecker,
): ts.ObjectLiteralExpression | undefined {
  const ref = unwrapAssertions(init);
  if (!ts.isIdentifier(ref)) return undefined;
  const decl = checker.getSymbolAtLocation(ref)?.valueDeclaration;
  if (!decl || !ts.isVariableDeclaration(decl) || !decl.initializer) return undefined;
  if (decl.getSourceFile() !== init.getSourceFile()) return undefined;
  const literal = unwrapAssertions(decl.initializer);
  return ts.isObjectLiteralExpression(literal) ? literal : undefined;
}

/**
 * Whether an exported const is an object literal cast to the interface that
 * types it, `export const Mail: MailConstants = { new() {} } as unknown as
 * MailConstants` (mail/mail.ts): the literal holds the bodies of the module's
 * singleton methods (mail/mail.rb), so they are credited off the literal and
 * not off the interface the cast names.
 */
function moduleLiteralCast(init: ts.Expression): boolean {
  const literal = unwrapAssertions(init);
  return (
    ((ts.isAsExpression(init) && !ts.isConstTypeReference(init.type)) ||
      ts.isSatisfiesExpression(init)) &&
    ts.isObjectLiteralExpression(literal) &&
    literal.properties.some(
      (p) =>
        ts.isMethodDeclaration(p) ||
        ts.isAccessor(p) ||
        (ts.isPropertyAssignment(p) &&
          (ts.isFunctionExpression(p.initializer) || ts.isArrowFunction(p.initializer))),
    )
  );
}

function unwrapAssertions(expr: ts.Expression): ts.Expression {
  let cur = expr;
  while (ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur)) cur = cur.expression;
  return cur;
}

function blockMethodInfo(
  node: ts.Node,
  name: string,
  body: ts.Expression,
  checker: ts.TypeChecker,
  file: string,
  conventions: Conventions,
): MethodInfo | undefined {
  const fn = unwrapAssertions(body);
  const inline = ts.isFunctionExpression(fn) || ts.isArrowFunction(fn);
  const params = inline ? extractParameters(fn.parameters) : paramsOfCallableRef(fn, checker);
  if (!params) return undefined;
  const optionKeys = inline ? extractOptionKeys(fn.parameters, checker) : undefined;
  const calls = inline ? extractCalls(fn.body, conventions) : undefined;
  const callSeq = inline ? extractCallSeq(fn.body, conventions) : undefined;
  const callArgs = inline ? extractCallArgs(fn.body) : undefined;
  const statement = ts.isExpressionStatement(node.parent) ? node.parent : undefined;
  const noRailsEquivalent = statement ? noRailsEquivalentReason(statement) : undefined;
  const internal = statement ? internalJsDocTagApplies(statement) : false;
  return {
    name,
    visibility: "public",
    params,
    ...(internal ? { internal: true } : {}),
    line: node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1,
    file,
    ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
    ...(optionKeys !== undefined ? { optionKeys } : {}),
    ...(calls !== undefined ? { calls } : {}),
    ...(callSeq !== undefined ? { callSeq } : {}),
    ...(callArgs !== undefined ? { callArgs } : {}),
    ...(inline ? {} : { bodyless: true }),
  };
}

/**
 * The methods a Concern's `X.classMethods((mod) => …)` block (Ruby's
 * `class_methods do … end`) defines on its `mod` parameter. Each `mod.m = fn`
 * and `delegate.call(mod, "m", …)` is one Ruby `def` (or `delegate`) inside the
 * module body.
 */
export function harvestModuleBlockMethods(
  block: ts.Expression,
  checker: ts.TypeChecker,
  file: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
): MethodInfo[] {
  const out: MethodInfo[] = [];
  if (!(ts.isArrowFunction(block) || ts.isFunctionExpression(block))) return out;
  const mod = block.parameters[0]?.name;
  if (!mod || !ts.isIdentifier(mod)) return out;
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && node !== block) return;
    ts.forEachChild(node, visit);
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      ts.isIdentifier(node.left.expression) &&
      node.left.expression.text === mod.text
    ) {
      const method = blockMethodInfo(
        node,
        node.left.name.text,
        node.right,
        checker,
        file,
        conventions,
      );
      if (method) out.push(method);
      return;
    }
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return;
    const receiver = node.expression.expression;
    if (
      ts.isIdentifier(receiver) &&
      receiver.text === "delegate" &&
      node.expression.name.text === "call"
    ) {
      const [self, ...names] = node.arguments;
      if (!self || !ts.isIdentifier(self) || self.text !== mod.text) return;
      for (const delegated of names) {
        if (!ts.isStringLiteralLike(delegated)) continue;
        out.push({
          name: delegated.text,
          visibility: "public",
          params: [{ name: "args", kind: "rest" }],
          line: node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1,
          file,
        });
      }
      return;
    }
  };
  visit(block.body);
  return out;
}

/**
 * A top-level `Host.classMethods((mod) => { … })`: a Concern's
 * `class_methods do … end` (`active_support/concern.rb`), which defines
 * `Host::ClassMethods`.
 */
export function concernClassMethodsBlock(
  expr: ts.Expression,
): { host: string; block: ts.Expression } | undefined {
  if (!ts.isCallExpression(expr) || !ts.isPropertyAccessExpression(expr.expression))
    return undefined;
  if (expr.expression.name.text !== "classMethods") return undefined;
  const host = unwrapAssertions(expr.expression.expression);
  const block = expr.arguments[0];
  if (!ts.isIdentifier(host) || !block) return undefined;
  return { host: host.text, block };
}

/**
 * A top-level `rbModDefineMethod(Klass, "name", function () {})`: Ruby's
 * `class Klass; def name; end; end` reopening a core class
 * (msgpack's core_ext.rb), seated on the class the call names.
 */
function defineMethodSeat(
  expr: ts.Expression,
): { name: ts.StringLiteralLike; body: DefineMethodBody } | undefined {
  if (!ts.isCallExpression(expr) || !ts.isIdentifier(expr.expression)) return undefined;
  if (expr.expression.text !== "rbModDefineMethod") return undefined;
  const [, name, arg] = expr.arguments;
  if (!name || !ts.isStringLiteralLike(name) || !arg) return undefined;
  const body = defineMethodBody(arg);
  if (!body) return undefined;
  return { name, body };
}

type DefineMethodBody = (ts.FunctionExpression | ts.ArrowFunction | ts.MethodDeclaration) & {
  body: ts.ConciseBody;
};

function defineMethodBody(arg: ts.Expression): DefineMethodBody | undefined {
  if (ts.isFunctionExpression(arg) || ts.isArrowFunction(arg)) return arg;
  if (!ts.isObjectLiteralExpression(arg)) return undefined;
  for (const prop of arg.properties) {
    if (!prop.name || !ts.isIdentifier(prop.name) || prop.name.text !== "get") continue;
    if (ts.isMethodDeclaration(prop) && prop.body) return prop as DefineMethodBody;
    if (ts.isPropertyAssignment(prop)) return defineMethodBody(prop.initializer);
  }
  return undefined;
}

/**
 * A top-level `rbModDefineMethod(Klass, "alias", Klass.prototype.original)`:
 * Ruby's `alias :alias :original` in a reopened class
 * (devise's `rails/routes.rb:372`), seated beside the method it names.
 */
function defineMethodAlias(expr: ts.Expression): { name: string; original: string } | undefined {
  if (!ts.isCallExpression(expr) || !ts.isIdentifier(expr.expression)) return undefined;
  if (expr.expression.text !== "rbModDefineMethod") return undefined;
  const [klass, name, body] = expr.arguments;
  if (!klass || !ts.isIdentifier(klass) || !name || !ts.isStringLiteralLike(name)) return undefined;
  if (!body || !ts.isPropertyAccessExpression(body)) return undefined;
  const proto = body.expression;
  if (!ts.isPropertyAccessExpression(proto) || proto.name.text !== "prototype") return undefined;
  if (!ts.isIdentifier(proto.expression) || proto.expression.text !== klass.text) return undefined;
  return { name: name.text, original: body.name.text };
}

/**
 * A top-level `for (const m of ["a", "b"] as const) rbModDefineMethod(Klass, m, fn)`:
 * Ruby's `%i( a b ).each { |m| define_method(m) { … } }`
 * (`connection/tagged_logger_proxy.rb:35-39`), one seat per listed name.
 */
function defineMethodLoop(
  node: ts.ForOfStatement,
): { names: string[]; statement: ts.ExpressionStatement } | undefined {
  const decls = node.initializer;
  if (!ts.isVariableDeclarationList(decls) || decls.declarations.length !== 1) return undefined;
  const loopVar = decls.declarations[0].name;
  if (!ts.isIdentifier(loopVar)) return undefined;
  const list = unwrapAssertions(node.expression);
  if (!ts.isArrayLiteralExpression(list)) return undefined;
  if (!list.elements.every((e) => ts.isStringLiteralLike(e))) return undefined;
  let statement: ts.Statement = node.statement;
  if (ts.isBlock(statement)) {
    if (statement.statements.length !== 1) return undefined;
    statement = statement.statements[0];
  }
  if (!ts.isExpressionStatement(statement)) return undefined;
  const call = statement.expression;
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return undefined;
  if (call.expression.text !== "rbModDefineMethod") return undefined;
  const [, name, body] = call.arguments;
  if (!name || !ts.isIdentifier(name) || name.text !== loopVar.text || !body) return undefined;
  if (!ts.isFunctionExpression(body) && !ts.isArrowFunction(body)) return undefined;
  return { names: list.elements.map((e) => (e as ts.StringLiteralLike).text), statement };
}

function harvestDefineMethodSeat(
  node: ts.ExpressionStatement,
  checker: ts.TypeChecker,
  file: string,
  name: string = defineMethodSeat(node.expression)!.name.text,
  conventions: Conventions,
): MethodInfo {
  const body = defineMethodBody((node.expression as ts.CallExpression).arguments[2])!;
  const optionKeys = extractOptionKeys(body.parameters, checker);
  const calls = extractCalls(body.body, conventions);
  const callSeq = extractCallSeq(body.body, conventions);
  const callArgs = extractCallArgs(body.body);
  const skeleton = extractSkeleton(body.body);
  const noRailsEquivalent = noRailsEquivalentReason(node);
  return {
    name,
    visibility: "public",
    params: extractParameters(body.parameters),
    isStatic: false,
    line: node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1,
    file,
    ...(internalJsDocTagApplies(node) ? { internal: true } : {}),
    ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
    ...(optionKeys !== undefined ? { optionKeys } : {}),
    ...(calls !== undefined ? { calls } : {}),
    ...(callSeq !== undefined ? { callSeq } : {}),
    ...(callArgs !== undefined ? { callArgs } : {}),
    ...(skeleton !== undefined ? { skeleton } : {}),
  };
}

export function harvestObjectLiteralMethods(
  obj: ts.ObjectLiteralExpression,
  checker: ts.TypeChecker,
  file: string,
  dataSlots = false,
  conventions: Conventions = TRAILS_CONVENTIONS,
): MethodInfo[] {
  const out: MethodInfo[] = [];
  const slots = new Set<string>();
  for (const prop of obj.properties) {
    let mname: string | null = null;
    // Params are recoverable for inline method/function forms; identifier
    // references (`qux,` / `foo: NS.bar`) are resolved through the checker to
    // the target function's signature, so an alias-only binding still carries
    // the real arity into the candidate pool.
    let params: ParamInfo[] = [];
    let optionKeys: string[] | null | undefined;
    let optionReads: string[] | undefined;
    let calls: string[] | undefined;
    let callSeq: string[] | undefined;
    let callArgs: CallSite[] | undefined;
    let skeleton: string[] | undefined;
    let writer = false;
    // `{ qux }` / `{ foo: NS.bar }` — see MethodInfo.bodyless.
    let bodyless = false;
    let aliasOf: string | undefined;
    let internal = internalJsDocTagApplies(prop);
    let noRailsEquivalent = noRailsEquivalentReason(prop);
    // A receipt read off the TARGET declaration (below) allows the name here but
    // was not written here: `extend(Base, { delete: _Persistence.deleteRow })`
    // must not report `deleteRow`'s receipt as a redundant tag on base.ts, where
    // Rails' `delete` already allows the key.
    const writtenOnProp = noRailsEquivalent !== undefined;
    let target: ts.Symbol | undefined;
    const propMissingRailsCalls = missingRailsCallTags(prop);
    const propMissingRailsArgs = missingRailsArgsTags(prop);
    const propMissingRailsNames = missingRailsNameTags(prop);
    const declaredHere =
      file === "" || prop.getSourceFile().fileName.replace(/\\/g, "/").endsWith(`/${file}`);
    const propInventedArms = declaredHere ? inventedArmTags(prop) : undefined;
    const propMissingRailsRaises = declaredHere ? missingRailsRaiseTags(prop) : undefined;
    const propMissingRailsCallReasons = missingRailsCallTagReasons(prop);
    const propMissingRailsArgsReasons = missingRailsArgsTagReasons(prop);
    if (
      ts.isMethodDeclaration(prop) &&
      prop.name &&
      (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) || isModuleHookName(prop.name))
    ) {
      mname = ts.isComputedPropertyName(prop.name) ? prop.name.getText() : prop.name.text;
      params = extractParameters(prop.parameters);
      optionKeys = extractOptionKeys(prop.parameters, checker);
      optionReads = extractOptionReads(prop.parameters, prop.body);
      calls = extractCalls(prop.body, conventions);
      callSeq = extractCallSeq(prop.body, conventions);
      callArgs = extractCallArgs(prop.body);
      skeleton = extractSkeleton(prop.body);
    } else if (ts.isShorthandPropertyAssignment(prop)) {
      mname = prop.name.text;
      bodyless = true;
      params = paramsOfCallableRef(prop.name, checker) ?? [];
      const valueSymbol = checker.getShorthandAssignmentValueSymbol(prop);
      internal ||= isInternalSymbol(valueSymbol, checker);
      noRailsEquivalent ??= noRailsEquivalentOfSymbol((target = valueSymbol), checker);
    } else if (ts.isGetAccessorDeclaration(prop) && prop.name && ts.isIdentifier(prop.name)) {
      mname = prop.name.text;
      calls = extractCalls(prop.body, conventions);
      callSeq = extractCallSeq(prop.body, conventions);
      callArgs = extractCallArgs(prop.body);
      skeleton = extractSkeleton(prop.body);
    } else if (ts.isSetAccessorDeclaration(prop) && prop.name && ts.isIdentifier(prop.name)) {
      mname = prop.name.text;
      writer = true;
      params = extractParameters(prop.parameters);
      calls = extractCalls(prop.body, conventions) ?? (prop.body && []);
      callSeq = extractCallSeq(prop.body, conventions);
      callArgs = extractCallArgs(prop.body);
      skeleton = extractSkeleton(prop.body) ?? (prop.body && []);
    } else if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name)) {
      const init = prop.initializer;
      if (ts.isFunctionExpression(init) || ts.isArrowFunction(init)) {
        mname = prop.name.text;
        params = extractParameters(init.parameters);
        optionKeys = extractOptionKeys(init.parameters, checker);
        optionReads = extractOptionReads(init.parameters, init.body);
        calls = extractCalls(init.body, conventions);
        callSeq = extractCallSeq(init.body, conventions);
        callArgs = extractCallArgs(init.body);
        skeleton = extractSkeleton(init.body);
      } else if (
        isUnsetSlot(init) &&
        checker.getNonNullableType(checker.getTypeAtLocation(prop.name)).getCallSignatures()
          .length === 0
      ) {
        // `controller: undefined as T | undefined` — a module's `attr_accessor`
        // slot, credited as a class field is (see the PropertyDeclaration arm).
        // A holder with no methods (`{ klass: null }`) is state, not a module.
        mname = prop.name.text;
        slots.add(mname);
      } else if (
        (dataSlots || isAccessorDefault(init)) &&
        !/^[A-Z]/.test(prop.name.text) &&
        !ts.isStringLiteralLike(unwrapAssertions(init)) &&
        checker.getNonNullableType(checker.getTypeAtLocation(prop.name)).getCallSignatures()
          .length === 0
      ) {
        mname = prop.name.text;
        slots.add(mname);
      } else {
        // `foo: bar` / `foo: NS.bar` — count if the RHS resolves to a
        // callable. Catches `readAttributeForValidation:
        // _Validations.readAttributeForValidation` etc.
        const resolved = paramsOfCallableRef(init, checker);
        if (resolved) {
          mname = prop.name.text;
          bodyless = true;
          params = resolved;
          if (ts.isIdentifier(init) && init.text !== mname) {
            const target = checker.getSymbolAtLocation(init);
            const decl = target?.valueDeclaration ?? target?.declarations?.[0];
            if (decl && decl.getSourceFile() === prop.getSourceFile()) aliasOf = init.text;
          }
          internal ||= isInternalCallableRef(init, checker);
          noRailsEquivalent ??= noRailsEquivalentOfSymbol(
            checker.getSymbolAtLocation(init),
            checker,
          );
        }
      }
    }
    if (!mname) continue;
    // Load-bearing, not a restatement of the branches above: for a shorthand or
    // `foo: NS.bar`, `internal` comes from the TARGET declaration while the
    // reason may have been written on the PROPERTY. Without this the entry
    // carries `internal: true` alongside a receipt the scorer then never reads.
    if (noRailsEquivalent !== undefined) internal = false;
    const line = prop.getSourceFile().getLineAndCharacterOfPosition(prop.getStart()).line + 1;
    out.push({
      name: mname,
      visibility: "public",
      params,
      line,
      file,
      ...(internal ? { internal: true } : {}),
      ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
      ...(noRailsEquivalent !== undefined && !writtenOnProp
        ? { noRailsEquivalentInherited: true, ...receiptFileOf(target, prop, file, checker) }
        : {}),
      ...(optionKeys !== undefined ? { optionKeys } : {}),
      ...(optionKeys != null && optionReads !== undefined ? { optionReads } : {}),
      ...(calls !== undefined ? { calls } : {}),
      ...(callSeq !== undefined ? { callSeq } : {}),
      ...(callArgs !== undefined ? { callArgs } : {}),
      ...(skeleton !== undefined ? { skeleton } : {}),
      ...(propMissingRailsCalls !== undefined ? { missingRailsCalls: propMissingRailsCalls } : {}),
      ...(propMissingRailsArgs !== undefined ? { missingRailsArgs: propMissingRailsArgs } : {}),
      ...(propMissingRailsNames !== undefined ? { missingRailsNames: propMissingRailsNames } : {}),
      ...(propInventedArms !== undefined ? { inventedArms: propInventedArms } : {}),
      ...(propMissingRailsRaises !== undefined
        ? { missingRailsRaises: propMissingRailsRaises }
        : {}),
      ...(propMissingRailsCallReasons !== undefined
        ? { missingRailsCallReasons: propMissingRailsCallReasons }
        : {}),
      ...(propMissingRailsArgsReasons !== undefined
        ? { missingRailsArgsReasons: propMissingRailsArgsReasons }
        : {}),
      ...(writer ? { writer: true } : {}),
      ...(bodyless ? { bodyless: true } : {}),
      ...(aliasOf !== undefined ? { aliasOf } : {}),
      ...(ts.isMethodDeclaration(prop) && prop.asteriskToken ? { generator: true } : {}),
    });
  }
  return out.every((m) => slots.has(m.name)) ? [] : out;
}

function receiptFileOf(
  symbol: ts.Symbol | undefined,
  prop: ts.Node,
  file: string,
  checker: ts.TypeChecker,
): { receiptFile?: string } {
  const from = prop.getSourceFile().fileName;
  if (symbol === undefined || !from.endsWith(`/${file}`)) return {};
  const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const declared = target.declarations?.[0]?.getSourceFile().fileName;
  const root = from.slice(0, -file.length);
  return declared?.startsWith(root) === true ? { receiptFile: declared.slice(root.length) } : {};
}

function isMixinHook(name: string): boolean {
  return name === "[included]" || name === "[extended]";
}

function isModuleHookName(name: ts.PropertyName): name is ts.ComputedPropertyName {
  return (
    ts.isComputedPropertyName(name) &&
    ts.isIdentifier(name.expression) &&
    ["included", "extended", "inherited"].includes(name.expression.text)
  );
}

/**
 * Credit a mixin object-literal PROPERTY by its key.
 *
 * The `include(Host, Mod)` mixin shape (docs/porting/modules.md, _Module mixins_) lists the
 * ported bodies in an exported object literal, and the file-function walker
 * harvests `function` DECLARATIONS — so a member whose Rails name can only be
 * spelled as a property key scores declaration-only even though its body ships:
 *
 * - `with: withCte` (relation/query-methods.ts) — `def with(*args)`
 *   (query_methods.rb:493). `function with()` is not writable: `with` is a
 *   reserved word in strict mode, and every module is strict.
 * - `excluding,` / `without,` — `def excluding(*records)` with
 *   `alias without excluding` (query_methods.rb:1574). trails ports the shared
 *   Ruby body once as `excludingWithCallee(callee)` and binds both names from
 *   it, which is why neither name is a `function` declaration.
 *
 * Narrow by construction, the same way the other credit arms are: the property
 * value must be an identifier resolving IN THIS FILE to something the checker
 * says is callable. An imported binding, a non-function const, or any other
 * expression credits nothing, and the caller drops a key the file-function
 * walker already credited so nothing can be counted twice.
 */
export function creditMixinObjectLiteralKeys(
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  relPath: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
): MethodInfo[] {
  const out: MethodInfo[] = [];
  for (const node of sourceFile.statements) {
    if (!ts.isVariableStatement(node) || !isExported(node)) continue;
    for (const decl of node.declarationList.declarations) {
      if (!decl.name || !ts.isIdentifier(decl.name)) continue;
      if (isConstantCaseName(decl.name.text)) continue;
      if (!decl.initializer) continue;
      const init = unwrapAssertions(decl.initializer);
      if (!ts.isObjectLiteralExpression(init)) continue;
      for (const prop of init.properties) {
        let name: string;
        let value: ts.Identifier;
        // A shorthand's own name symbol is the PROPERTY, not what it binds, so
        // the value symbol has to come off the checker's shorthand accessor.
        let valueSymbol: ts.Symbol | undefined;
        if (ts.isShorthandPropertyAssignment(prop)) {
          name = prop.name.text;
          value = prop.name;
          valueSymbol = checker.getShorthandAssignmentValueSymbol(prop);
        } else if (
          ts.isPropertyAssignment(prop) &&
          ts.isIdentifier(prop.name) &&
          ts.isIdentifier(prop.initializer)
        ) {
          name = prop.name.text;
          value = prop.initializer;
          valueSymbol = checker.getSymbolAtLocation(prop.initializer);
        } else {
          continue;
        }
        const target = localCallableDeclaration(valueSymbol, value, checker, sourceFile);
        if (!target) continue;
        const line = prop.getSourceFile().getLineAndCharacterOfPosition(prop.getStart()).line + 1;
        const body = ts.isFunctionDeclaration(target) ? target.body : undefined;
        const calls = body && extractCalls(body, conventions);
        const callSeq = body && extractCallSeq(body, conventions);
        const callArgs = body && extractCallArgs(body);
        out.push({
          name,
          visibility: "public",
          params: paramsOfCallableRef(value, checker) ?? [],
          isStatic: false,
          line,
          file: relPath,
          ...(value.text !== name ? { aliasOf: value.text } : {}),
          ...(calls !== undefined ? { calls } : {}),
          ...(callSeq !== undefined ? { callSeq } : {}),
          ...(callArgs !== undefined ? { callArgs } : {}),
        });
      }
    }
  }
  return out;
}

/**
 * The declaration `sym` names, when it lives in `sourceFile` and the checker
 * says it is callable — a `function` declaration, or a `const` bound to a
 * function-valued expression (an arrow, a function expression, or a call to a
 * factory such as `excludingWithCallee("without")`). Anything else, an import
 * included, returns undefined so the caller credits nothing.
 */
function localCallableDeclaration(
  sym: ts.Symbol | undefined,
  id: ts.Identifier,
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
): ts.FunctionDeclaration | ts.VariableDeclaration | undefined {
  const decl = sym?.valueDeclaration ?? sym?.declarations?.[0];
  if (!decl || decl.getSourceFile() !== sourceFile) return undefined;
  if (!ts.isFunctionDeclaration(decl) && !ts.isVariableDeclaration(decl)) return undefined;
  if (checker.getTypeAtLocation(id).getCallSignatures().length === 0) return undefined;
  return decl;
}

/** `perf: true` when the declaration carries a `@perf` tag (`CLAUDE.md § "Speed"`). */
function perfTagOf(node: ts.Node): Partial<MethodInfo> {
  return ts.getJSDocTags(node).some((t) => t.tagName.text === "perf") ? { perf: true } : {};
}

/**
 * The `@missingRailsCall` / `@missingRailsArgs` receipts on a file-local
 * helper. A helper Rails extracts as a private method is a call-gate
 * population member like any other, so the tag that stands in for a baseline
 * row has to reach the artifact from here too.
 */
function missingRailsTagsOf(node: ts.Node): Partial<MethodInfo> {
  const calls = missingRailsCallTags(node);
  const args = missingRailsArgsTags(node);
  const names = missingRailsNameTags(node);
  const arms = inventedArmTags(node);
  const raises = missingRailsRaiseTags(node);
  const callReasons = missingRailsCallTagReasons(node);
  const argReasons = missingRailsArgsTagReasons(node);
  return {
    ...(calls !== undefined ? { missingRailsCalls: calls } : {}),
    ...(args !== undefined ? { missingRailsArgs: args } : {}),
    ...(names !== undefined ? { missingRailsNames: names } : {}),
    ...(arms !== undefined ? { inventedArms: arms } : {}),
    ...(raises !== undefined ? { missingRailsRaises: raises } : {}),
    ...(callReasons !== undefined ? { missingRailsCallReasons: callReasons } : {}),
    ...(argReasons !== undefined ? { missingRailsArgsReasons: argReasons } : {}),
  };
}

function fileLocalReceiptOf(node: ts.Node): Partial<MethodInfo> {
  const noRailsEquivalent = noRailsEquivalentReason(node);
  return noRailsEquivalent !== undefined ? { noRailsEquivalent } : {};
}

export function extractFileLocalHelpers(
  node: ts.FunctionDeclaration | ts.VariableStatement,
  relPath: string,
): MethodInfo[] {
  const out: MethodInfo[] = [];

  if (ts.isFunctionDeclaration(node)) {
    if (!node.name) return out;
    if (isNotImplementedStub(node.body)) return out;
    const line = node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const callArgs = extractCallArgs(node.body);
    const skeleton = extractSkeleton(node.body);
    out.push({
      name: node.name.text,
      visibility: "private",
      params: extractParameters(node.parameters),
      isStatic: false,
      line,
      file: relPath,
      internal: true,
      ...fileLocalReceiptOf(node),
      ...perfTagOf(node),
      ...(callArgs !== undefined ? { callArgs } : {}),
      ...(skeleton !== undefined ? { localSkeleton: skeleton } : {}),
      ...missingRailsTagsOf(node),
    });
    return out;
  }

  for (const decl of node.declarationList.declarations) {
    if (!ts.isIdentifier(decl.name)) continue;
    const init = decl.initializer;
    if (!init) continue;
    if (ts.isIdentifier(init)) {
      const target = node
        .getSourceFile()
        .statements.find(
          (s): s is ts.FunctionDeclaration =>
            ts.isFunctionDeclaration(s) && s.name?.text === init.text && s.body !== undefined,
        );
      if (!target) continue;
      out.push({
        name: decl.name.text,
        visibility: "private",
        params: extractParameters(target.parameters),
        isStatic: false,
        line: decl.getSourceFile().getLineAndCharacterOfPosition(decl.getStart()).line + 1,
        file: relPath,
        internal: true,
        bodyless: true,
        aliasOf: init.text,
      });
      continue;
    }
    if (!ts.isArrowFunction(init) && !ts.isFunctionExpression(init)) continue;
    if (isNotImplementedStub(init.body)) continue;
    const line = decl.getSourceFile().getLineAndCharacterOfPosition(decl.getStart()).line + 1;
    const callArgs = extractCallArgs(init.body);
    const skeleton = extractSkeleton(init.body);
    out.push({
      name: decl.name.text,
      visibility: "private",
      params: extractParameters(init.parameters),
      isStatic: false,
      line,
      file: relPath,
      internal: true,
      ...fileLocalReceiptOf(node),
      ...perfTagOf(node),
      ...(callArgs !== undefined ? { callArgs } : {}),
      ...(skeleton !== undefined ? { localSkeleton: skeleton } : {}),
      ...missingRailsTagsOf(node),
    });
  }
  return out;
}

export function isNotImplementedStub(body: ts.Node | undefined): boolean {
  if (!body || !ts.isBlock(body)) return false;
  if (body.statements.length !== 1) return false;
  const stmt = body.statements[0];
  if (!ts.isThrowStatement(stmt)) return false;
  const expr = stmt.expression;
  if (!ts.isNewExpression(expr)) return false;
  const callee = expr.expression;
  return ts.isIdentifier(callee) && callee.text === "NotImplementedError";
}

export function resolveRelModule(fromRel: string, spec: string): string | null {
  if (!spec.startsWith("./") && !spec.startsWith("../")) return null;
  const fromDir = path.posix.dirname(fromRel);
  // Strip .js / .ts extension; api-compare keys use .ts paths.
  const withoutExt = spec.replace(/\.(js|ts)$/, "");
  return path.posix.normalize(path.posix.join(fromDir, withoutExt)) + ".ts";
}

/**
 * Extract one exported class into a `ClassInfo`.
 *
 * `srcDir` is what lets the `extends` clause be recorded as a declaring file
 * (`superclassFile`) and not just a bare short name — sibling adapter
 * directories declare same-named classes, and a consumer given only the name
 * has to guess. Omit it (tests compiling a single virtual file) and the
 * superclass is still recorded by name, without the file.
 */
/**
 * The `Ns.Name = class Name { ... }` statement form of a class declaration:
 * a named class expression assigned to a property of a namespace object
 * (`ActiveRecord.Point` beside the exported `OID::Point` in `oid/point.ts`).
 * The caller keys it by `seat`, so it never overwrites the file's exported
 * class of the same short name.
 */
export function seatedClassExpression(
  node: ts.ExpressionStatement,
): { seat: string; cls: ts.ClassExpression } | undefined {
  const expr = node.expression;
  if (!ts.isBinaryExpression(expr) || expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) {
    return undefined;
  }
  if (!ts.isPropertyAccessExpression(expr.left)) return undefined;
  if (!ts.isClassExpression(expr.right) || !expr.right.name) return undefined;
  return { seat: expr.left.getText(), cls: expr.right };
}

/**
 * The node TypeScript binds the doc block of an `Ns.Name = class Name` statement
 * to: the statement, or, where it opens with a parenthesis
 * (`(Ns as { Name: unknown }).Name = …`), that parenthesized expression.
 */
export function seatDocNode(node: ts.ExpressionStatement): ts.Node {
  const first = node.getFirstToken();
  return first?.kind === ts.SyntaxKind.OpenParenToken ? first.parent : node;
}

/**
 * A nested Ruby module ported as a plain-object module on a static property
 * (`class V7_0 { static TableDefinition = { ... } }`,
 * `migration/compatibility.rb:70-96`). Keyed by the dotted seat, as a nested
 * class expression is.
 */
export function staticModuleInstances(
  node: ts.ClassDeclaration | ts.ClassExpression,
  seat: string,
): { seat: string; name: string; init: ts.Expression }[] {
  const found: { seat: string; name: string; init: ts.Expression }[] = [];
  for (const member of node.members) {
    if (!ts.isPropertyDeclaration(member) || !ts.isIdentifier(member.name)) continue;
    if (!member.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)) continue;
    if (!member.initializer) continue;
    found.push({
      seat: `${seat}.${member.name.text}`,
      name: member.name.text,
      init: member.initializer,
    });
  }
  return found;
}

/**
 * A nested Ruby class ported as a named class expression on a static property
 * (`class Scanner { static Scanner = class Scanner { ... } }`, the only way TS
 * lets `Journey::Scanner::Scanner` share its outer class's name). Keyed by the
 * dotted seat so it never overwrites the outer class; recurses for deeper
 * nesting. A `static CONST = new (class { ... })()` member is hosted the same
 * way, on a class named after the constant. An anonymous class expression
 * takes its field's name, as NamedEvaluation gives it at run time.
 */
export function staticClassExpressions(
  node: ts.ClassDeclaration | ts.ClassExpression,
  seat: string,
): { seat: string; cls: ts.ClassExpression; name?: string; conditional?: true }[] {
  const found: { seat: string; cls: ts.ClassExpression; name?: string; conditional?: true }[] = [];
  for (const member of node.members) {
    if (!ts.isPropertyDeclaration(member) || !ts.isIdentifier(member.name)) continue;
    if (!member.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)) continue;
    const init = member.initializer;
    const nestedSeat = `${seat}.${member.name.text}`;
    const instantiated = init && instantiatedClassExpression(init);
    if (instantiated) {
      found.push({ seat: nestedSeat, cls: instantiated, name: member.name.text });
      continue;
    }
    const cls = init && conditionalClassExpression(init);
    if (!cls) continue;
    const conditional = cls !== unwrapParens(init) ? { conditional: true as const } : {};
    const named = cls.name ? {} : { name: member.name.text };
    found.push(
      { seat: nestedSeat, cls, ...named, ...conditional },
      ...staticClassExpressions(cls, nestedSeat),
    );
  }
  return found;
}

/**
 * The class expression of an initializer, or of a branch of a conditional
 * one: Ruby's `Name = cond ? Other : Class.new { ... }` (mini_mime's
 * `PReadFile`), where Ruby defines whichever arm the guard picks.
 */
function unwrapParens(init: ts.Expression): ts.Expression {
  let expr = init;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  return expr;
}

function conditionalClassExpression(init: ts.Expression): ts.ClassExpression | undefined {
  const expr = unwrapParens(init);
  if (ts.isClassExpression(expr)) return expr;
  if (!ts.isConditionalExpression(expr)) return undefined;
  return conditionalClassExpression(expr.whenTrue) ?? conditionalClassExpression(expr.whenFalse);
}

/**
 * The class of a `new (class { ... })()` initializer: Ruby's
 * `CONST = Class.new do ... end.new`, an instance of an anonymous class, which
 * the Ruby extractor hosts on a class named after the constant.
 */
function instantiatedClassExpression(init: ts.Expression): ts.ClassExpression | undefined {
  if (!ts.isNewExpression(init)) return undefined;
  let cls: ts.Expression = init.expression;
  while (ts.isParenthesizedExpression(cls)) cls = cls.expression;
  return ts.isClassExpression(cls) ? cls : undefined;
}

/** The `export const Name = class Name { ... }` form of a class declaration. */
export function constClassExpression(
  node: ts.VariableStatement,
): { seat: string; cls: ts.ClassExpression } | undefined {
  const [decl, ...rest] = node.declarationList.declarations;
  if (!decl || rest.length > 0 || !ts.isIdentifier(decl.name)) return undefined;
  if (!(node.declarationList.flags & ts.NodeFlags.Const)) return undefined;
  const init = decl.initializer;
  if (!init || !ts.isClassExpression(init) || !init.name) return undefined;
  return { seat: decl.name.text, cls: init };
}

/**
 * `(super.new<T>).call(...)`: the parentheses and type arguments of an
 * instantiation expression type the receiver and are no part of the call, so
 * the receiver is described as the bare `super.new`.
 */
function skipInstantiation(node: ts.Expression): ts.Expression {
  let expr = node;
  while (ts.isParenthesizedExpression(expr) || ts.isExpressionWithTypeArguments(expr)) {
    expr = expr.expression;
  }
  return expr;
}

/**
 * RFC 0234 § Design 2(a): where `initialize` does async work, the class keeps
 * the synchronous part in a `protected` constructor and the rest in
 * `static async new`, which builds the object with `new this(...)` or
 * `rbClassNewInstance(this, ...)`. The two together are Ruby's
 * `ClassMethods#new` then `initialize`, so a `static new` beside a non-public
 * constructor that carries `@inlinedFrom` tags or builds through
 * `rbClassNewInstance(this, ...)` hands its tags and body to the constructor,
 * which the call gates and `parity:api:inlined` pair with `initialize`. The
 * constructor's own body is spliced in where `static new` builds the object,
 * so what runs before it is the head of the chain, as a `ClassMethods#new`
 * segment is, and what runs after it is the tail, and the building call itself
 * is dropped. The `static new` member keeps no body of its own to compare.
 * A subclass whose `initialize` adds async work builds through
 * `super.new.call(this, ...)`, which folds the same way: its constructor makes
 * the `super` call `initialize` makes.
 */
export function foldStaticNewIntoConstructor(
  instanceMethods: MethodInfo[],
  classMethods: MethodInfo[],
): void {
  const staticNew = classMethods.find((m) => m.name === "new");
  const ctor = instanceMethods.find((m) => m.name === "constructor");
  if (staticNew === undefined || ctor === undefined || ctor.visibility === "public") return;
  const superNew = staticNew.callArgs?.find(
    (c) => c.name === "call" && c.recv === "call:new" && c.args[0] === "id:this",
  );
  if (superNew !== undefined) {
    const join = (seq: string[] | undefined, at: number, token: string) =>
      at < 0 ? seq : [...seq!.slice(0, at), token, ...seq!.slice(at + 2)];
    staticNew.calls = [
      ...staticNew.calls!.filter((c) => c !== "new" && c !== "call"),
      "constructor",
    ];
    staticNew.callSeq = join(
      staticNew.callSeq,
      staticNew.callSeq?.findIndex((c, i, seq) => c === "new" && seq[i + 1] === "call") ?? -1,
      "constructor",
    );
    staticNew.skeleton = join(
      staticNew.skeleton,
      staticNew.skeleton?.findIndex((t, i, all) => t === "ref:new" && all[i + 1] === "ref:call") ??
        -1,
      "new:this",
    );
    staticNew.callArgs = staticNew.callArgs!.map((c) =>
      c === superNew ? { ...c, name: "constructor" } : c,
    );
  }
  const tags = staticNew.inlinedFrom;
  const buildsThis = staticNew.callArgs?.some(
    (c) => c.name === "rbClassNewInstance" && c.args[0] === "id:this",
  );
  if (tags === undefined && buildsThis !== true && superNew === undefined) return;
  if (tags !== undefined) {
    ctor.inlinedFrom = [
      ...tags.filter((tag) => tag.hook === "new"),
      ...(ctor.inlinedFrom ?? []),
      ...tags.filter((tag) => tag.hook !== "new"),
    ];
  }
  const splice = <T>(outer: T[] | undefined, inner: T[] | undefined, isNew: (x: T) => boolean) => {
    if (outer === undefined) return inner;
    const at = outer.findIndex(isNew);
    if (at < 0) return [...outer, ...(inner ?? [])];
    return [...outer.slice(0, at), ...(inner ?? []), ...outer.slice(at + 1)];
  };
  if (staticNew.calls !== undefined) {
    const own = new Set(ctor.calls ?? []);
    const args = staticNew.callArgs ?? [];
    const at = args.findIndex((c) => NEW_CALLS.has(c.name));
    const builder = at < 0 ? undefined : args[at].name;
    const again = args.some((c, i) => i !== at && c.name === builder);
    const added = staticNew.calls.filter((c) => c !== builder || again || own.has(c));
    ctor.calls = [...new Set([...own, ...added])].sort();
  }
  ctor.callSeq = splice(staticNew.callSeq, ctor.callSeq, (c) => NEW_CALLS.has(c));
  ctor.callArgs = splice(staticNew.callArgs, ctor.callArgs, (c) => NEW_CALLS.has(c.name));
  ctor.skeleton = splice(
    staticNew.skeleton,
    ctor.skeleton,
    (t) => t.startsWith("new:") || t === "ref:rbClassNewInstance",
  );
  if (staticNew.assignedIvars !== undefined) ctor.assignedIvars = staticNew.assignedIvars;
  for (const key of [
    "inlinedFrom",
    "assignedIvars",
    "calls",
    "callSeq",
    "callArgs",
    "skeleton",
  ] as const) {
    delete staticNew[key];
  }
  staticNew.foldedIntoConstructor = true;
}

/**
 * The class descends from activerecord's `Base`, so a `declare`d field on it
 * types a generated attribute reader (docs/porting/attribute-readers.md § "Generated attribute readers
 * are properties"), spelled as its column.
 */
function extendsRecordBase(
  node: ts.ClassDeclaration | ts.ClassExpression,
  checker: ts.TypeChecker,
): boolean {
  const seen = new Set<ts.Type>();
  const walk = (type: ts.Type): boolean => {
    if (seen.has(type)) return false;
    seen.add(type);
    const decl = type.getSymbol()?.declarations?.[0];
    if (
      decl !== undefined &&
      type.getSymbol()?.name === "Base" &&
      /activerecord\/(lib|dist)\/base\.(d\.)?ts$/.test(decl.getSourceFile().fileName)
    ) {
      return true;
    }
    return (type.isClassOrInterface() ? checker.getBaseTypes(type) : []).some(walk);
  };
  const type = checker.getTypeAtLocation(node);
  return type.isClassOrInterface() && checker.getBaseTypes(type).some(walk);
}

function isClassModule(node: ts.ClassDeclaration | ts.ClassExpression): boolean {
  return node.members.some(
    (m) =>
      ts.isPropertyDeclaration(m) &&
      ts.isComputedPropertyName(m.name) &&
      ts.isIdentifier(m.name.expression) &&
      m.name.expression.text === "classModule" &&
      m.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword) === true,
  );
}

function isThisReceiver(node: ts.Expression): boolean {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return isThisReceiver(node.expression);
  }
  return node.kind === ts.SyntaxKind.ThisKeyword;
}

function overridesColumnReader(member: ts.GetAccessorDeclaration, name: string): boolean {
  const reads = (node: ts.Node): boolean =>
    (ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "get" &&
      isThisReceiver(node.expression.expression) &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text === name) ||
    ts.forEachChild(node, (child) => reads(child) || undefined) === true;
  return member.body !== undefined && reads(member.body);
}

export function extractClass(
  node: ts.ClassDeclaration | ts.ClassExpression,
  checker: ts.TypeChecker,
  file: string,
  srcDir?: string,
  name: string | undefined = node.name?.text,
  conventions: Conventions = TRAILS_CONVENTIONS,
): ClassInfo | null {
  if (!name) return null;

  let superclass: string | undefined;
  let superclassFile: string | undefined;
  if (node.heritageClauses) {
    for (const clause of node.heritageClauses) {
      if (clause.token === ts.SyntaxKind.ExtendsKeyword) {
        let expr = clause.types[0] && unwrapTsExpression(clause.types[0].expression);
        if (!expr) continue;
        while (ts.isNonNullExpression(expr)) expr = unwrapTsExpression(expr.expression);
        if (
          ts.isCallExpression(expr) &&
          ts.isPropertyAccessExpression(expr.expression) &&
          expr.expression.name.text === "get"
        ) {
          expr = expr.expression.expression;
        }
        superclass = ts.isIdentifier(expr)
          ? importedName(expr, node.getSourceFile())
          : expr.getText();
        if (srcDir !== undefined) {
          superclassFile = declaringFile(resolveDeclarationSymbol(checker, expr), srcDir);
        }
      }
    }
  }

  const instanceMethods: MethodInfo[] = [];
  const classMethods: MethodInfo[] = [];
  const includes: string[] = [];
  const extendsArr: string[] = [];
  // One-level helper-delegation resolution: `method → helper it delegates to`
  // (filled during the member loop) plus every same-class INSTANCE method's
  // direct calls, unioned in a post-pass below so a delegating method inherits
  // its helper's call-set. Keyed instance-only because `this.helper(...)`
  // dispatches to an instance method — a same-named static method has a separate
  // `Class.helper(...)` call site and must not be merged in.
  const delegations: { method: MethodInfo; helper: string }[] = [];
  const instanceCallsByName = new Map<string, string[]>();
  const delegationTargets = new Set<string>();

  if (node.heritageClauses) {
    for (const clause of node.heritageClauses) {
      if (clause.token === ts.SyntaxKind.ImplementsKeyword) {
        for (const type of clause.types) {
          includes.push(type.expression.getText());
        }
      }
    }
  }

  for (const member of node.members) {
    const memberName = getMemberName(member);
    const visibility = memberVisibility(member);
    const internal = visibility !== "public" || internalJsDocTagApplies(member);
    const noRailsEquivalent = noRailsEquivalentReason(member);
    const memberMissingRailsCalls = missingRailsCallTags(member);
    const memberMissingRailsArgs = missingRailsArgsTags(member);
    const memberMissingRailsNames = missingRailsNameTags(member);
    const memberInventedArms = inventedArmTags(member);
    const memberMissingRailsRaises = missingRailsRaiseTags(member);
    const memberMissingRailsCallReasons = missingRailsCallTagReasons(member);
    const memberMissingRailsArgsReasons = missingRailsArgsTagReasons(member);
    const inlinedFrom = inlinedFromTags(member);
    const tagged = {
      ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
      ...perfTagOf(member),
      ...(memberMissingRailsCalls !== undefined
        ? { missingRailsCalls: memberMissingRailsCalls }
        : {}),
      ...(memberMissingRailsArgs !== undefined ? { missingRailsArgs: memberMissingRailsArgs } : {}),
      ...(memberMissingRailsNames !== undefined
        ? { missingRailsNames: memberMissingRailsNames }
        : {}),
      ...(memberInventedArms !== undefined ? { inventedArms: memberInventedArms } : {}),
      ...(memberMissingRailsRaises !== undefined
        ? { missingRailsRaises: memberMissingRailsRaises }
        : {}),
      ...(memberMissingRailsCallReasons !== undefined
        ? { missingRailsCallReasons: memberMissingRailsCallReasons }
        : {}),
      ...(memberMissingRailsArgsReasons !== undefined
        ? { missingRailsArgsReasons: memberMissingRailsArgsReasons }
        : {}),
      ...(inlinedFrom !== undefined
        ? { inlinedFrom, assignedIvars: constructorAssignedFields(node) }
        : {}),
    };
    const isStatic = hasModifier(member, ts.SyntaxKind.StaticKeyword);
    const line = member.getSourceFile().getLineAndCharacterOfPosition(member.getStart()).line + 1;

    if (ts.isMethodDeclaration(member) && memberName) {
      const params = extractParameters(member.parameters);
      const optionKeys = extractOptionKeys(member.parameters, checker);
      const optionReads = extractOptionReads(member.parameters, member.body);
      // A host-class method whose whole body is a trivial delegation to a
      // same-named module function pulled in via a namespace import — e.g.
      // `buildJoins(arel) { _qm.buildJoins.call(this, arel); }` in relation.ts,
      // where the real port lives in relation/query-methods.ts — is a Rails-layout
      // wrapper (kept so parity:api finds the method where Rails declares it,
      // see PR #4676), NOT a second body. Its extracted call-set is just the
      // delegate name, so comparing it flags every Ruby call as phantom-missing
      // (double-attribution). Suppress the wrapper's call-set so the canonical
      // module-function candidate is the one compared; the method name still
      // counts for presence/arity parity.
      const suppressed = namespaceSelfDelegationName(member.body, checker) === memberName;
      const calls = suppressed ? undefined : extractCalls(member.body, conventions);
      const callSeq = suppressed ? undefined : extractCallSeq(member.body, conventions);
      const callArgs = suppressed ? undefined : extractCallArgs(member.body);
      const skeleton = suppressed ? undefined : extractSkeleton(member.body);
      const shapeTokens = suppressed ? undefined : extractShapeTokens(member.body);
      const delegatesTo = delegationTargetName(member.body, memberName, name, checker);
      if (delegatesTo) delegationTargets.add(delegatesTo);
      const method: MethodInfo = {
        name: memberName,
        visibility,
        params,
        line,
        file,
        isStatic,
        ...(internal ? { internal: true } : {}),
        ...tagged,
        ...(signatureReturnsVoid(member, checker) ? { returnsVoid: true } : {}),
        ...(member.asteriskToken ? { generator: true } : {}),
        ...(optionKeys !== undefined ? { optionKeys } : {}),
        ...(optionKeys != null && optionReads !== undefined ? { optionReads } : {}),
        ...(calls !== undefined ? { calls } : {}),
        ...(callSeq !== undefined ? { callSeq } : {}),
        ...(callArgs !== undefined ? { callArgs } : {}),
        ...(skeleton !== undefined ? { skeleton } : {}),
        ...(shapeTokens !== undefined ? { shapeTokens } : {}),
        ...(delegatesTo !== undefined ? { delegatesTo } : {}),
      };
      // Only instance methods are reachable via `this.helper(...)` and only
      // instance methods delegate through it — record both on the instance side.
      if (!isStatic) {
        if (calls !== undefined) instanceCallsByName.set(memberName, calls);
        const helper = delegatedHelper(member.body);
        if (helper) delegations.push({ method, helper });
      }
      if (isStatic) {
        classMethods.push(method);
      } else {
        instanceMethods.push(method);
      }
    } else if (ts.isConstructorDeclaration(member)) {
      const params = extractParameters(member.parameters);
      // Constructor bodies are the home of bare `super(...)` chains — capture
      // calls here so calls-parity can flag a ported constructor that drops it.
      const calls = extractCalls(member.body, conventions);
      const callSeq = extractCallSeq(member.body, conventions);
      const callArgs = extractCallArgs(member.body);
      const skeleton = extractSkeleton(member.body);
      const shapeTokens = extractShapeTokens(member.body);
      instanceMethods.push({
        name: "constructor",
        visibility,
        params,
        line,
        file,
        ...(internal ? { internal: true } : {}),
        ...tagged,
        ...(calls !== undefined ? { calls } : {}),
        ...(callSeq !== undefined ? { callSeq } : {}),
        ...(callArgs !== undefined ? { callArgs } : {}),
        ...(skeleton !== undefined ? { skeleton } : {}),
        ...(shapeTokens !== undefined ? { shapeTokens } : {}),
      });
      for (const param of member.parameters) {
        if (!ts.isIdentifier(param.name)) continue;
        const paramVisibility = parameterPropertyVisibility(param);
        if (paramVisibility === undefined) continue;
        const paramNoRailsEquivalent = noRailsEquivalentReason(param);
        instanceMethods.push({
          name: param.name.text,
          visibility: paramVisibility,
          params: [],
          line: param.getSourceFile().getLineAndCharacterOfPosition(param.getStart()).line + 1,
          file,
          isStatic: false,
          ...(paramNoRailsEquivalent !== undefined
            ? { noRailsEquivalent: paramNoRailsEquivalent }
            : {}),
          ...(paramVisibility !== "public" || internalJsDocTagApplies(param)
            ? { internal: true }
            : {}),
        });
      }
    } else if (ts.isGetAccessorDeclaration(member) && memberName) {
      const calls = extractCalls(member.body, conventions);
      const callSeq = extractCallSeq(member.body, conventions);
      const callArgs = extractCallArgs(member.body);
      const skeleton = extractSkeleton(member.body);
      const shapeTokens = extractShapeTokens(member.body);
      const valueAdmitsBoolean = memberAdmitsBoolean(member, checker);
      const method: MethodInfo = {
        name: memberName,
        visibility,
        params: [],
        line,
        file,
        isStatic,
        ...(internal ? { internal: true } : {}),
        ...tagged,
        ...(valueAdmitsBoolean !== undefined ? { admitsBoolean: valueAdmitsBoolean } : {}),
        ...(calls !== undefined ? { calls } : {}),
        ...(callSeq !== undefined ? { callSeq } : {}),
        ...(callArgs !== undefined ? { callArgs } : {}),
        ...(skeleton !== undefined ? { skeleton } : {}),
        ...(shapeTokens !== undefined ? { shapeTokens } : {}),
        ...(!isStatic && isClassModule(node) && overridesColumnReader(member, memberName)
          ? { attributeReader: true }
          : {}),
      };
      if (isStatic) {
        classMethods.push(method);
      } else {
        instanceMethods.push(method);
      }
    } else if (ts.isSetAccessorDeclaration(member) && memberName) {
      const params = extractParameters(member.parameters);
      const calls = extractCalls(member.body, conventions) ?? (member.body && []);
      const callSeq = extractCallSeq(member.body, conventions);
      const callArgs = extractCallArgs(member.body);
      const skeleton = extractSkeleton(member.body) ?? (member.body && []);
      const shapeTokens = extractShapeTokens(member.body);
      const method: MethodInfo = {
        name: memberName,
        visibility,
        params,
        line,
        file,
        isStatic,
        writer: true,
        ...(internal ? { internal: true } : {}),
        ...tagged,
        ...(calls !== undefined ? { calls } : {}),
        ...(callSeq !== undefined ? { callSeq } : {}),
        ...(callArgs !== undefined ? { callArgs } : {}),
        ...(skeleton !== undefined ? { skeleton } : {}),
        ...(shapeTokens !== undefined ? { shapeTokens } : {}),
      };
      if (isStatic) {
        classMethods.push(method);
      } else {
        instanceMethods.push(method);
      }
    } else if (ts.isPropertyDeclaration(member) && memberName) {
      // Public properties are like attr_reader/attr_accessor
      // Only record them if they're not readonly (readonly = getter only conceptually)
      const aliasRef =
        member.initializer ??
        (member.type && ts.isTypeQueryNode(member.type) ? member.type.exprName : undefined);
      const refParams = aliasRef ? paramsOfCallableRef(aliasRef as ts.Expression, checker) : null;
      const valueAdmitsBoolean = refParams ? undefined : memberAdmitsBoolean(member, checker);
      const declared = member.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword);
      const declaredParams = declared && !refParams ? propertySignatureParams(member, checker) : [];
      const aliasParams = refParams ?? (declaredParams.length > 0 ? declaredParams : null);
      const callableDeclare =
        declared &&
        member.type !== undefined &&
        checker.getTypeAtLocation(member.type).getCallSignatures().length > 0;
      const method: MethodInfo = {
        name: memberName,
        visibility,
        params: [],
        line,
        file,
        isStatic,
        ...(internal ? { internal: true } : {}),
        ...tagged,
        ...(declared && member.initializer === undefined ? { bodyless: true, declared: true } : {}),
        ...(aliasParams ? { aliasParams } : {}),
        ...(valueAdmitsBoolean !== undefined ? { admitsBoolean: valueAdmitsBoolean } : {}),
        ...((visibility === "private" || internal) &&
        !isStatic &&
        memberName.startsWith("_") &&
        checker.getNonNullableType(checker.getTypeAtLocation(member)).getCallSignatures().length ===
          0
          ? { ivar: true }
          : {}),
        ...(declared &&
        !isStatic &&
        !refParams &&
        ((extendsRecordBase(node, checker) &&
          (!callableDeclare ||
            /^(savedChangeTo|willSaveChangeTo|restore)[A-Z][A-Za-z0-9]*_|_[a-z0-9_]*(Changed|PreviouslyChanged|PreviouslyWas|Was|Change|WillChange|BeforeLastSave|InDatabase|BeforeTypeCast|ForDatabase|CameFromUser|ChangeToBeSaved|PreviousChange)$/.test(
              memberName,
            ))) ||
          (!callableDeclare && isClassModule(node)))
          ? { attributeReader: true }
          : {}),
      };
      if (isStatic) {
        classMethods.push(method);
      } else {
        instanceMethods.push(method);
      }
    }
  }

  // Post-pass: union each delegating method's helper call-set into its own
  // (one level — the helper's DIRECT calls only, no transitive chasing). The
  // helper's instantiations are already recorded as `constructor`, so a method
  // delegating to a one-line `new Foo(...)` helper still credits the ctor call.
  for (const { method, helper } of delegations) {
    const helperCalls = instanceCallsByName.get(helper);
    if (!helperCalls) continue;
    const merged = new Set([...(method.calls ?? []), ...helperCalls]);
    method.calls = [...merged].sort();
  }

  foldStaticNewIntoConstructor(instanceMethods, classMethods);

  const noRailsEquivalent = noRailsEquivalentReason(node);

  return {
    name,
    superclass,
    ...(superclassFile !== undefined ? { superclassFile } : {}),
    file,
    includes,
    extends: extendsArr,
    ...(delegationTargets.size > 0 ? { delegatesTo: [...delegationTargets].sort() } : {}),
    instanceMethods,
    classMethods,
    ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
  };
}

/**
 * Parameters of a property signature whose type has call signatures — the
 * `find: (id) => T` spelling of `find(id): T`. Resolved through the checker so
 * a property typed by an alias or a named function type reports the same arity
 * as the method spelling. Non-callable properties have no parameters.
 */
function propertySignatureParams(
  member: ts.PropertySignature | ts.PropertyDeclaration,
  checker: ts.TypeChecker,
): ParamInfo[] {
  if (!member.type) return [];
  if (ts.isFunctionTypeNode(member.type)) return extractParameters(member.type.parameters);
  try {
    const signatures = checker.getTypeAtLocation(member.type).getCallSignatures();
    const decl = signatures[0]?.declaration;
    if (decl && ts.isFunctionLike(decl)) return extractParameters(decl.parameters);
  } catch {
    // Unresolvable type: fall back to no parameters, as for a plain property.
  }
  return [];
}

/**
 * Extract an interface as a ClassInfo.
 *
 * Member rule: every method signature AND every property signature counts,
 * callable or not. `find(id): T` and `find: (id) => T` are interchangeable in
 * TypeScript, so recording only method signatures would make a member's
 * visibility to parity:api / parity:api:extra depend on the author's syntax choice.
 * Non-callable properties count for the same reason class property
 * declarations do (see extractClass) — a Rails attr_reader ports as a plain
 * property, so skipping them would be its own divergence. A property whose
 * type has call signatures carries that signature's parameters, so arity
 * comparison sees the same thing for both spellings.
 *
 * Every member is `bodyless`, including one arriving through a heritage
 * clause's resolved type (`Extended<>` / `Included<>`): an interface declares
 * no bodies, so pairing must prefer the real body — see `MethodInfo.bodyless`
 * and `ownersWithBodies`. Without that the host interface outranks the body it
 * types, which is why PR #6798 kept two of the activemodel hosts local
 * (RFC 0126).
 */
function extractInterface(
  node: ts.InterfaceDeclaration,
  checker: ts.TypeChecker,
  file: string,
  srcDir?: string,
): ClassInfo {
  const name = node.name.text;
  const instanceMethods: MethodInfo[] = [];
  const extendsArr: string[] = [];
  let extendsFiles: Record<string, string> | undefined;

  if (node.heritageClauses) {
    for (const clause of node.heritageClauses) {
      if (clause.token === ts.SyntaxKind.ExtendsKeyword) {
        for (const type of clause.types) {
          const exprText = type.expression.getText();
          extendsArr.push(exprText);
          if (srcDir !== undefined) {
            const declFile = declaringFile(
              resolveDeclarationSymbol(checker, type.expression),
              srcDir,
            );
            if (declFile) extendsFiles = { ...(extendsFiles ?? {}), [exprText]: declFile };
          }

          // Resolve mapped/generic types (e.g. Included<typeof X>) via
          // the type checker so their computed properties appear as methods.
          try {
            const resolved = checker.getTypeAtLocation(type);
            for (const prop of resolved.getProperties()) {
              const propName = prop.getName();
              const propDecl = prop.declarations?.[0];
              const propFlags = propDecl !== undefined ? ts.getCombinedModifierFlags(propDecl) : 0;
              const propVisibility =
                propFlags & ts.ModifierFlags.Private
                  ? "private"
                  : propFlags & ts.ModifierFlags.Protected
                    ? "protected"
                    : "public";
              // Keep _-prefixed properties — Rails has public methods like _reflect_on_association
              const propType = checker.getTypeOfSymbolAtLocation(prop, type);
              const signatures = propType.getCallSignatures();
              if (signatures.length > 0) {
                // These entries carry the resolved declaration's tag, visibility
                // and `@internal` flag so a member declared in THIS file (a
                // mapped type over a local class, `Included<typeof X>`) is
                // scored the way that declaration is.
                // `getProperties()` returns protected and private members, and
                // the copy pushed below carries no modifier of its own.
                //
                // A member resolved from a base declared in ANOTHER file is that
                // file's surface, not this one's: `interface SchemaStatements
                // extends DatabaseAdapter {}` would otherwise re-score every
                // AbstractAdapter method here, where no tag can reach it — the
                // member's own file is where it matches, so a receipt written
                // there is stale, and the file-level form is refused for a file
                // that has a Rails counterpart. `declaredIn` is how
                // `collectTsFileNames` already skips exactly this, and this is
                // the promise its docblock makes ("no inherited surface").
                const propDeclFile =
                  srcDir !== undefined && propDecl !== undefined
                    ? path.relative(srcDir, propDecl.getSourceFile().fileName).replace(/\\/g, "/")
                    : undefined;
                const foreign = propDeclFile !== undefined && propDeclFile !== file;
                // Only an own member carries its tag here, the same split the
                // `__mixin` walker makes: a tag copied off a foreign base would
                // never match at this file and would read as stale on top of its
                // correct match on the declaring one.
                const noRailsEquivalent = foreign
                  ? undefined
                  : noRailsEquivalentOfSymbol(prop, checker);
                instanceMethods.push({
                  name: propName,
                  visibility: propVisibility,
                  params: widestMethodParams(prop) ?? paramsOfSignatures(signatures),
                  line: 0,
                  file,
                  bodyless: true,
                  ...(foreign ? { declaredIn: propDeclFile } : {}),
                  ...(propVisibility !== "public" ||
                  (propDecl !== undefined && internalJsDocTagApplies(propDecl))
                    ? { internal: true }
                    : {}),
                  ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
                });
              } else if (
                propDecl !== undefined &&
                (ts.isGetAccessorDeclaration(propDecl) || ts.isSetAccessorDeclaration(propDecl)) &&
                propDecl.getSourceFile().fileName === node.getSourceFile().fileName
              ) {
                for (const decl of prop.declarations ?? []) {
                  if (!ts.isGetAccessorDeclaration(decl) && !ts.isSetAccessorDeclaration(decl)) {
                    continue;
                  }
                  if (!ts.isInterfaceDeclaration(decl.parent) || internalJsDocTagApplies(decl)) {
                    continue;
                  }
                  instanceMethods.push({
                    name: propName,
                    visibility: propVisibility,
                    params: ts.isSetAccessorDeclaration(decl)
                      ? extractParameters(decl.parameters)
                      : [],
                    line: 0,
                    file,
                    bodyless: true,
                    ...(ts.isSetAccessorDeclaration(decl) ? { writer: true } : {}),
                  });
                }
              }
            }
          } catch {
            // If type resolution fails, fall back to extends-based resolution
          }
        }
      }
    }
  }

  for (const member of node.members) {
    const memberName = member.name && ts.isIdentifier(member.name) ? member.name.text : undefined;
    if (!memberName) continue;

    const line = member.getSourceFile().getLineAndCharacterOfPosition(member.getStart()).line + 1;

    if (ts.isMethodSignature(member)) {
      const noRailsEquivalent = noRailsEquivalentReason(member);
      instanceMethods.push({
        name: memberName,
        visibility: "public",
        params: member.parameters ? extractParameters(member.parameters) : [],
        line,
        file,
        bodyless: true,
        ...(internalJsDocTagApplies(member) ? { internal: true } : {}),
        ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
      });
    } else if (ts.isPropertySignature(member)) {
      const noRailsEquivalent = noRailsEquivalentReason(member);
      instanceMethods.push({
        name: memberName,
        visibility: "public",
        params: propertySignatureParams(member, checker),
        line,
        file,
        bodyless: true,
        ...(internalJsDocTagApplies(member) ? { internal: true } : {}),
        ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
      });
    }
  }

  const noRailsEquivalent = noRailsEquivalentReason(node);

  return {
    name,
    file,
    includes: [],
    extends: extendsArr,
    ...(extendsFiles !== undefined ? { extendsFiles } : {}),
    instanceMethods,
    classMethods: [],
    isInterface: true,
    interfaceMembers: instanceMethods.map((m) => m.name),
    ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
  };
}

/** What the call gates compare of a function body: none of it for an overload or a stub. */
function bodyRecordsOf(
  body: ts.ConciseBody | undefined,
  conventions: Conventions,
): Partial<MethodInfo> {
  const calls = extractCalls(body, conventions);
  const callSeq = extractCallSeq(body, conventions);
  const callArgs = extractCallArgs(body);
  const skeleton = extractSkeleton(body);
  return {
    ...(calls !== undefined ? { calls } : {}),
    ...(callSeq !== undefined ? { callSeq } : {}),
    ...(callArgs !== undefined ? { callArgs } : {}),
    ...(skeleton !== undefined ? { skeleton } : {}),
  };
}

/**
 * `nested` collects every `export namespace` declared INSIDE this one, so the
 * caller can register it as a file-level entity of its own.
 *
 * Ruby nests a module in a module wherever a Concern spells its class-method
 * half (`module ClassMethods` inside `module Configurable`,
 * activesupport/lib/active_support/configurable.rb:28), and the settled trails
 * mixin idiom ports that shape literally. Without the recursion those members
 * are surface the walker never reaches: `Configurable::ClassMethods#configure`
 * and `#config_accessor` read as MISSING against a file that declares both,
 * penalising the faithful layout and rewarding hoisting them out (RFC 0126).
 */
function extractNamespace(
  node: ts.ModuleDeclaration,
  checker: ts.TypeChecker,
  file: string,
  nested: ClassInfo[] = [],
  conventions: Conventions,
): ClassInfo {
  const name = node.name.text;
  const instanceMethods: MethodInfo[] = [];

  if (node.body && ts.isModuleBlock(node.body)) {
    for (const stmt of node.body.statements) {
      if (ts.isFunctionDeclaration(stmt) && stmt.name && isExported(stmt)) {
        const line = stmt.getSourceFile().getLineAndCharacterOfPosition(stmt.getStart()).line + 1;
        const noRailsEquivalent = noRailsEquivalentReason(stmt);
        instanceMethods.push({
          name: stmt.name.text,
          visibility: "public",
          params: extractParameters(stmt.parameters),
          line,
          file,
          ...(internalJsDocTagApplies(stmt) ? { internal: true } : {}),
          ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
          ...bodyRecordsOf(stmt.body, conventions),
          ...missingRailsTagsOf(stmt),
        });
      } else if (ts.isModuleDeclaration(stmt) && stmt.name && isExported(stmt)) {
        nested.push(extractNamespace(stmt, checker, file, nested, conventions));
      } else if (ts.isVariableStatement(stmt) && isExported(stmt)) {
        const line = stmt.getSourceFile().getLineAndCharacterOfPosition(stmt.getStart()).line + 1;
        // JSDoc attaches to the statement, not the individual declarator.
        const stmtReason = noRailsEquivalentReason(stmt);
        for (const decl of stmt.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name)) continue;
          const init = decl.initializer;
          let params: ParamInfo[] = [];
          let isFunctionLike = false;
          let body: ts.ConciseBody | undefined;
          if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
            isFunctionLike = true;
            params = extractParameters(init.parameters);
            body = init.body;
          } else if (init) {
            const type = checker.getTypeAtLocation(init);
            const signatures = type.getCallSignatures();
            if (signatures.length > 0) {
              isFunctionLike = true;
              const sigDecl = signatures[0].declaration;
              if (sigDecl && ts.isFunctionLike(sigDecl)) {
                params = extractParameters(sigDecl.parameters);
              }
            }
          }
          if (isFunctionLike) {
            const noRailsEquivalent = noRailsEquivalentReason(decl) ?? stmtReason;
            instanceMethods.push({
              name: decl.name.text,
              visibility: "public",
              params,
              line,
              file,
              ...(internalJsDocTagApplies(stmt) ? { internal: true } : {}),
              ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
              ...bodyRecordsOf(body, conventions),
              ...missingRailsTagsOf(stmt),
            });
          }
        }
      }
    }
  }

  const noRailsEquivalent = noRailsEquivalentReason(node);

  return {
    name,
    file,
    includes: [],
    extends: [],
    instanceMethods,
    classMethods: [],
    declaredAsNamespace: true,
    ...(noRailsEquivalent !== undefined ? { noRailsEquivalent } : {}),
  };
}

/** The name of a data-position Symbol, `Symbol.for("name")` (RFC 0466). A trails
 *  brand and a Node protocol symbol are no Ruby Symbol. */
function symbolForName(expr: ts.Expression): string | undefined {
  return ts.isCallExpression(expr) &&
    expr.expression.getText() === "Symbol.for" &&
    expr.arguments.length === 1 &&
    ts.isStringLiteralLike(expr.arguments[0]) &&
    !/^(?:@blazetrails\/|nodejs\.)/.test(expr.arguments[0].text)
    ? expr.arguments[0].text
    : undefined;
}

/** Classify a TS initializer/RHS as a literal (mirrors Ruby `literal_value`);
 *  undefined for non-literals, `[]`/`{}` only when empty. */
export function tsLiteralValue(init: ts.Expression): LiteralValue | undefined {
  if (ts.isStringLiteralLike(init)) return { kind: "string", value: init.text };
  const symbol = symbolForName(init);
  if (symbol !== undefined) return { kind: "symbol", value: symbol };
  if (ts.isNumericLiteral(init)) {
    const t = init.getText();
    return { kind: t.includes(".") ? "float" : "int", value: t };
  }
  if (init.kind === ts.SyntaxKind.TrueKeyword) return { kind: "bool", value: true };
  if (init.kind === ts.SyntaxKind.FalseKeyword) return { kind: "bool", value: false };
  if (init.kind === ts.SyntaxKind.NullKeyword) return { kind: "nil" };
  if (ts.isIdentifier(init) && init.text === "undefined") return { kind: "nil" };
  if (ts.isArrayLiteralExpression(init) && init.elements.length === 0) return { kind: "array" };
  if (ts.isObjectLiteralExpression(init) && init.properties.length === 0) return { kind: "hash" };
  // A negative literal `-1` is a prefix-unary minus over a numeric literal; fold
  // the sign back in so it compares against Ruby's `[:unary, :-@, [:@int]]`.
  if (
    ts.isPrefixUnaryExpression(init) &&
    init.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(init.operand)
  ) {
    const t = init.operand.getText();
    return { kind: t.includes(".") ? "float" : "int", value: `-${t}` };
  }
  return undefined; // non-literal
}

/** Literal constants for one file: exported `const NAME` and public `static
 *  readonly NAME` literals (excl. `let`/`var` + private members). Mirrors Ruby. */
export function extractFileConstants(sourceFile: ts.SourceFile): Record<string, LiteralValue> {
  const out: Record<string, LiteralValue> = {};
  const recordDecl = (nameNode: ts.PropertyName | ts.BindingName, init?: ts.Expression): void => {
    if (!init || !ts.isIdentifier(nameNode)) return;
    const lit = tsLiteralValue(init);
    if (lit) out[nameNode.text] = lit;
  };
  ts.forEachChild(sourceFile, (node) => {
    if (ts.isVariableStatement(node) && isExported(node)) {
      if (!(node.declarationList.flags & ts.NodeFlags.Const)) return; // `let`/`var` aren't constants
      for (const decl of node.declarationList.declarations) recordDecl(decl.name, decl.initializer);
    } else if (ts.isClassDeclaration(node)) {
      for (const member of node.members) {
        if (!ts.isPropertyDeclaration(member) || !member.name) continue;
        if (!hasModifier(member, ts.SyntaxKind.StaticKeyword)) continue;
        if (!hasModifier(member, ts.SyntaxKind.ReadonlyKeyword)) continue;
        if (memberVisibility(member) !== "public") continue; // skip internal constants
        recordDecl(member.name, member.initializer);
      }
    }
  });
  return out;
}

/**
 * The `extractFileConstants` names an `@internal` tag holds out of the scored
 * surface. The static-member half of that function drops a non-public constant
 * outright; a module-level `export const` cannot be spelled non-public, so its
 * tag is read here instead and the constant keeps its `fileConstants` entry for
 * the literal pass.
 */
export function extractInternalFileConstants(sourceFile: ts.SourceFile): string[] {
  const out: string[] = [];
  ts.forEachChild(sourceFile, (node) => {
    if (!ts.isVariableStatement(node) || !isExported(node)) return;
    if (!(node.declarationList.flags & ts.NodeFlags.Const)) return;
    if (!internalJsDocTagApplies(node)) return;
    for (const decl of node.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.initializer && tsLiteralValue(decl.initializer)) {
        out.push(decl.name.text);
      }
    }
  });
  return out;
}

/**
 * The `extractFileConstants` names whose declaration carries a
 * `@noRailsEquivalent` receipt, mapped to its reason.
 */
export function extractFileConstantReceipts(sourceFile: ts.SourceFile): Record<string, string> {
  const out: Record<string, string> = {};
  ts.forEachChild(sourceFile, (node) => {
    if (!ts.isVariableStatement(node) || !isExported(node)) return;
    if (!(node.declarationList.flags & ts.NodeFlags.Const)) return;
    const reason = noRailsEquivalentReason(node);
    if (reason === undefined) return;
    for (const decl of node.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.initializer && tsLiteralValue(decl.initializer)) {
        out[decl.name.text] = reason;
      }
    }
  });
  return out;
}

function overDeclared(held: MethodInfo, generated: MethodInfo): MethodInfo {
  if (held.declared !== true) return generated;
  const { bodyless: _bodyless, declared: _declared, ...written } = held;
  return { ...written, ...generated, visibility: held.visibility };
}

/**
 * Every receipt tag written on an exported `const`, by name. The walker skips a
 * CONSTANT_CASE const and a data-only object literal before it reads any tag,
 * so this reads the tags apart from it (see `fileConstReceipts`).
 */
export function extractConstReceipts(sourceFile: ts.SourceFile): Record<string, ConstReceiptTag[]> {
  const out: Record<string, ConstReceiptTag[]> = {};
  ts.forEachChild(sourceFile, (node) => {
    if (!ts.isVariableStatement(node) || !isExported(node)) return;
    if (!(node.declarationList.flags & ts.NodeFlags.Const)) return;
    const tags: ConstReceiptTag[] = [
      ...(noRailsEquivalentReason(node) !== undefined ? (["noRailsEquivalent"] as const) : []),
      ...(missingRailsCallTags(node) !== undefined ? (["missingRailsCall"] as const) : []),
      ...(missingRailsArgsTags(node) !== undefined ? (["missingRailsArgs"] as const) : []),
    ];
    if (tags.length === 0) return;
    for (const decl of node.declarationList.declarations) {
      if (ts.isIdentifier(decl.name)) out[decl.name.text] = tags;
    }
  });
  return out;
}

function rubyCompatBindingsFor(sourceFile: ts.SourceFile): ReadonlyMap<string, string> {
  let bindings = rubyCompatBindings.get(sourceFile);
  if (!bindings) {
    bindings = collectPackageBindings(sourceFile, "@blazetrails/ruby-compat");
    rubyCompatBindings.set(sourceFile, bindings);
  }
  return bindings;
}

function activeSupportBindingsFor(sourceFile: ts.SourceFile): ReadonlyMap<string, string> {
  let bindings = activeSupportBindings.get(sourceFile);
  if (!bindings) {
    bindings = collectPackageBindings(sourceFile, "@blazetrails/activesupport");
    activeSupportBindings.set(sourceFile, bindings);
  }
  return bindings;
}

function collectPackageBindings(sourceFile: ts.SourceFile, pkg: string): Map<string, string> {
  const bindings = new Map<string, string>();
  ts.forEachChild(sourceFile, (node) => {
    if (
      !ts.isImportDeclaration(node) ||
      !node.importClause?.namedBindings ||
      !ts.isNamedImports(node.importClause.namedBindings) ||
      !ts.isStringLiteral(node.moduleSpecifier)
    ) {
      return;
    }
    if (!node.moduleSpecifier.text.startsWith(pkg)) return;
    for (const el of node.importClause.namedBindings.elements) {
      bindings.set(el.name.text, (el.propertyName ?? el.name).text);
    }
  });
  return bindings;
}

/**
 * Collect renamed-import aliases (`import { a as b }` → b→a): every rename from
 * a relative module, and a `@blazetrails/ruby-compat` rename only when the
 * module declares a top-level binding of the original name — the collision that
 * forced it (`first as aryFirst` beside `FinderMethods#first`,
 * relation/finder-methods.ts). Any other ruby-compat rename is TOWARD the Ruby
 * name (`rbInspect as inspect`) and keeps its local name.
 */
function collectImportAliases(sourceFile: ts.SourceFile): Map<string, string> {
  const aliases = new Map<string, string>();
  const topLevel = topLevelDeclaredNames(sourceFile);
  ts.forEachChild(sourceFile, (node) => {
    if (
      !ts.isImportDeclaration(node) ||
      !node.importClause?.namedBindings ||
      !ts.isNamedImports(node.importClause.namedBindings) ||
      !ts.isStringLiteral(node.moduleSpecifier)
    ) {
      return;
    }
    const spec = node.moduleSpecifier.text;
    const relative = spec.startsWith("./") || spec.startsWith("../");
    if (!relative && !spec.startsWith("@blazetrails/ruby-compat")) return;
    for (const el of node.importClause.namedBindings.elements) {
      if (!el.propertyName || el.propertyName.text === el.name.text) continue;
      if (!relative && !topLevel.has(el.propertyName.text)) continue;
      aliases.set(el.name.text, el.propertyName.text);
    }
  });
  return aliases;
}

function topLevelDeclaredNames(sourceFile: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (
      (ts.isFunctionDeclaration(stmt) ||
        ts.isClassDeclaration(stmt) ||
        ts.isEnumDeclaration(stmt) ||
        ts.isModuleDeclaration(stmt)) &&
      stmt.name !== undefined &&
      ts.isIdentifier(stmt.name)
    ) {
      names.add(stmt.name.text);
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) names.add(decl.name.text);
      }
    }
  }
  return names;
}

/**
 * Collect the set of method names a body invokes — the TS counterpart of the
 * Ruby extractor's `calls` array (see extract-ruby-api.rb). For each
 * CallExpression we record the final identifier of the callee:
 * `this.runCallbacks(...)` → `runCallbacks`, `foo.bar()` → `bar`, `baz()` →
 * `baz`. Returns a sorted, de-duplicated list (undefined when empty), so the
 * call-set parity dimension in compare.ts can diff it against the Ruby side
 * without caring about call order or count.
 *
 * `X.call(...)` / `X.apply(...)` and renamed-import calls are additionally
 * resolved to the dispatched/original name (see the visit body) so indirect
 * invocations of a ported method still count toward its call set.
 *
 * A call made under a `!` is recorded TWICE — plainly and with the
 * NEGATED_CALL_PREFIX marker (`includes` + `!includes`) — so a consumer that
 * cares about the negation can see it while every consumer that tests
 * membership by plain name is unaffected. `partitionNegatedCalls` (compare.ts)
 * splits the two populations back apart.
 *
 * Wired into method/function bodies (class methods, exported + export-list
 * functions, object-literal mixin methods). Get/set accessor bodies are not
 * captured: the calls-parity check only acts on SIGNIFICANT_CALLS, none of
 * which are accessor-shaped, so accessors would contribute no signal.
 */
// Whether a property access is the write target of an assignment — either a
// direct LHS (`this.foo = x`) or nested inside a destructuring-assignment LHS
// (`[this.foo] = arr`, `({ a: this.foo } = obj)`). In destructuring the LHS is
// an array/object literal (not a binding pattern, since this is an assignment
// not a declaration), so walk up through those literal shapes until reaching the
// enclosing `=` BinaryExpression whose `left` is the access (or its container).
// A write mirrors Ruby's writer send `foo=`, not the reader `foo`, so callers
// skip crediting it. Compound assignments (`+=`, `||=`) are intentionally NOT
// matched: `self.foo += x` desugars to `self.foo = self.foo + x`, which really
// does call the reader.
function isAssignmentWriteTarget(
  access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
): boolean {
  let node: ts.Node = access;
  let parent = node.parent as ts.Node | undefined;
  while (parent !== undefined) {
    if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      return parent.left === node;
    }
    // Ascend only through the node shapes a destructuring-assignment LHS is
    // built from; anything else means `access` is in a read position.
    if (
      ts.isArrayLiteralExpression(parent) ||
      ts.isObjectLiteralExpression(parent) ||
      ts.isPropertyAssignment(parent) ||
      ts.isShorthandPropertyAssignment(parent) ||
      ts.isSpreadAssignment(parent) ||
      ts.isSpreadElement(parent) ||
      ts.isParenthesizedExpression(parent)
    ) {
      node = parent;
      parent = node.parent;
      continue;
    }
    return false;
  }
  return false;
}

// Whether an expression is the operand of a logical negation — `!xs.includes(y)`,
// `!(set.has(k))`. Ruby's negating Enumerable idioms (`none?`, `exclude?`) port to
// a negated JS call, and the call ratchet must tell that from the inverted
// condition (see NEGATED_CALL_PREFIX). Two shapes are deliberately NOT negations:
// `!a && b.has(x)` (the `!` binds to `a`), and `!!x`, which is a truthiness cast.
function isNegatedOperand(expr: ts.Node): boolean {
  let node: ts.Node = expr;
  let parent = node.parent as ts.Node | undefined;
  while (parent !== undefined && ts.isParenthesizedExpression(parent)) {
    node = parent;
    parent = node.parent;
  }
  if (
    parent === undefined ||
    !ts.isPrefixUnaryExpression(parent) ||
    parent.operator !== ts.SyntaxKind.ExclamationToken ||
    parent.operand !== node
  ) {
    return false;
  }
  return !isNegatedOperand(parent);
}

// Whether an expression IS a logical negation — `!x.foo()`, `(!x.foo())`. The
// mirror of isNegatedOperand, which asks the same question of an operand
// looking up. `!!x` is a truthiness cast, not a negation, and is excluded on
// both sides for the same reason.
function isNegationExpression(expr: ts.Expression): boolean {
  let node: ts.Expression = expr;
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  if (!ts.isPrefixUnaryExpression(node) || node.operator !== ts.SyntaxKind.ExclamationToken) {
    return false;
  }
  let operand: ts.Expression = node.operand;
  while (ts.isParenthesizedExpression(operand)) operand = operand.expression;
  return !(
    ts.isPrefixUnaryExpression(operand) && operand.operator === ts.SyntaxKind.ExclamationToken
  );
}

// Whether a function argument's body is itself a negation — `(t) => !t.isDirty()`,
// or its single-`return` block form. A Ruby negating idiom has a de-Morgan port
// that carries the `!` INSIDE the predicate callback rather than on the call:
// `@stack.none?(&:dirty?)` (abstract/transaction.rb:573) is
// `stack.every((t) => !t.isDirty())` in transaction.ts `isRestorable`. That is as
// faithful as `!stack.some(...)`, and the call ratchet must tell it from the
// de-Morgan OPPOSITE `every((t) => t.isDirty())` — so it earns the same
// NEGATED_CALL_PREFIX marker.
function hasNegatedCallbackBody(arg: ts.Expression): boolean {
  if (!ts.isArrowFunction(arg) && !ts.isFunctionExpression(arg)) return false;
  const body = arg.body;
  if (!ts.isBlock(body)) return isNegationExpression(body);
  // A block body counts when ANY of its own returns is negated — the narrowing
  // a `&:dirty?` block-pass needs in TS costs the callback a guard arm
  // (`if (t instanceof Transaction) return !t.isDirty(); return true;`), so the
  // negation is one return among several. Returns inside a NESTED function
  // belong to that function, not this callback, and are not walked.
  let negated = false;
  const visitStatement = (n: ts.Node): void => {
    if (negated) return;
    if (ts.isFunctionLike(n)) return;
    if (ts.isReturnStatement(n) && n.expression !== undefined) {
      if (isNegationExpression(n.expression)) negated = true;
      return;
    }
    ts.forEachChild(n, visitStatement);
  };
  ts.forEachChild(body, visitStatement);
  return negated;
}

/**
 * The same call names in SOURCE ORDER — the sequence the call-order comparison
 * reads (RFC 0084). `extractCalls` sorts, which is the right shape for a
 * membership test but erases the one signal a set diff cannot carry: Rails'
 * branch and call ORDER, which CLAUDE.md's "same branches, in the same order"
 * makes a first-class fidelity requirement. Deduplicated at first occurrence,
 * matching the Ruby extractor's `calls.uniq` (extract-ruby-api.rb:2043), so the
 * two sequences are directly comparable.
 */
function extractCallSeq(node: ts.Node | undefined, conventions: Conventions): string[] | undefined {
  return collectCalls(node, true, conventions);
}

/**
 * The skeleton token a short-circuit operator emits — `or` for `||` / `||=` /
 * `??` / `??=`, `and` for `&&` / `&&=` — or undefined for every other operator.
 *
 * NOT `if`: a short-circuit is not an arm in the sense RFC 0113's clusters use
 * (a `missing-arm` row is a dropped `elsif`, never a dropped `||`), and `??` has
 * no Ruby operator at all — its counterparts are a kwarg default, a
 * `fetch(k, default)` or a `&.` chain, all of which emit nothing — so every
 * `?? default` in a port reported an invented `if`. `??` maps onto `or` rather
 * than a token of its own because `x || default` is the Ruby spelling of the
 * same fallback. `report-arms.ts` projects these two tokens separately from
 * {@link CONTROL_TOKENS}, so a genuinely dropped `||` guard is still reported.
 *
 * A hoisted function rather than a module-level `Map`, because the worker-thread
 * dispatch block at the top of this file runs before a `const` down here is
 * initialized and would read it in TDZ.
 */
function skeletonLogicalOpToken(kind: ts.SyntaxKind): string | undefined {
  switch (kind) {
    case ts.SyntaxKind.BarBarToken:
    case ts.SyntaxKind.QuestionQuestionToken:
    case ts.SyntaxKind.BarBarEqualsToken:
    case ts.SyntaxKind.QuestionQuestionEqualsToken:
      return "or";
    case ts.SyntaxKind.AmpersandAmpersandToken:
    case ts.SyntaxKind.AmpersandAmpersandEqualsToken:
      return "and";
    default:
      return undefined;
  }
}

/**
 * An `instanceof` test, or an `||` of them — the lowering of a Ruby `rescue`
 * naming a class LIST (`rescue TypeError, NoMethodError`,
 * `activemodel/lib/active_model/attribute_mutation_tracker.rb:147`), which is
 * one clause and so one arm.
 */
function isInstanceOfTest(expression: ts.Expression): boolean {
  if (!ts.isBinaryExpression(expression)) return false;
  if (expression.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
    return isInstanceOfTest(expression.left) && isInstanceOfTest(expression.right);
  }
  return expression.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword;
}

function unparenthesized(expression: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(expression)) expression = expression.expression;
  return expression;
}

/**
 * The operand and the class one type test names: `x instanceof K` names `K`
 * (its last segment, as `new:K` is spelled), `typeof x === "string"` names
 * `typeof:string`. Undefined for any other expression.
 */
function typeTest(expression: ts.Expression): { operand: string; klass: string } | undefined {
  const test = unparenthesized(expression);
  if (!ts.isBinaryExpression(test)) return undefined;
  if (test.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) {
    const klass = ts.isIdentifier(test.right)
      ? test.right.text
      : ts.isPropertyAccessExpression(test.right)
        ? test.right.name.text
        : undefined;
    return klass === undefined ? undefined : { operand: test.left.getText(), klass };
  }
  const typeofOperand = typeofStringOperand(test);
  return typeofOperand === undefined
    ? undefined
    : { operand: typeofOperand, klass: "typeof:string" };
}

/** The `x` of `typeof x === "string"`, or undefined. */
function typeofStringOperand(expression: ts.Expression): string | undefined {
  const test = unparenthesized(expression);
  if (!ts.isBinaryExpression(test)) return undefined;
  const op = test.operatorToken.kind;
  if (op !== ts.SyntaxKind.EqualsEqualsEqualsToken && op !== ts.SyntaxKind.EqualsEqualsToken) {
    return undefined;
  }
  if (!ts.isTypeOfExpression(test.left) || !ts.isStringLiteral(test.right)) return undefined;
  return test.right.text === "string" ? test.left.expression.getText() : undefined;
}

/**
 * Whether `klass` is a Ruby `String` subclass, so Ruby's `String === x` admits
 * it and a port's `typeof x === "string" || x instanceof SqlLiteral` is that
 * ONE test spelled twice. These are every `class X < String` in the vendored
 * Rails: `activerecord/lib/arel/nodes/sql_literal.rb:5`,
 * `activesupport/lib/active_support/core_ext/string/output_safety.rb:19`,
 * `activesupport/lib/active_support/string_inquirer.rb:21` and
 * `actionview/lib/action_view/test_case.rb:301`. A hoisted function for the
 * TDZ reason {@link skeletonLogicalOpToken} gives.
 */
export function isRubyStringSubclass(klass: string): boolean {
  switch (klass) {
    case "SqlLiteral":
    case "SafeBuffer":
    case "StringInquirer":
    case "RenderedViewContent":
      return true;
    default:
      return false;
  }
}

/**
 * The `||` chain of type tests on ONE operand that ports a Ruby `when` listing
 * several classes — `case other when Arel::Nodes::Node, Arel::Table, …`
 * (`activerecord/lib/arel/nodes/casted.rb:50`) — as `other instanceof Node ||
 * other instanceof Table || …`. Ruby spells that as one test and emits no `or`;
 * the chain emits one per `||`. Answered as the chain's leaves, its `arity`
 * (the number of Ruby classes it tests) and the `absorbed` leaves that test a
 * {@link isRubyStringSubclass} class beside a `typeof x === "string"` leaf,
 * which Ruby's `String` arm already covers. Undefined unless every leaf is a
 * type test on the same operand.
 */
function whenListChain(
  chain: ts.BinaryExpression,
): { leaves: ts.Expression[]; arity: number; absorbed: number } | undefined {
  const leaves: ts.Expression[] = [];
  const flatten = (e: ts.Expression): void => {
    const inner = unparenthesized(e);
    if (ts.isBinaryExpression(inner) && inner.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
      flatten(inner.left);
      flatten(inner.right);
    } else {
      leaves.push(e);
    }
  };
  flatten(chain);
  const tests = leaves.map(typeTest);
  const [first] = tests;
  if (first === undefined || tests.some((t) => t === undefined || t.operand !== first.operand)) {
    return undefined;
  }
  const hasString = tests.some((t) => t!.klass === "typeof:string");
  const absorbed = hasString ? tests.filter((t) => isRubyStringSubclass(t!.klass)).length : 0;
  return { leaves, arity: leaves.length - absorbed, absorbed };
}

/**
 * The marked token an `&&` emits when it only narrows ONE Ruby test the port
 * had to spell as two, or undefined for an ordinary `&&`:
 *
 * - `and:class-narrow` — `other instanceof Binary && this.constructor ===
 *   other.constructor`, the port of `self.class == other.class`
 *   (`activerecord/lib/arel/nodes/binary.rb:24-28`). The `instanceof` narrows
 *   `other` so the later reads type-check; the class equality on the SAME
 *   operand already implies it.
 * - `and:string-not-symbol` — `typeof x === "string" && !isSymbol(x)`, the
 *   port of `String === x` (`activerecord/lib/arel/select_manager.rb:74-83`): a
 *   Ruby Symbol is a JS string, so the String arm has to exclude it.
 *
 * Resolved against the Ruby stream by compare.ts#foldSkeletonTokens.
 */
function narrowingAndToken(bin: ts.BinaryExpression): string | undefined {
  const left = unparenthesized(bin.left);
  const right = unparenthesized(bin.right);
  if (ts.isBinaryExpression(left) && left.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) {
    if (!ts.isBinaryExpression(right)) return undefined;
    const op = right.operatorToken.kind;
    if (op !== ts.SyntaxKind.EqualsEqualsEqualsToken && op !== ts.SyntaxKind.EqualsEqualsToken) {
      return undefined;
    }
    const constructorOf = (e: ts.Expression): string | undefined =>
      ts.isPropertyAccessExpression(e) && e.name.text === "constructor"
        ? e.expression.getText()
        : undefined;
    const sides = [constructorOf(right.left), constructorOf(right.right)];
    if (sides.includes(undefined)) return undefined;
    return sides.includes(left.left.getText()) ? "and:class-narrow" : undefined;
  }
  const operand = typeofStringOperand(left);
  if (operand === undefined) return undefined;
  if (!ts.isPrefixUnaryExpression(right) || right.operator !== ts.SyntaxKind.ExclamationToken) {
    return undefined;
  }
  const call = unparenthesized(right.operand);
  return ts.isCallExpression(call) &&
    ts.isIdentifier(call.expression) &&
    call.expression.text === "isSymbol" &&
    call.arguments.length === 1 &&
    call.arguments[0].getText() === operand
    ? "and:string-not-symbol"
    : undefined;
}

/**
 * The body as an ordered CONTROL + call skeleton — the stream a call-SEQUENCE
 * comparison reads (RFC 0084). Neither `calls` nor `callSeq`
 * can stand in for it: both are deduplicated and neither records control flow,
 * so a dropped guard, an inverted branch, or a collaborator called once where
 * Rails calls it twice is invisible to them. Names are raw, as `calls` records
 * them — the Ruby↔TS conventions live in compare.ts. Signal only; nothing gates
 * on it yet.
 *
 * Arms are counted per CLAUSE, matching extract-ruby-api.rb#walk_for_skeleton
 * (RFC 0113). A SwitchStatement itself emits nothing and each of its
 * CaseClauses emits one arm, so the `switch` port and the `if`/`else if` port
 * of one Ruby `case` read as the same arm count its `when` clauses do; a
 * DefaultClause emits nothing, as Ruby's `else` does. A CatchClause's typed
 * arms are Ruby's `rescue` clauses, so each top-level `instanceof` arm tokens
 * as `rescue` IN PLACE OF the `if` its lowering spells, before that arm's own
 * reaches — where the Ruby `:rescue` clause node sits. A catch with no
 * `instanceof` chain is a bare Ruby `rescue` and emits exactly one.
 *
 * A computed-member WRITE, `this[name] = value`, emits `assign:computed`, not
 * `ref:get`: it is the faithful port of `public_send("#{name}=", value)`, a
 * setter dispatch with no callee (setter-dispatch.ts), and Ruby's
 * `:aref_field` emits no reach either.
 */
/**
 * Whether this `case` clause is the continuation of a preceding EMPTY one —
 * `case nil: case "tiny": case "medium": case "long": …` — which is the
 * faithful TS lowering of a Ruby `when` carrying several values:
 *
 *     case size&.to_s
 *     when nil, "tiny", "medium", "long"
 *
 * (`activerecord/lib/active_record/connection_adapters/mysql/schema_statements.rb:272-274`).
 * Ruby spells that as ONE `:when` clause with a value LIST, and
 * `extract-ruby-api.rb#walk_for_skeleton` emits one `if` for it, so the shared
 * arm count is the CLAUSE count — 1 — and not the value count.
 *
 * The other two faithful lowerings already land on 1 without help: a single
 * `if` whose condition `||`s the values together contributes one `if` (the
 * `||`s are `or` short-circuit tokens, which the arm projection does not read),
 * and `if (["tiny", …].includes(s))` contributes one `if` plus a `ref:includes`
 * reach. So all three read as one arm against Ruby's one clause, whichever the
 * port picked (RFC 0113, #7526's per-clause rule extended to the value list).
 */
function isFallenThroughInto(clause: ts.CaseClause): boolean {
  const clauses = clause.parent.clauses;
  const index = clauses.indexOf(clause);
  const previous = index > 0 ? clauses[index - 1] : undefined;
  return previous !== undefined && ts.isCaseClause(previous) && previous.statements.length === 0;
}

function isNilLiteral(node: ts.Expression): boolean {
  return (
    node.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(node) && node.text === "undefined")
  );
}

function isNilGuardConditional(node: ts.ConditionalExpression): boolean {
  const test = node.condition;
  if (!ts.isBinaryExpression(test) || !isNilLiteral(test.right)) return false;
  switch (test.operatorToken.kind) {
    case ts.SyntaxKind.EqualsEqualsToken:
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
      return isNilLiteral(node.whenTrue);
    case ts.SyntaxKind.ExclamationEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
      return isNilLiteral(node.whenFalse);
    default:
      return false;
  }
}

function isRetryLoop(statement: ts.ForStatement | ts.WhileStatement): boolean {
  const unconditional = ts.isForStatement(statement)
    ? !statement.initializer && !statement.condition && !statement.incrementor
    : statement.expression.kind === ts.SyntaxKind.TrueKeyword;
  if (!unconditional || !ts.isBlock(statement.statement)) return false;
  const body = statement.statement.statements.filter((s) => !ts.isVariableStatement(s));
  return body.length === 1 && ts.isTryStatement(body[0]) && body[0].catchClause !== undefined;
}

/**
 * The nodes a `for … of` body contributes when the loop is an awaiting
 * `map`: `queries.map do |sql, binds| … end`
 * (`activerecord/lib/active_record/explain.rb:21-29`) whose block awaits in
 * the port, so `Array#map` cannot carry it without running the elements
 * concurrently. The body ends by pushing the block's value onto a local, and
 * nothing in it leaves an iteration early (a `continue` would make it a
 * `filter_map`, a `break` a `take_while`). A one-statement body must push the
 * awaited value itself, cast or not, and is the `map`. One that spreads the
 * awaited value is `block` too: it is a `flat_map`
 * (`activerecord/lib/active_record/associations/preloader/through_association.rb:8`)
 * or an `each` that `concat`s. A longer one must await somewhere,
 * and is `block`: Ruby spells the same loop `each` with a `<<`
 * (`activerecord/lib/active_record/connection_handling.rb:98-104`), so it is
 * marked `loop:collect` and compare.ts#foldSkeletonTokens reads it against the
 * Ruby stream.
 */
function awaitedCollect(
  statement: ts.ForOfStatement,
): { nodes: ts.Node[]; block: boolean } | undefined {
  const body = statement.statement;
  const statements = ts.isBlock(body) ? [...body.statements] : [body];
  const last = statements.pop();
  if (!last || !ts.isExpressionStatement(last) || !ts.isCallExpression(last.expression)) {
    return undefined;
  }
  const push = last.expression;
  const [pushed] = push.arguments;
  if (
    !ts.isPropertyAccessExpression(push.expression) ||
    !ts.isIdentifier(push.expression.expression) ||
    push.expression.name.text !== "push" ||
    push.arguments.length !== 1
  ) {
    return undefined;
  }
  if (statements.length === 0) {
    const value = ts.isSpreadElement(pushed) ? pushed.expression : pushed;
    const awaited = unwrapTsExpression(value);
    if (!ts.isAwaitExpression(awaited)) return undefined;
    return { nodes: [awaited.expression], block: ts.isSpreadElement(pushed) };
  }
  let awaits = false;
  let exits = false;
  const scan = (n: ts.Node): void => {
    if (ts.isFunctionLike(n)) return;
    if (ts.isAwaitExpression(n)) awaits = true;
    if (ts.isContinueStatement(n) || ts.isBreakStatement(n) || ts.isReturnStatement(n)) {
      exits = true;
    }
    ts.forEachChild(n, scan);
  };
  [...statements, pushed].forEach(scan);
  return awaits && !exits ? { nodes: [...statements, pushed], block: true } : undefined;
}

/**
 * The parts of a `for … of` that is an awaiting `any?` / `all?` / `none?`:
 * `assoc.reader.any? { |source| … }`
 * (`activerecord/lib/active_record/associations/collection_association.rb:508-516`)
 * whose block awaits in the port, so `Array#some` cannot carry it: a
 * callback's promise is always truthy. The body ends in an `if` with no
 * `else` whose only statement returns a boolean literal, it awaits before or
 * inside that test, and nothing else leaves an iteration early. What follows
 * the loop is not constrained: that `any?` is the left operand of a `||`, so
 * its port falls through to the right one. A `for await … of` walks an async
 * iterable, not an Array, and is not one. The loop and
 * that `if` are marked `loop:predicate` / `if:predicate`, and
 * compare.ts#foldSkeletonTokens reads them against the Ruby stream.
 */
function awaitedPredicate(
  statement: ts.ForOfStatement,
): { statements: ts.Statement[]; test: ts.Expression } | undefined {
  if (statement.awaitModifier !== undefined) return undefined;
  const body = statement.statement;
  const statements = ts.isBlock(body) ? [...body.statements] : [body];
  const last = statements.pop();
  if (!last || !ts.isIfStatement(last) || last.elseStatement !== undefined) return undefined;
  const then = last.thenStatement;
  const returned = ts.isBlock(then) && then.statements.length === 1 ? then.statements[0] : then;
  if (!ts.isReturnStatement(returned) || returned.expression === undefined) return undefined;
  const kind = returned.expression.kind;
  if (kind !== ts.SyntaxKind.TrueKeyword && kind !== ts.SyntaxKind.FalseKeyword) return undefined;
  let awaits = false;
  let exits = false;
  const scan = (n: ts.Node): void => {
    if (ts.isFunctionLike(n)) return;
    if (ts.isAwaitExpression(n)) awaits = true;
    if (ts.isContinueStatement(n) || ts.isBreakStatement(n) || ts.isReturnStatement(n)) {
      exits = true;
    }
    ts.forEachChild(n, scan);
  };
  [...statements, last.expression].forEach(scan);
  return awaits && !exits ? { statements, test: last.expression } : undefined;
}

/**
 * The test of a `for … of` that is an awaiting `select` / `reject`:
 * `runnable.reject { |m| ran?(m) }`
 * (`activerecord/lib/active_record/migration.rb:1460-1469`) whose block awaits
 * in the port, so `Array#filter` cannot carry it: a callback's promise is
 * always truthy. The body is one `if` with no `else`, whose test awaits and
 * whose only statement pushes the loop's own element onto the filter's
 * result: a local declared as an empty array in a block enclosing the loop,
 * which reads it by name after the loop (`return kept`, or the `.any?` of
 * `Array(value).reject { … }.any?`,
 * `activerecord/lib/active_record/validations/associated.rb:9`). That is the
 * block's predicate deciding membership, as a `filter` callback's value does,
 * and neither a loop nor an arm. A push onto anything else (a field, a
 * parameter, an array already holding elements, one declared in another scope,
 * one the block never reads afterwards) is a side effect, and stays a loop
 * with an arm.
 */
function awaitedFilter(statement: ts.ForOfStatement): ts.Expression | undefined {
  const declared = statement.initializer;
  if (!ts.isVariableDeclarationList(declared) || declared.declarations.length !== 1) {
    return undefined;
  }
  const element = declared.declarations[0].name;
  if (!ts.isIdentifier(element)) return undefined;
  const single = (s: ts.Statement): ts.Statement | undefined =>
    ts.isBlock(s) ? (s.statements.length === 1 ? s.statements[0] : undefined) : s;
  const guard = single(statement.statement);
  if (!guard || !ts.isIfStatement(guard) || guard.elseStatement !== undefined) return undefined;
  const kept = single(guard.thenStatement);
  if (!kept || !ts.isExpressionStatement(kept) || !ts.isCallExpression(kept.expression)) {
    return undefined;
  }
  const push = kept.expression;
  if (
    !ts.isPropertyAccessExpression(push.expression) ||
    !ts.isIdentifier(push.expression.expression) ||
    push.expression.name.text !== "push" ||
    push.arguments.length !== 1 ||
    !ts.isIdentifier(push.arguments[0]) ||
    push.arguments[0].text !== element.text
  ) {
    return undefined;
  }
  const result = push.expression.expression.text;
  const owner = ts.findAncestor(statement, ts.isFunctionLike);
  if (owner === undefined) return undefined;
  const declaresResult = (block: ts.Node): block is ts.Block =>
    ts.isBlock(block) &&
    block.statements.some(
      (s) =>
        ts.isVariableStatement(s) &&
        s.declarationList.declarations.some(
          (d) =>
            ts.isIdentifier(d.name) &&
            d.name.text === result &&
            d.initializer !== undefined &&
            ts.isArrayLiteralExpression(d.initializer) &&
            d.initializer.elements.length === 0,
        ),
    );
  const scope = ts.findAncestor(statement.parent, (n) =>
    n === owner ? "quit" : declaresResult(n),
  );
  if (scope === undefined || !ts.isBlock(scope)) return undefined;
  const at = scope.statements.findIndex((s) => s.pos <= statement.pos && statement.end <= s.end);
  const reads = (n: ts.Node): boolean =>
    (ts.isIdentifier(n) && n.text === result) || ts.forEachChild(n, reads) === true;
  if (!scope.statements.slice(at + 1).some(reads)) return undefined;
  let awaits = false;
  const scan = (n: ts.Node): void => {
    if (ts.isFunctionLike(n)) return;
    if (ts.isAwaitExpression(n)) awaits = true;
    ts.forEachChild(n, scan);
  };
  scan(guard.expression);
  return awaits ? guard.expression : undefined;
}

function isRescueClassGuard(statement: ts.Statement, bound: string | undefined): boolean {
  if (!ts.isIfStatement(statement) || statement.elseStatement !== undefined) return false;
  const test = statement.expression;
  if (!ts.isPrefixUnaryExpression(test) || test.operator !== ts.SyntaxKind.ExclamationToken) {
    return false;
  }
  const operand = ts.isParenthesizedExpression(test.operand)
    ? test.operand.expression
    : test.operand;
  if (!isInstanceOfTest(operand)) return false;
  return isRethrowOf(statement.thenStatement, bound);
}

/**
 * The `y` of `rtest(x) ? x : y`, or undefined for any other conditional. That
 * shape is Ruby's `x || y` (`options[:in] || options[:within]`,
 * `activemodel/lib/active_model/validations/clusivity.rb:31`) spelled exactly:
 * JS `||` also falls through on `0`, `""` and `NaN`, and `??` does not fall
 * through on `false`, so neither operator is the port. It is a short-circuit,
 * and tokens as the `or` Ruby's operator emits rather than as an arm.
 */
function rtestFallback(conditional: ts.ConditionalExpression): ts.Expression | undefined {
  const test = conditional.condition;
  if (!ts.isCallExpression(test) || !ts.isIdentifier(test.expression)) return undefined;
  if (test.expression.text !== "rtest" || test.arguments.length !== 1) return undefined;
  return test.arguments[0].getText() === conditional.whenTrue.getText()
    ? conditional.whenFalse
    : undefined;
}

/**
 * The `y` of `rtest(x) ? y : x`, or undefined for any other conditional: Ruby's
 * `x && y` (`peek && peek.to_s !~ /^-{1,2}\S+/`,
 * `vendor/thor/v1.5.0/lib/thor/parser/arguments.rb:85`) spelled exactly, since
 * JS `&&` also stops on `0`, `""` and `NaN`. The twin of {@link rtestFallback},
 * and tokens as the `and` Ruby's operator emits.
 */
function rtestConjunct(conditional: ts.ConditionalExpression): ts.Expression | undefined {
  const test = conditional.condition;
  if (!ts.isCallExpression(test) || !ts.isIdentifier(test.expression)) return undefined;
  if (test.expression.text !== "rtest" || test.arguments.length !== 1) return undefined;
  return test.arguments[0].getText() === conditional.whenFalse.getText()
    ? conditional.whenTrue
    : undefined;
}

/**
 * `throw e`, alone or as a block's only statement, where `e` is the catch
 * binding: the exception leaving a typed `catch` it did not match. Ruby's
 * `rescue TypeError, NoMethodError`
 * (`activemodel/lib/active_model/attribute_mutation_tracker.rb:147`) lets every
 * other class propagate with no statement at all, and JS's untyped `catch` has
 * to spell that out, so the rethrow is the clause's type filter and not an arm.
 * A rethrow INSIDE a matched arm is Ruby's bare `raise`
 * (`activemodel/lib/active_model/attribute_assignment.rb:72`) and still tokens.
 */
function isRethrowOf(statement: ts.Statement, bound: string | undefined): boolean {
  if (bound === undefined) return false;
  if (ts.isBlock(statement)) {
    return statement.statements.length === 1 && isRethrowOf(statement.statements[0], bound);
  }
  if (!ts.isThrowStatement(statement)) return false;
  return ts.isIdentifier(statement.expression) && statement.expression.text === bound;
}

/**
 * Whether every arm of an `instanceof` chain leaves the catch by itself. Only
 * then is a `throw e` after the chain reached by the UNMATCHED exception alone:
 * an arm that falls through into it is Ruby's `rescue X => e; warn …; raise e`
 * (`activerecord/lib/active_record/connection_adapters/postgresql/referential_integrity.rb:28-33`),
 * whose raise is an arm of its own.
 */
function everyCatchArmExits(arm: ts.IfStatement): boolean {
  let last: ts.Statement = arm.thenStatement;
  while (ts.isBlock(last) && last.statements.length > 0) {
    last = last.statements[last.statements.length - 1];
  }
  const exits =
    ts.isReturnStatement(last) ||
    ts.isThrowStatement(last) ||
    ts.isContinueStatement(last) ||
    ts.isBreakStatement(last);
  const alternate = arm.elseStatement;
  if (!exits || alternate === undefined) return exits;
  return ts.isIfStatement(alternate) && isInstanceOfTest(alternate.expression)
    ? everyCatchArmExits(alternate)
    : false;
}

function guardedWrite(statement: ts.IfStatement): ts.BinaryExpression | undefined {
  if (statement.elseStatement !== undefined) return undefined;
  let body = statement.thenStatement;
  if (ts.isBlock(body)) {
    if (body.statements.length !== 1) return undefined;
    body = body.statements[0];
  }
  if (!ts.isExpressionStatement(body) || !ts.isBinaryExpression(body.expression)) return undefined;
  const write = body.expression;
  if (write.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return undefined;
  return isFalsinessOf(statement.expression, write.left.getText()) ? write : undefined;
}

function isFalsinessOf(test: ts.Expression, target: string): boolean {
  while (ts.isParenthesizedExpression(test)) test = test.expression;
  if (ts.isPrefixUnaryExpression(test) && test.operator === ts.SyntaxKind.ExclamationToken) {
    const operand = test.operand;
    return (
      ts.isCallExpression(operand) &&
      ts.isIdentifier(operand.expression) &&
      operand.expression.text === "rtest" &&
      operand.arguments.length === 1 &&
      operand.arguments[0].getText() === target
    );
  }
  if (!ts.isBinaryExpression(test) || test.operatorToken.kind !== ts.SyntaxKind.BarBarToken) {
    return false;
  }
  const compares = (e: ts.Expression, op: ts.SyntaxKind, to: ts.SyntaxKind): boolean =>
    ts.isBinaryExpression(e) &&
    e.operatorToken.kind === op &&
    e.left.getText() === target &&
    e.right.kind === to;
  return (
    compares(test.left, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.NullKeyword) &&
    compares(test.right, ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.FalseKeyword)
  );
}

function orRaise(statement: ts.IfStatement): ts.ThrowStatement | undefined {
  if (statement.elseStatement !== undefined || !ts.isBlock(statement.parent)) return undefined;
  let body = statement.thenStatement;
  if (ts.isBlock(body)) {
    if (body.statements.length !== 1) return undefined;
    body = body.statements[0];
  }
  if (!ts.isThrowStatement(body)) return undefined;
  const siblings = statement.parent.statements;
  const next = siblings[siblings.indexOf(statement) + 1];
  if (next === undefined || !ts.isReturnStatement(next) || next.expression === undefined) {
    return undefined;
  }
  const returned = ts.isNonNullExpression(next.expression)
    ? next.expression.expression
    : next.expression;
  if (!ts.isIdentifier(returned)) return undefined;
  return isFalsinessOf(statement.expression, returned.text) ? body : undefined;
}

function isArgumentBindingGuard(statement: ts.IfStatement): boolean {
  const body = statement.parent;
  if (!ts.isBlock(body) || !ts.isFunctionLike(body.parent)) return false;
  const parameters = body.parent.parameters.filter((p) => ts.isIdentifier(p.name));
  const bound = parameters.map((p) => p.name.getText());
  const splat = parameters.filter((p) => p.dotDotDotToken).map((p) => p.name.getText());
  for (const earlier of body.statements) {
    if (earlier === statement) break;
    if (ts.isIfStatement(earlier) && isArgumentBindingGuard(earlier)) continue;
    const declaration = ts.isVariableStatement(earlier)
      ? earlier.declarationList.declarations[0]
      : undefined;
    let call = declaration?.initializer;
    while (call && (ts.isAsExpression(call) || ts.isParenthesizedExpression(call))) {
      call = call.expression;
    }
    if (!call || !ts.isCallExpression(call) || !ts.isIdentifier(declaration!.name)) return false;
    if (splat.some((name) => call.expression.getText() === `${name}.pop`)) {
      bound.push(declaration!.name.text);
      continue;
    }
    const [rest] = call.arguments;
    if (call.expression.getText() !== "extractOptionsBang" || !ts.isIdentifier(rest)) return false;
    if (!splat.includes(rest.text)) return false;
    bound.push(declaration!.name.text);
  }
  let test = statement.expression;
  let message: RegExp;
  if (ts.isBinaryExpression(test) && test.left.getText() === "arguments.length") {
    let raise = statement.thenStatement;
    if (ts.isBlock(raise) && raise.statements.length === 1) raise = raise.statements[0];
    if (statement.elseStatement || !ts.isThrowStatement(raise)) return false;
    const thrown = raise.expression;
    if (!ts.isNewExpression(thrown) || thrown.expression.getText() !== "ArgumentError") {
      return false;
    }
    const [text] = thrown.arguments ?? [];
    return (
      text !== undefined &&
      /^[`"]wrong number of arguments \(given (\d+|\$\{arguments\.length\}), expected [\d.+]+\)[`"]$/.test(
        text.getText(),
      )
    );
  }
  if (ts.isPrefixUnaryExpression(test) && test.operator === ts.SyntaxKind.ExclamationToken) {
    test = test.operand;
    while (ts.isParenthesizedExpression(test)) test = test.expression;
    if (!ts.isBinaryExpression(test) || test.operatorToken.kind !== ts.SyntaxKind.InKeyword) {
      return false;
    }
    test = test.right;
    message = /^missing keyword: :\w+$/;
  } else {
    if (!ts.isBinaryExpression(test) || test.right.getText() !== "undefined") return false;
    if (test.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) return false;
    test = test.left;
    message = /^wrong number of arguments \(given \d+, expected [\d.+]+\)$/;
  }
  if (!ts.isIdentifier(test) || !bound.includes(test.text)) return false;
  let raise = statement.thenStatement;
  if (ts.isBlock(raise) && raise.statements.length === 1) raise = raise.statements[0];
  if (statement.elseStatement || !ts.isThrowStatement(raise)) return false;
  const thrown = raise.expression;
  if (!ts.isNewExpression(thrown) || thrown.expression.getText() !== "ArgumentError") return false;
  const [text] = thrown.arguments ?? [];
  return text !== undefined && ts.isStringLiteral(text) && message.test(text.text);
}

/**
 * `if (isHash(scope)) { options = scope; scope = null; }`: the binding of Ruby's
 * optional positional before keywords (`def has_many(name, scope = nil, **options)`,
 * `activerecord/lib/active_record/associations.rb:1268`). A TS caller hands the
 * options in the positional's slot, so the body moves them. The shape is exactly
 * that: no `else`, ahead of anything but other binding guards, a test that reads
 * no parameter but the positional and no `this`, and a body that assigns a LATER
 * parameter from the positional and then, at most, clears the positional to
 * `null` / `undefined` or back to its declared default: a block handed in the
 * slot of a defaulted positional (`def sum(initial_value_or_column = 0, &block)`,
 * `activerecord/lib/active_record/relation/calculations.rb:172`) leaves Ruby's
 * positional at that default. That binds parameters, as
 * {@link isArgumentBindingGuard}'s raise does, and is not an arm.
 */
function isParameterRebinding(statement: ts.IfStatement): boolean {
  const body = statement.parent;
  if (!ts.isBlock(body) || !ts.isFunctionLike(body.parent) || statement.elseStatement) return false;
  const bound = body.parent.parameters.map((p) => p.name.getText());
  for (const earlier of body.statements) {
    if (earlier === statement) break;
    if (!ts.isIfStatement(earlier)) return false;
    if (!isArgumentBindingGuard(earlier) && !isParameterRebinding(earlier)) return false;
  }
  const then = statement.thenStatement;
  const moves = (ts.isBlock(then) ? [...then.statements] : [then]).map((move) =>
    ts.isExpressionStatement(move) &&
    ts.isBinaryExpression(move.expression) &&
    move.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ? move.expression
      : undefined,
  );
  const [bind, clear] = moves;
  if (moves.length > 2 || !bind || !ts.isIdentifier(bind.left) || !ts.isIdentifier(bind.right)) {
    return false;
  }
  const positional = bind.right.text;
  const at = bound.indexOf(positional);
  if (at < 0 || bound.indexOf(bind.left.text) <= at) return false;
  if (moves.length === 2) {
    if (!clear || clear.left.getText() !== positional) return false;
    const cleared = clear.right;
    const declared = body.parent.parameters[at].initializer?.getText();
    if (
      cleared.kind !== ts.SyntaxKind.NullKeyword &&
      cleared.getText() !== "undefined" &&
      cleared.getText() !== declared
    )
      return false;
  }
  let onlyPositional = true;
  const read = (n: ts.Node): void => {
    if (n.kind === ts.SyntaxKind.ThisKeyword) onlyPositional = false;
    if (ts.isIdentifier(n) && n.text !== positional && bound.includes(n.text))
      onlyPositional = false;
    ts.forEachChild(n, read);
  };
  read(statement.expression);
  return onlyPositional && statement.expression.getText().includes(positional);
}

function parameterKindTest(
  test: ts.Expression,
  parameters: readonly string[],
): string[] | undefined {
  const tested: string[] = [];
  const kind = (e: ts.Expression): boolean => {
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isPrefixUnaryExpression(e)) {
      return e.operator === ts.SyntaxKind.ExclamationToken && kind(e.operand);
    }
    let asked: ts.Expression | undefined;
    if (ts.isBinaryExpression(e)) {
      const operator = e.operatorToken.kind;
      if (
        operator === ts.SyntaxKind.AmpersandAmpersandToken ||
        operator === ts.SyntaxKind.BarBarToken
      ) {
        return kind(e.left) && kind(e.right);
      }
      const loose =
        operator === ts.SyntaxKind.EqualsEqualsToken ||
        operator === ts.SyntaxKind.ExclamationEqualsToken;
      if (
        operator !== ts.SyntaxKind.EqualsEqualsEqualsToken &&
        operator !== ts.SyntaxKind.ExclamationEqualsEqualsToken &&
        !(loose && e.right.kind === ts.SyntaxKind.NullKeyword)
      ) {
        return false;
      }
      if (ts.isTypeOfExpression(e.left) && ts.isStringLiteral(e.right)) asked = e.left.expression;
      else if (
        e.right.kind === ts.SyntaxKind.NullKeyword ||
        (ts.isIdentifier(e.right) && e.right.text === "undefined")
      ) {
        asked = e.left;
      }
    } else if (
      ts.isCallExpression(e) &&
      e.arguments.length === 1 &&
      ts.isPropertyAccessExpression(e.expression) &&
      ts.isIdentifier(e.expression.expression) &&
      e.expression.expression.text === "Array" &&
      e.expression.name.text === "isArray"
    ) {
      [asked] = e.arguments;
    }
    if (asked === undefined || !ts.isIdentifier(asked) || !parameters.includes(asked.text)) {
      return false;
    }
    tested.push(asked.text);
    return true;
  };
  return kind(test) ? tested : undefined;
}

function isKwargsRebindingGuard(statement: ts.IfStatement): boolean {
  const body = statement.parent;
  if (!ts.isBlock(body) || !ts.isFunctionLike(body.parent)) return false;
  if (body.statements[0] !== statement) return false;
  const final = body.parent.parameters[body.parent.parameters.length - 1];
  if (final === undefined || !ts.isIdentifier(final.name) || final.dotDotDotToken) return false;
  const declared = body.parent.parameters.filter((p) => ts.isIdentifier(p.name));
  const parameters = declared.map((p) => p.name.getText());
  const tested = parameterKindTest(statement.expression, parameters);
  if (tested === undefined) return false;
  const last = parameters[parameters.length - 1];
  const clears = (name: string, e: ts.Expression): boolean => {
    while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) e = e.expression;
    if (e.kind === ts.SyntaxKind.NullKeyword) return true;
    if (ts.isIdentifier(e) && e.text === "undefined") return true;
    if (ts.isPropertyAccessExpression(e)) {
      return ts.isIdentifier(e.expression) && e.expression.text === last && e.name.text === name;
    }
    const initializer = declared[parameters.indexOf(name)].initializer;
    return (
      initializer !== undefined &&
      initializer.kind === e.kind &&
      (ts.isLiteralExpression(e) || ts.isIdentifier(e)) &&
      e.text === (initializer as ts.LiteralExpression | ts.Identifier).text
    );
  };
  const isTested = (e: ts.Expression): boolean => {
    while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) e = e.expression;
    return ts.isIdentifier(e) && e.text !== last && tested.includes(e.text);
  };
  let moves = false;
  const rebinds = (branch: ts.Statement | undefined): boolean => {
    if (branch === undefined) return true;
    const statements = ts.isBlock(branch) ? [...branch.statements] : [branch];
    return statements.every((s) => {
      if (!ts.isExpressionStatement(s) || !ts.isBinaryExpression(s.expression)) return false;
      const { left, operatorToken, right } = s.expression;
      if (operatorToken.kind !== ts.SyntaxKind.EqualsToken) return false;
      if (!ts.isIdentifier(left) || !parameters.includes(left.text)) return false;
      if (left.text === last) {
        moves ||= ts.isObjectLiteralExpression(right)
          ? right.properties.some((p) => ts.isSpreadAssignment(p) && isTested(p.expression))
          : isTested(right);
        return true;
      }
      return clears(left.text, right);
    });
  };
  return rebinds(statement.thenStatement) && rebinds(statement.elseStatement) && moves;
}

/**
 * `if (attributes === undefined) [id, attributes] = [":all", id];`: the binding
 * of Ruby's optional positional AHEAD of a required one
 * (`def update(id = :all, attributes)`,
 * `activerecord/lib/active_record/persistence.rb:132`). Ruby fills the required
 * parameter first, so a one-argument call binds `attributes`; a TS caller's one
 * argument lands in the first slot, and the body moves it. The shape is exactly
 * that: no `else`, ahead of anything but other binding guards, a test of the
 * LATER parameter against `undefined`, and one destructuring write that moves
 * the earlier parameter into it. That binds parameters, as
 * {@link isParameterRebinding}'s move does, and is not an arm.
 */
function isLeadingOptionalBinding(statement: ts.IfStatement): boolean {
  const body = statement.parent;
  if (!ts.isBlock(body) || !ts.isFunctionLike(body.parent) || statement.elseStatement) return false;
  const bound = body.parent.parameters.map((p) => p.name.getText());
  for (const earlier of body.statements) {
    if (earlier === statement) break;
    if (!ts.isIfStatement(earlier)) return false;
    if (!isArgumentBindingGuard(earlier) && !isParameterRebinding(earlier)) return false;
  }
  const test = statement.expression;
  if (
    !ts.isBinaryExpression(test) ||
    test.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken ||
    !ts.isIdentifier(test.left) ||
    test.right.getText() !== "undefined"
  ) {
    return false;
  }
  let move: ts.Statement = statement.thenStatement;
  if (ts.isBlock(move)) {
    if (move.statements.length !== 1) return false;
    move = move.statements[0];
  }
  if (!ts.isExpressionStatement(move) || !ts.isBinaryExpression(move.expression)) return false;
  const { left, right, operatorToken } = move.expression;
  if (
    operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
    !ts.isArrayLiteralExpression(left) ||
    !ts.isArrayLiteralExpression(right) ||
    left.elements.length !== 2 ||
    right.elements.length !== 2
  ) {
    return false;
  }
  const [optional, required] = left.elements.map((e) => e.getText());
  let moved = right.elements[1];
  while (ts.isAsExpression(moved) || ts.isParenthesizedExpression(moved)) moved = moved.expression;
  const at = bound.indexOf(optional);
  return (
    at >= 0 &&
    bound.indexOf(required) > at &&
    test.left.text === required &&
    moved.getText() === optional
  );
}

/**
 * `rbBlockGivenP(args[args.length - 1]) ? args.pop() : undefined`: the capture
 * of Ruby's `&block` after a splat (`def validates_with(*args, &block)`,
 * `activemodel/lib/active_model/validations/with.rb:88`). A TS rest parameter
 * comes last, so the block rides in the splat and is popped off it. The test is
 * `typeof args[args.length - 1] === "function"` where no positional can be
 * callable (`def with_lock(*args)`,
 * `activerecord/lib/active_record/locking/pessimistic.rb:92`). That binds
 * a parameter, as {@link isArgumentBindingGuard}'s raise does, and is not an arm.
 */
function isBlockCapture(conditional: ts.ConditionalExpression): boolean {
  const test = conditional.condition;
  let last: ts.Expression | undefined;
  if (ts.isCallExpression(test) && test.expression.getText() === "rbBlockGivenP") {
    [last] = test.arguments;
  } else if (
    ts.isBinaryExpression(test) &&
    test.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
    ts.isTypeOfExpression(test.left) &&
    ts.isStringLiteral(test.right) &&
    test.right.text === "function"
  ) {
    last = test.left.expression;
  }
  if (!last || !ts.isElementAccessExpression(last) || !ts.isIdentifier(last.expression)) {
    return false;
  }
  const args = last.expression.text;
  if (last.argumentExpression.getText() !== `${args}.length - 1`) return false;
  let popped = conditional.whenTrue;
  while (ts.isAsExpression(popped) || ts.isParenthesizedExpression(popped)) {
    popped = popped.expression;
  }
  return popped.getText() === `${args}.pop()` && conditional.whenFalse.getText() === "undefined";
}

/**
 * `...(block !== undefined ? [block] : [])` (or `...(block ? [block] : [])`):
 * the forward of a `&block` bound by {@link isBlockCapture} in the same body
 * (`set_callback(:validate, *args, options, &block)`,
 * `activemodel/lib/active_model/validations.rb:184`). Ruby passes an absent
 * block as nothing at all; the port's block rides as the last argument, so
 * forwarding it has to leave the slot out. That is the `&block` itself, which
 * Ruby emits no token for.
 */
function isBlockForward(conditional: ts.ConditionalExpression): boolean {
  let spread: ts.Node = conditional.parent;
  while (ts.isParenthesizedExpression(spread)) spread = spread.parent;
  if (!ts.isSpreadElement(spread)) return false;
  const { whenTrue, whenFalse } = conditional;
  if (!ts.isArrayLiteralExpression(whenFalse) || whenFalse.elements.length !== 0) return false;
  if (!ts.isArrayLiteralExpression(whenTrue) || whenTrue.elements.length !== 1) return false;
  let forwarded = whenTrue.elements[0];
  while (ts.isAsExpression(forwarded) || ts.isParenthesizedExpression(forwarded)) {
    forwarded = forwarded.expression;
  }
  if (!ts.isIdentifier(forwarded)) return false;
  const block = forwarded.text;
  const test = conditional.condition;
  const given =
    test.getText() === block ||
    (ts.isBinaryExpression(test) &&
      test.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
      test.left.getText() === block &&
      test.right.getText() === "undefined");
  if (!given) return false;
  const fn = ts.findAncestor(conditional, ts.isFunctionLike) as
    ts.FunctionLikeDeclaration | undefined;
  const body = fn?.body;
  if (!body || !ts.isBlock(body)) return false;
  return body.statements.some(
    (statement) =>
      ts.isVariableStatement(statement) &&
      statement.declarationList.declarations.some((declaration) => {
        if (declaration.name.getText() !== block || !declaration.initializer) return false;
        let init = declaration.initializer;
        while (ts.isAsExpression(init) || ts.isParenthesizedExpression(init)) {
          init = init.expression;
        }
        return ts.isConditionalExpression(init) && isBlockCapture(init);
      }),
  );
}

function isKwargsCapture(conditional: ts.ConditionalExpression): boolean {
  let popped = conditional.whenTrue;
  while (ts.isAsExpression(popped) || ts.isParenthesizedExpression(popped)) {
    popped = popped.expression;
  }
  if (!ts.isCallExpression(popped) || !ts.isPropertyAccessExpression(popped.expression)) {
    return false;
  }
  const splat = popped.expression.expression;
  if (popped.expression.name.text !== "pop" || !ts.isIdentifier(splat)) return false;
  const absent = conditional.whenFalse;
  if (!ts.isObjectLiteralExpression(absent) || absent.properties.length > 0) return false;
  let test = conditional.condition;
  if (
    ts.isBinaryExpression(test) &&
    test.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
    ts.isBinaryExpression(test.left) &&
    ts.isTypeOfExpression(test.left.left) &&
    test.right.getText() === `${test.left.left.expression.getText()} !== null`
  ) {
    test = test.left;
  }
  if (
    !ts.isBinaryExpression(test) ||
    test.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken ||
    !ts.isTypeOfExpression(test.left) ||
    !ts.isStringLiteral(test.right) ||
    test.right.text !== "object"
  ) {
    return false;
  }
  let body: ts.Node = conditional;
  while (!ts.isFunctionLike(body.parent)) {
    if (ts.isSourceFile(body.parent)) return false;
    body = body.parent;
  }
  const method = body.parent;
  if (!method.parameters.some((p) => p.dotDotDotToken && p.name.getText() === splat.text)) {
    return false;
  }
  let last: ts.Expression | undefined = test.left.expression;
  if (ts.isIdentifier(last) && ts.isBlock(body)) {
    const name = last.text;
    last = body.statements
      .flatMap((s) => (ts.isVariableStatement(s) ? [...s.declarationList.declarations] : []))
      .find((d) => d.name.getText() === name && d.end <= conditional.pos)?.initializer;
  }
  return (
    last !== undefined &&
    ts.isElementAccessExpression(last) &&
    last.expression.getText() === splat.text &&
    last.argumentExpression.getText() === `${splat.text}.length - 1`
  );
}

/**
 * `Object.hasOwn(klass, "_x") ? klass._x : undefined` (or its
 * `Object.prototype.hasOwnProperty.call` spelling): the read of a Ruby
 * class-level ivar, `@x` in a `def self.` body
 * (`activerecord/lib/active_record/core.rb:230` `@connection_class ||= false`).
 * A Ruby ivar belongs to the object it is set on, so a subclass reads nil; a JS
 * static is inherited through the constructor chain, so the port has to ask for
 * the own property. That is the ivar read itself, which Ruby emits no token
 * for, and is not an arm.
 */
function isOwnIvarRead(conditional: ts.ConditionalExpression): boolean {
  const test = conditional.condition;
  if (!ts.isCallExpression(test) || test.arguments.length !== 2) return false;
  const callee = test.expression.getText();
  if (callee !== "Object.hasOwn" && callee !== "Object.prototype.hasOwnProperty.call") return false;
  const [owner, field] = test.arguments;
  if (!ts.isStringLiteral(field)) return false;
  const absent = conditional.whenFalse.getText();
  if (absent !== "undefined" && absent !== "null") return false;
  let read = conditional.whenTrue;
  while (ts.isAsExpression(read) || ts.isParenthesizedExpression(read)) read = read.expression;
  if (!ts.isPropertyAccessExpression(read) || read.name.text !== field.text) return false;
  let receiver: ts.Expression = read.expression;
  while (ts.isAsExpression(receiver) || ts.isParenthesizedExpression(receiver)) {
    receiver = receiver.expression;
  }
  return receiver.getText() === owner.getText();
}

function extractSkeleton(node: ts.Node | undefined): string[] | undefined {
  if (!node) return undefined;
  const tokens: string[] = [];
  const locals = new Map<string, ts.Expression>();
  const visit = (n: ts.Node): void => {
    switch (n.kind) {
      case ts.SyntaxKind.ConditionalExpression: {
        if (isBlockCapture(n as ts.ConditionalExpression)) return;
        if (isBlockForward(n as ts.ConditionalExpression)) {
          visit((n as ts.ConditionalExpression).whenTrue);
          return;
        }
        if (isKwargsCapture(n as ts.ConditionalExpression)) return;
        if (isOwnIvarRead(n as ts.ConditionalExpression)) return;
        if (
          nativeHashForms(n).some(
            ([form, receiver]) => form === "fetch" && receiver?.kind !== ts.SyntaxKind.ThisKeyword,
          )
        ) {
          break;
        }
        const fallback = rtestFallback(n as ts.ConditionalExpression);
        if (fallback !== undefined) {
          visit((n as ts.ConditionalExpression).condition);
          tokens.push("or");
          visit(fallback);
          return;
        }
        const conjunct = rtestConjunct(n as ts.ConditionalExpression);
        if (conjunct !== undefined) {
          visit((n as ts.ConditionalExpression).condition);
          tokens.push("and");
          visit(conjunct);
          return;
        }
        tokens.push(isNilGuardConditional(n as ts.ConditionalExpression) ? "if:nil-guard" : "if");
        break;
      }
      case ts.SyntaxKind.IfStatement: {
        const write = guardedWrite(n as ts.IfStatement);
        if (write !== undefined) {
          tokens.push("or");
          visit(write);
          return;
        }
        const raise = orRaise(n as ts.IfStatement);
        if (raise !== undefined) {
          tokens.push("or");
          visit(raise);
          return;
        }
        if (isArgumentBindingGuard(n as ts.IfStatement)) return;
        if (isParameterRebinding(n as ts.IfStatement)) return;
        if (isLeadingOptionalBinding(n as ts.IfStatement)) return;
        if (isKwargsRebindingGuard(n as ts.IfStatement)) {
          visit((n as ts.IfStatement).thenStatement);
          const alternate = (n as ts.IfStatement).elseStatement;
          if (alternate !== undefined) visit(alternate);
          return;
        }
        tokens.push("if");
        break;
      }
      case ts.SyntaxKind.CaseClause:
        if (!isFallenThroughInto(n as ts.CaseClause)) tokens.push("if");
        break;
      case ts.SyntaxKind.BinaryExpression: {
        const bin = n as ts.BinaryExpression;
        const shortCircuit = skeletonLogicalOpToken(bin.operatorToken.kind);
        const whenList =
          bin.operatorToken.kind === ts.SyntaxKind.BarBarToken ? whenListChain(bin) : undefined;
        if (whenList !== undefined) {
          for (let i = 0; i < whenList.absorbed; i++) tokens.push("or:string-subclass");
          if (whenList.arity > 1) tokens.push(`when:${whenList.arity}`);
          whenList.leaves.forEach(visit);
          return;
        }
        if (shortCircuit !== undefined) {
          visit(bin.left);
          tokens.push(
            bin.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
              ? (narrowingAndToken(bin) ?? shortCircuit)
              : shortCircuit,
          );
          visit(bin.right);
          return;
        }
        break;
      }
      case ts.SyntaxKind.WhileStatement:
      case ts.SyntaxKind.ForStatement:
        tokens.push(isRetryLoop(n as ts.ForStatement | ts.WhileStatement) ? "loop:retry" : "loop");
        break;
      case ts.SyntaxKind.ForOfStatement: {
        const collected = awaitedCollect(n as ts.ForOfStatement);
        if (collected !== undefined) {
          visit((n as ts.ForOfStatement).expression);
          tokens.push(collected.block ? "loop:collect" : "ref:map");
          collected.nodes.forEach(visit);
          return;
        }
        const some = awaitedPredicate(n as ts.ForOfStatement);
        if (some !== undefined) {
          visit((n as ts.ForOfStatement).expression);
          tokens.push("loop:predicate");
          some.statements.forEach(visit);
          tokens.push("if:predicate");
          visit(some.test);
          return;
        }
        const predicate = awaitedFilter(n as ts.ForOfStatement);
        if (predicate !== undefined) {
          visit((n as ts.ForOfStatement).expression);
          tokens.push("ref:filter");
          visit(predicate);
          return;
        }
        tokens.push("loop");
        break;
      }
      case ts.SyntaxKind.DoStatement:
      case ts.SyntaxKind.ForInStatement:
        tokens.push("loop");
        break;
      case ts.SyntaxKind.TryStatement:
        tokens.push("try");
        break;
      case ts.SyntaxKind.CatchClause:
        visitCatchClause(n as ts.CatchClause);
        return;
      case ts.SyntaxKind.VariableDeclaration: {
        const { name, initializer } = n as ts.VariableDeclaration;
        if (ts.isIdentifier(name) && initializer) locals.set(name.text, initializer);
        break;
      }
      case ts.SyntaxKind.ThrowStatement: {
        // The thrown class, as extract-ruby-api.rb#skeleton_raise_class carries
        // it for `raise Foo, "m"` / `raise Foo.new("m")` — the LAST segment of
        // a qualified constructor, matching how `new:Ctor` is spelled below. A
        // rethrow (`throw e`) and a `throw someCall()` name no class and keep
        // the bare token, as Ruby's bare `raise` does.
        const thrown = (n as ts.ThrowStatement).expression;
        const ctor = ts.isNewExpression(thrown) ? thrown.expression : undefined;
        const cls = ctor
          ? ts.isIdentifier(ctor)
            ? ctor.text
            : ts.isPropertyAccessExpression(ctor)
              ? ctor.name.text
              : undefined
          : undefined;
        tokens.push(cls === undefined ? "throw" : `throw:${cls}`);
        tokens.push(...thrownMessages(thrown, [], locals));
        break;
      }
      case ts.SyntaxKind.NewExpression: {
        const ctor = (n as ts.NewExpression).expression;
        tokens.push(
          `new:${
            ts.isIdentifier(ctor)
              ? ctor.text
              : ts.isPropertyAccessExpression(ctor)
                ? ctor.name.text
                : "?"
          }`,
        );
        break;
      }
      // Receiver before the call it receives, matching
      // extract-ruby-api.rb#walk_for_skeleton; the two orders must agree.
      case ts.SyntaxKind.CallExpression: {
        const call = n as ts.CallExpression;
        const callee = call.expression;
        if (ts.isIdentifier(callee)) {
          tokens.push(`ref:${callee.text}`);
        } else if (ts.isPropertyAccessExpression(callee)) {
          visit(callee.expression);
          tokens.push(`ref:${memberNameText(callee.name)}`);
        } else if (callee.kind === ts.SyntaxKind.SuperKeyword) {
          tokens.push("ref:super");
        } else {
          visit(callee);
        }
        call.arguments.forEach(visit);
        return;
      }
      case ts.SyntaxKind.PropertyAccessExpression: {
        const access = n as ts.PropertyAccessExpression;
        visit(access.expression);
        if (!isAssignmentWriteTarget(access)) {
          tokens.push(`ref:${access.name.text}`);
        }
        return;
      }
      case ts.SyntaxKind.ElementAccessExpression: {
        const access = n as ts.ElementAccessExpression;
        visit(access.expression);
        tokens.push(isAssignmentWriteTarget(access) ? "assign:computed" : "ref:get");
        visit(access.argumentExpression);
        return;
      }
    }
    ts.forEachChild(n, visit);
  };
  const visitCatchClause = (clause: ts.CatchClause): void => {
    const statements = clause.block.statements;
    const binding = clause.variableDeclaration?.name;
    const bound = binding !== undefined && ts.isIdentifier(binding) ? binding.text : undefined;
    const chain = statements.find((s) => ts.isIfStatement(s) && isInstanceOfTest(s.expression));
    if (chain === undefined) {
      tokens.push("rescue");
      const guarded = statements.length > 0 && isRescueClassGuard(statements[0], bound);
      statements.slice(guarded ? 1 : 0).forEach(visit);
      return;
    }
    const filtered =
      statements.length === 2 &&
      isRethrowOf(statements[1], bound) &&
      everyCatchArmExits(chain as ts.IfStatement);
    for (const statement of statements) {
      if (statement === chain) visitCatchArms(statement as ts.IfStatement, bound);
      else if (!filtered) visit(statement);
    }
  };
  const visitCatchArms = (arm: ts.IfStatement, bound: string | undefined): void => {
    tokens.push("rescue");
    visit(arm.thenStatement);
    const alternate = arm.elseStatement;
    if (alternate === undefined || isRethrowOf(alternate, bound)) return;
    if (ts.isIfStatement(alternate) && isInstanceOfTest(alternate.expression)) {
      visitCatchArms(alternate, bound);
      return;
    }
    if (!ts.isIfStatement(alternate)) tokens.push("rescue");
    visit(alternate);
  };
  // The body ITSELF, not just its children: an expression-bodied arrow
  // (`= (x) => where(x)`) IS the call site, and Ruby's walk_for_skeleton covers it.
  visit(node);
  return tokens.length === 0 ? undefined : tokens;
}

/** The messages a `throw` names, read through a local and through `Klass.build("m")`. */
function thrownMessages(
  thrown: ts.Expression,
  more: readonly ts.Expression[],
  locals: ReadonlyMap<string, ts.Expression>,
): string[] {
  const local = ts.isIdentifier(thrown) ? locals.get(thrown.text) : undefined;
  if (local) return thrownMessages(local, more, new Map());
  if (
    ts.isCallExpression(thrown) &&
    /^(excSetupMessage|rbMakeException)$/.test(thrown.expression.getText())
  )
    return thrownMessages(thrown.arguments[0], thrown.arguments.slice(1), locals);
  const built =
    ts.isCallExpression(thrown) &&
    ts.isPropertyAccessExpression(thrown.expression) &&
    /^([A-Z]\w*\.)*[A-Z]\w*$/.test(thrown.expression.expression.getText());
  if (!built && !ts.isNewExpression(thrown)) return [];
  const callee = built ? thrown.expression.expression : thrown.expression;
  const cls = callee.getText().split(".").at(-1);
  return [...(thrown.arguments ?? []), ...more].flatMap((arg) => {
    const parts = (messageParts(arg) ?? []).map((part) => part ?? "\0");
    const fragments = parts
      .join("")
      .split("\0")
      .map((text) => text.replace(/\s+/g, " ").trim());
    return fragments.some((text) => text !== "") ? [`msg:${cls}:${JSON.stringify(fragments)}`] : [];
  });
}

function messageParts(node: ts.Expression): (string | null)[] | undefined {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node)) return messageParts(node.expression);
  if (ts.isTemplateExpression(node))
    return [node.head.text, ...node.templateSpans.flatMap((span) => [null, span.literal.text])];
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const sides = [messageParts(node.left), messageParts(node.right)];
    return sides.some((side) => side) ? sides.flatMap((side) => side ?? [null]) : undefined;
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    if (ts.isIdentifier(callee) && callee.text === "squish" && node.arguments[0])
      return messageParts(node.arguments[0]);
    if (ts.isPropertyAccessExpression(callee) && callee.name.text === "trim")
      return messageParts(callee.expression);
  }
  return undefined;
}

function extractShapeTokens(node: ts.Node | undefined): string[] | undefined {
  if (!node) return undefined;
  const tokens: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const recv = n.expression.expression;
      if (ts.isIdentifier(recv) && /^[A-Z]/.test(recv.text)) tokens.push(`recv:${recv.text}`);
    } else if (ts.isNewExpression(n) && isThrownConstruction(n)) {
      for (const arg of n.arguments ?? [])
        if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))
          tokens.push(`msg:${arg.text}`);
    } else if (ts.isElementAccessExpression(n)) {
      const index = n.argumentExpression;
      if (ts.isNumericLiteral(index)) tokens.push(`[num:${index.text}]`);
      else if (ts.isStringLiteral(index) || ts.isNoSubstitutionTemplateLiteral(index))
        tokens.push(`[str:${index.text}]`);
      else tokens.push("[]");
    } else if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n))
      tokens.push(`op:${ts.tokenToString(n.operator) ?? "?"}`);
    else if (ts.isTypeOfExpression(n)) tokens.push("op:typeof");
    else if (ts.isSpreadElement(n)) tokens.push("...");
    else if (ts.isConditionalExpression(n)) tokens.push("?:");
    else if (ts.isClassExpression(n)) tokens.push("class");
    else if (ts.isTemplateExpression(n))
      tokens.push(
        `tpl:${[n.head.text, ...n.templateSpans.map((span) => span.literal.text)].join("${}")}`,
      );
    ts.forEachChild(n, visit);
  };
  visit(node);
  return tokens.length === 0 ? undefined : tokens;
}

function extractCalls(node: ts.Node | undefined, conventions: Conventions): string[] | undefined {
  const names = collectCalls(node, undefined, conventions);
  return names === undefined ? undefined : [...names].sort();
}

/**
 * Every SYNTACTIC call site in the body, in source order, with its argument
 * descriptors (RFC 0025 `## Call-argument fidelity`, RFC 0095 §Design). The
 * Ruby half is extract-ruby-api.rb#collect_call_args and the descriptor grammar
 * is shared: `id:` / `num:` / `str:` / `bool:` / `nil` / `sym:` / `const:` /
 * `call:` / `kwargs{k=…}`, plus the OPAQUE spellings (`?`, `array`, `hash`,
 * `str-interp`, `binop:<op>`, `unary:<op><desc>`, `ternary`, `*splat`) that tell the
 * comparator to skip the site rather than guess at it, and the per-site
 * `splat` / `block` flags.
 *
 * Kept beside `collectCalls` rather than folded into it: that stream credits a
 * bare property READ (`this.joinsValues`) as a call, because Ruby has no field
 * access. A read is not a call site and carries no argument list, so recording
 * it here would make "the TS body has no comparable site" indistinguishable
 * from "the TS body calls it with zero arguments" — which manufactures rows.
 */
function extractCallArgs(node: ts.Node | undefined): CallSite[] | undefined {
  if (!node) return undefined;
  const sites: CallSite[] = [];
  walkForCallArgs(node, sites);
  return sites.length === 0 ? undefined : sites;
}

function walkForCallArgs(node: ts.Node, sites: CallSite[]): void {
  const visit = (n: ts.Node): void => {
    for (const [form, receiver, key] of nativeHashForms(n)) {
      const tail = receiver === undefined ? undefined : receiverTailName(receiver);
      if (key === undefined || tail === undefined) continue;
      sites.push({
        name: `${NATIVE_FORM_PREFIX}${form}`,
        args: [key],
        flags: [],
        recv: `id:${tail}`,
      });
    }
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
      recordCallSite(n, sites, visit);
      return;
    }
    ts.forEachChild(n, visit);
  };
  // The body ITSELF, not just its children: an expression-bodied arrow
  // (`= (x) => where(x)`) IS the call site, and Ruby's body walk covers it.
  visit(node);
}

/**
 * Terminal, like extract-ruby-api.rb#record_call_site: the receiver is walked,
 * then the site is emitted, then the arguments are walked — so `foo(bar(1))` is
 * exactly two sites in source order, and no node is recorded twice.
 */
function recordCallSite(
  call: ts.CallExpression | ts.NewExpression,
  sites: CallSite[],
  visit: (n: ts.Node) => void,
): void {
  const callee = call.expression;
  const wrapped = ts.isPropertyAccessExpression(callee)
    ? enumerableWrapped(callee.expression)
    : undefined;
  if (wrapped !== undefined) visit(wrapped);
  else if (!ts.isIdentifier(callee) && callee.kind !== ts.SyntaxKind.SuperKeyword) visit(callee);

  const underscored = underscoredCallName(callee);
  const name =
    callSiteName(call) ?? underscored ?? (isSuperMethodCall(callee) ? "super" : undefined);
  if (name !== undefined && !(ts.isNewExpression(call) && isThrownConstruction(call))) {
    const flags: string[] = [
      ...(isOptionalCall(call) ? ["optional"] : []),
      ...(name === underscored ? ["underscored"] : []),
    ];
    const args = describeArgs(
      ts.isIdentifier(callee) && CONST_FAMILY_CALLEES.has(callee.text)
        ? ts.factory.createNodeArray(call.arguments?.slice(1))
        : call.arguments,
      flags,
    );
    const recv =
      wrapped !== undefined
        ? describeArg(wrapped, []).replace(/~other$/, "")
        : ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)
          ? describeArg(skipInstantiation(callee.expression), []).replace(/~other$/, "")
          : undefined;
    const rubyCompat = ts.isIdentifier(callee)
      ? rubyCompatBindingsFor(call.getSourceFile()).get(callee.text)
      : undefined;
    const activeSupport = ts.isIdentifier(callee)
      ? activeSupportBindingsFor(call.getSourceFile()).get(callee.text)
      : undefined;
    const newOf = !ts.isNewExpression(call)
      ? undefined
      : ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : undefined;
    const installedParams = args.includes("nil") ? installedCalleeParams(call) : undefined;
    sites.push({
      name,
      args,
      flags: [...new Set(flags)],
      ...(newOf !== undefined ? { newOf } : {}),
      ...(recv !== undefined && recv !== "?" && recv !== "id:this" && !recv.startsWith("const:")
        ? { recv }
        : {}),
      ...(rubyCompat !== undefined ? { rubyCompat } : {}),
      ...(activeSupport !== undefined ? { activeSupport } : {}),
      ...(installedParams !== undefined ? { installedParams } : {}),
    });
  }

  call.arguments?.forEach(visit);
}

function installedCalleeParams(
  call: ts.CallExpression | ts.NewExpression,
): ParamInfo[] | undefined {
  const declaration = currentChecker?.getResolvedSignature(call)?.declaration;
  if (declaration === undefined || !ts.isFunctionLike(declaration)) return undefined;
  const file = declaration.getSourceFile().fileName;
  if (!file.includes("/node_modules/") || /\/lib\.[^/]*\.d\.ts$/.test(file)) return undefined;
  return extractParameters(declaration.parameters);
}

/**
 * ruby-compat's `new Enumerable(x)` wrapper, imported from `@blazetrails/ruby-compat`,
 * is Ruby's `x` itself:
 * `new Enumerable(xs).partition(fn)` is `xs.partition(&fn)`, so a member call
 * on it reads its one constructor argument as the receiver and the
 * construction makes no call of its own.
 */
function enumerableWrapped(expr: ts.Expression): ts.Expression | undefined {
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isNewExpression(expr) || !ts.isIdentifier(expr.expression)) return undefined;
  const name = rubyCompatBindingsFor(expr.getSourceFile()).get(expr.expression.text);
  return name === "Enumerable" && expr.arguments?.length === 1 ? expr.arguments[0] : undefined;
}

/**
 * `throw new Foo(msg)` — the operand of a `throw`, which Rails spells EITHER
 * `raise Foo, msg` (no `.new` call, and `raise` itself is filtered as noise on
 * the Ruby side) or `raise Foo.new(msg)` (a `new` call in that position). The
 * position is therefore ambiguous, exactly as a hoisted closure's calls are:
 * the ORDER stream drops the name rather than picking a side, since a
 * `throw` in an early guard would otherwise pin `constructor` at the front of
 * the sequence — deduplicated at first occurrence — ahead of the real `X.new`
 * the Rails body makes later, which is what the `order:constructor,…` rows
 * #6404 baselined actually were. The call SET is unaffected: whichever way
 * Rails spells the raise, an instantiation happens.
 *
 * The ARGUMENT stream drops it for the same reason, and drops it rather than
 * marking it uncomparable: an uncomparable site still occupies a pairing slot,
 * so Rails' `OpenSSL::Cipher.new(CIPHER_TYPE)` would go on consuming the guard
 * message instead of pairing with the real construction the TS body makes
 * later — the row would disappear and the comparison it should have made would
 * never happen.
 *
 * Only the throw's own operand is ambiguous: a `new` nested inside one
 * (`throw wrap(new Foo())`) has an unambiguous position.
 */
function isThrownConstruction(call: ts.NewExpression): boolean {
  const parent = call.parent;
  return parent !== undefined && ts.isThrowStatement(parent) && parent.expression === call;
}

function isOptionalCall(call: ts.CallExpression | ts.NewExpression): boolean {
  if (ts.isNewExpression(call)) return false;
  const callee = call.expression;
  return (
    call.questionDotToken !== undefined ||
    (ts.isPropertyAccessExpression(callee) && callee.questionDotToken !== undefined)
  );
}

function underscoredCallName(callee: ts.Expression): string | undefined {
  const name = ts.isIdentifier(callee)
    ? callee.text
    : ts.isPropertyAccessExpression(callee)
      ? memberNameText(callee.name)
      : undefined;
  return name !== undefined && /^_+[a-z]/.test(name) ? name : undefined;
}

function isSuperMethodCall(callee: ts.Expression): boolean {
  if (!ts.isCallExpression(callee)) return false;
  const named = callee.expression;
  return (
    (ts.isIdentifier(named) && named.text === "superMethod") ||
    (ts.isPropertyAccessExpression(named) && named.name.text === "superMethod")
  );
}

/**
 * The site name, under the SAME filter extract-ruby-api.rb#call_site_name
 * applies (`:2385-2396`): a name starting with `_`, or with anything other than
 * a lowercase letter, is dropped. Ruby never emits such a site, so recording one
 * here manufactures a TS-only site that can never pair with the Ruby stream.
 */
function callSiteName(call: ts.CallExpression | ts.NewExpression): string | undefined {
  // `new Foo(...)` is Ruby's `Foo.new(...)`. TS has no method named `new`, so
  // `constructor` IS this site's raw TS spelling — the one conventions.ts:952
  // maps Ruby `new` onto, and the one `calls` / `callSeq` already record.
  if (ts.isNewExpression(call)) return "constructor";
  const callee = call.expression;
  if (callee.kind === ts.SyntaxKind.SuperKeyword) return "super";
  const name = ts.isIdentifier(callee)
    ? callee.text
    : ts.isPropertyAccessExpression(callee)
      ? memberNameText(callee.name)
      : undefined;
  if (name === undefined || name.startsWith("_") || !/^[a-z]/.test(name)) return undefined;
  return name;
}

/**
 * `X.call(this, …)` / `X.apply(this, …)` is the project's `this`-typed mixin
 * convention (docs/porting/modules.md "Module mixins"), and the call SET already credits the
 * dispatched `X` alongside the literal `call`/`apply` (see collectCalls). In
 * ARGUMENT position the site name alone reads as `call:call`, which can never
 * pair with Ruby's `call:x` for the same dispatch — so resolve it here too,
 * through the same import aliases.
 */
function dispatchedCallName(call: ts.CallExpression): string | undefined {
  const callee = call.expression;
  if (!ts.isPropertyAccessExpression(callee)) return undefined;
  const prop = callee.name.text;
  if (prop !== "call" && prop !== "apply") return undefined;
  if (!ts.isIdentifier(callee.expression)) return undefined;
  if (call.arguments[0]?.kind !== ts.SyntaxKind.ThisKeyword) return undefined;
  const name = currentImportAliases?.get(callee.expression.text) ?? callee.expression.text;
  if (name.startsWith("_") || !/^[a-z]/.test(name)) return undefined;
  return name;
}

function isMarkedBlockArg(expr: ts.Expression): boolean {
  if (!ts.isCallExpression(expr)) return false;
  if (!ts.isIdentifier(expr.expression)) return false;
  if (rubyCompatBindingsFor(expr.getSourceFile()).get(expr.expression.text) !== "block") {
    return false;
  }
  if (expr.arguments.length !== 1) return false;
  const inner = expr.arguments[0];
  return ts.isArrowFunction(inner) || ts.isFunctionExpression(inner);
}

function describeArgs(args: ts.NodeArray<ts.Expression> | undefined, flags: string[]): string[] {
  if (!args) return [];
  const out: string[] = [];
  for (const arg of args) {
    const expr = unwrapArg(arg);
    // Ruby drops a block (`each { … }`) and a block-pass (`&blk`) from the
    // argument list and flags the site instead; the port's callback argument is
    // the same thing, so it is flagged and dropped here too.
    if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) {
      flags.push("block");
      continue;
    }
    // `block(fn)` is ruby-compat's brand for a block passed into a
    // value-or-block argument position (`rb_block_given_p`,
    // `vendor/ruby/v3.3.11/eval.c:866`). It IS the block, so it drops like one.
    if (isMarkedBlockArg(expr)) {
      flags.push("block");
      continue;
    }
    if (ts.isSpreadElement(expr)) {
      flags.push("splat");
      out.push("*splat");
      continue;
    }
    out.push(describeArg(expr, flags));
  }
  return out;
}

/** `await x`, `x as T`, `x!`, `(x)` and `x satisfies T` all describe as `x`. */
function unwrapArg(node: ts.Expression): ts.Expression {
  let expr = node;
  for (;;) {
    if (ts.isParenthesizedExpression(expr) || ts.isAwaitExpression(expr)) expr = expr.expression;
    else if (ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr)) expr = expr.expression;
    else if (ts.isNonNullExpression(expr)) expr = expr.expression;
    else return expr;
  }
}

/**
 * Mirrors extract-ruby-api.rb#escape_descriptor_text: the four grammar
 * delimiters, so a string VALUE carrying one does not read as one. Rationale
 * and the inverse: call-args.ts#unescapeDescriptorText.
 */
function escapeDescriptorText(text: string): string {
  return text.replace(/[%,={}]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function productFactors(node: ts.Expression): string[] | undefined {
  const expr = unwrapArg(node);
  if (ts.isBinaryExpression(expr)) {
    if (expr.operatorToken.kind !== ts.SyntaxKind.AsteriskToken) return undefined;
    const left = productFactors(expr.left);
    const right = productFactors(expr.right);
    return left !== undefined && right !== undefined ? [...left, ...right] : undefined;
  }
  const factor = describeArg(expr, []);
  return /^(num|id):/.test(factor) ? [factor] : undefined;
}

/**
 * The Ruby reader an argument's native positional read ports: `xs[0] ?? null`
 * is `xs.first` and `xs.at(-1)` is `xs.last` (RFC 0194). A bare `xs[0]` is
 * left alone, since it also ports `args[0]` of a splat.
 */
function positionalReadName(expr: ts.Expression): string | undefined {
  if (
    ts.isBinaryExpression(expr) &&
    expr.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
    expr.right.kind === ts.SyntaxKind.NullKeyword
  ) {
    const left = unwrapArg(expr.left);
    return ts.isElementAccessExpression(left) && left.argumentExpression.getText() === "0"
      ? "first"
      : positionalReadName(left);
  }
  return ts.isCallExpression(expr) &&
    ts.isPropertyAccessExpression(expr.expression) &&
    expr.expression.name.text === "at" &&
    expr.arguments.length === 1 &&
    expr.arguments[0].getText() === "-1"
    ? "last"
    : undefined;
}

function describeArg(node: ts.Expression, flags: string[]): string {
  const expr = unwrapArg(node);
  if (ts.isIdentifier(expr)) {
    if (expr.text === "undefined") return "nil";
    return /^[A-Z]/.test(expr.text) ? `const:${expr.text}` : `id:${expr.text}`;
  }
  if (expr.kind === ts.SyntaxKind.ThisKeyword) return "id:this";
  if (ts.isNumericLiteral(expr) || ts.isBigIntLiteral(expr)) return `num:${expr.text}`;
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr))
    return `str:${escapeDescriptorText(expr.text)}`;
  const symbol = symbolForName(expr);
  if (symbol !== undefined) return `sym:${escapeDescriptorText(symbol)}`;
  if (ts.isTemplateExpression(expr)) return "str-interp";
  if (expr.kind === ts.SyntaxKind.TrueKeyword) return "bool:true";
  if (expr.kind === ts.SyntaxKind.FalseKeyword) return "bool:false";
  if (expr.kind === ts.SyntaxKind.NullKeyword) return "nil";
  if (ts.isNewExpression(expr)) return "call:constructor";
  const positional = positionalReadName(expr);
  if (positional !== undefined) return `call:${positional}`;
  if (ts.isCallExpression(expr) && expr.expression.getText() === "Object.fromEntries") {
    return "call:toH";
  }
  if (ts.isCallExpression(expr)) {
    const dispatched = dispatchedCallName(expr);
    if (dispatched !== undefined) return `call:${dispatched}`;
    const sent = expr.arguments[1];
    const sender = ts.isIdentifier(expr.expression)
      ? (currentImportAliases?.get(expr.expression.text) ?? expr.expression.text)
      : undefined;
    if (sender !== undefined && SEND_CALLEES.has(sender) && sent !== undefined) {
      // A computed method name is Ruby's own `send` / `public_send` call.
      if (!ts.isStringLiteralLike(sent)) return `call:${SEND_CALLEES_RUBY_NAME[sender]}`;
      return `call:${sent.text}`;
    }
    if (expr.expression.getText() === "Math.trunc" && expr.arguments.length === 1) {
      return "call:toI";
    }
    if (nativeValueForms(expr).includes("compact")) return "call:compact";
    const name = callSiteName(expr);
    if (name === undefined) return "?";
    return nativeSpellingOnOtherReceiver(expr, name) ? `call:${name}~other` : `call:${name}`;
  }
  if (ts.isPropertyAccessExpression(expr)) {
    if (expr.name.text === "prototype") return describeArg(expr.expression, flags);
    // A property READ is Ruby's reader send (`x.foo`) or its ivar (`@foo`) —
    // `const:` when the name is constant-shaped, matching `Foo::BAR`.
    const name = expr.name.text;
    if (/^[A-Z]/.test(name)) return `const:${name}`;
    return expr.expression.kind === ts.SyntaxKind.ThisKeyword ? `id:${name}` : `call:${name}`;
  }
  if (ts.isObjectLiteralExpression(expr)) return describeObjectLiteral(expr, flags);
  if (ts.isArrayLiteralExpression(expr)) return "array";
  if (ts.isBinaryExpression(expr)) {
    const factors = productFactors(expr);
    if (factors !== undefined) flags.push(`product=${factors.join("*")}`);
    return `binop:${ts.tokenToString(expr.operatorToken.kind) ?? "?"}`;
  }
  if (ts.isPrefixUnaryExpression(expr) || ts.isPostfixUnaryExpression(expr)) {
    // `-1` is one negative numeric literal, not an operator applied to a value
    // — the twin of extract-ruby-api.rb#describe_unary's fold. Without it the
    // Ruby side's `num:-1` meets an opaque descriptor here and the whole call
    // site drops out of the argument gate.
    if (
      ts.isPrefixUnaryExpression(expr) &&
      expr.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(expr.operand)
    ) {
      return `num:-${expr.operand.text}`;
    }
    return `unary:${ts.tokenToString(expr.operator)}${describeArg(expr.operand, flags)}`;
  }
  if (ts.isConditionalExpression(expr)) return "ternary";
  return "?";
}

/**
 * An object literal is the port's spelling of Ruby's keyword arguments, and
 * extract-ruby-api.rb#describe_hash reads a keyword-shaped `{ … }` as
 * `kwargs{…}` for exactly that reason. Anything else — a computed, string or
 * numeric key, or an empty literal — is the opaque `hash` of RFC 0025 §1.
 */
function describeObjectLiteral(node: ts.ObjectLiteralExpression, flags: string[]): string {
  if (node.properties.length === 0) return "hash";
  const pairs: string[] = [];
  for (const prop of node.properties) {
    if (ts.isShorthandPropertyAssignment(prop)) {
      pairs.push(`${prop.name.text}=id:${prop.name.text}`);
    } else if (ts.isSpreadAssignment(prop)) {
      flags.push("splat");
      pairs.push("**splat");
    } else if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name)) {
      pairs.push(`${prop.name.text}=${describeArg(prop.initializer, flags)}`);
    } else {
      return "hash";
    }
  }
  return `kwargs{${pairs.join(",")}}`;
}

/**
 * The port's spelling of a Ruby block: an inline callback argument, bare or
 * wrapped in `@blazetrails/ruby-compat`'s `block(...)` brand — the one shape a
 * `Hash#fetch` / `Hash#dig` port can pass its `do … end` in, since the brand is
 * how the arm is dispatched at runtime. {@link isMarkedBlockArg} resolves the
 * brand through the file's imports, so a same-named local cannot impersonate it
 * and defer a value argument that Ruby evaluates before the call.
 */
function isFunctionArgument(node: ts.Node): boolean {
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return true;
  return ts.isExpression(node) && isMarkedBlockArg(node);
}

/**
 * The settle parameter of `new Promise((resolve) => …)` — the name a
 * suspension's timer callback must be, for {@link isSuspensionTimer}. A
 * `Promise` constructed with anything but a single function argument, or whose
 * executor takes no named first parameter, has no settler.
 */
function promiseSettlerName(n: ts.NewExpression): string | undefined {
  if (!ts.isIdentifier(n.expression) || n.expression.text !== "Promise") return undefined;
  const args = n.arguments ?? [];
  if (args.length !== 1) return undefined;
  const executor = args[0];
  if (!ts.isArrowFunction(executor) && !ts.isFunctionExpression(executor)) return undefined;
  const settle = executor.parameters[0]?.name;
  return settle !== undefined && ts.isIdentifier(settle) ? settle.text : undefined;
}

/**
 * Whether a call is the one-shot SUSPENSION that ports `Kernel#sleep` — a
 * `setTimeout` whose callback is the settle parameter of an enclosing
 * `new Promise`, the whole of `new Promise((resolve) => setTimeout(resolve, ms))`.
 * A `setTimeout` that schedules work (a deadline, a retry, a callback) is not
 * a suspension and credits nothing, which is what keeps the `sleep` row in
 * {@link NATIVE_FORM_ANALOGUES} scoped to the form its rationale covers.
 */
function isSuspensionTimer(
  callee: string,
  n: ts.CallExpression,
  promiseSettlers: readonly string[],
): boolean {
  if (callee !== "setTimeout") return false;
  const callback = n.arguments[0];
  return (
    callback !== undefined && ts.isIdentifier(callback) && promiseSettlers.includes(callback.text)
  );
}

function answersVoid(n: ts.Node): boolean {
  let fn: ts.Node | undefined = n;
  while (fn !== undefined && !ts.isFunctionLike(fn)) fn = fn.parent;
  const type = fn === undefined ? undefined : fn.type?.getText();
  return type === "void" || type === "Promise<void>";
}

function collectCalls(
  node: ts.Node | undefined,
  skipHoistedClosures = false,
  conventions: Conventions,
): string[] | undefined {
  if (!node) return undefined;
  const aliases = currentImportAliases;
  const resolve = (name: string): string => aliases?.get(name) ?? name;
  const names = new Set<string>();
  // Names a hoisted closure — `const block = async () => { … }`, later handed
  // to `lock.synchronize(block)` — is the only source of. Such a body has no
  // fixed position in the stream: Ruby records a `caller = lambda do … end` at
  // its DEFINITION (sqlite3_adapter.rb:569-584) but an inline
  // `lock.synchronize do … end` at the CALL it hangs off
  // (connection_pool.rb:344), and the port spells both the same way whenever a
  // branch runs the body without the wrapper. So the ORDER stream drops those
  // names outright — position unknown is not position wrong — rather than
  // picking a side and flagging every body that matches the other. The call SET
  // is unaffected: it is collected with `skipHoistedClosures` off, so every
  // name inside a hoisted closure still counts toward it. A name the enclosing
  // body ALSO calls is dropped with it, deliberately: the enclosing occurrence
  // is no less ambiguous, since Ruby's single counterpart may correspond to
  // either position.
  const hoisted = skipHoistedClosures ? hoistedClosureCalls(node, conventions) : undefined;
  const invoked = skipHoistedClosures ? invokedCallKeys(node) : undefined;
  const addNegated = (expr: ts.Node, ...called: string[]): void => {
    if (!isNegatedOperand(expr)) return;
    for (const c of called) names.add(`${NEGATED_CALL_PREFIX}${c}`);
  };
  // The callback-negated half of the same marker (see hasNegatedCallbackBody).
  const addCallbackNegated = (args: readonly ts.Expression[], ...called: string[]): void => {
    if (!args.some(hasNegatedCallbackBody)) return;
    for (const c of called) names.add(`${NEGATED_CALL_PREFIX}${c}`);
  };
  // Marked only when EVERY occurrence that credited the name was a foreign
  // read — the same shape as the Ruby side's `weak` tally.
  const occurrences = new Map<string, number>();
  const foreignReadOccurrences = new Map<string, number>();
  const tally = (map: Map<string, number>, name: string): void => {
    map.set(name, (map.get(name) ?? 0) + 1);
  };
  const promiseSettlers: string[] = [];
  const hashForms = new Set<string>();
  const addHashForm = (form: string, receiver: ts.Expression | undefined): void => {
    if (skipHoistedClosures || receiver === undefined) return;
    hashForms.add(`${NATIVE_FORM_PREFIX}${form}`);
    const tails =
      form === "spread" ? spreadReceiverNames(receiver, conventions) : [receiverTailName(receiver)];
    for (const tail of tails) {
      if (tail !== undefined) hashForms.add(`${NATIVE_FORM_PREFIX}${form}:${tail}`);
    }
    if (form === "delete" && answersVoid(receiver)) {
      hashForms.add(`${NATIVE_FORM_PREFIX}delete:void`);
    }
    if (checkerProvenKind(receiver) === "object") {
      if (form === "spread") hashForms.add(`${NATIVE_FORM_PREFIX}${TYPED_NATIVE_FORM.merge}`);
      if (form === "assign" && assignSourceProven(receiver)) {
        hashForms.add(`${NATIVE_FORM_PREFIX}${TYPED_NATIVE_FORM.mergeBang}`);
        hashForms.add(`${NATIVE_FORM_PREFIX}${TYPED_NATIVE_FORM.update}`);
      }
    }
  };
  const visit = (n: ts.Node): void => {
    for (const [form, receiver] of nativeHashForms(n)) {
      if (skipHoistedClosures && form === "spread") names.add(`${NATIVE_FORM_PREFIX}spread`);
      addHashForm(form, receiver);
    }
    if (
      !skipHoistedClosures &&
      ts.isConditionalExpression(n) &&
      nativeHashForms(n).some(
        ([form, receiver]) => form === "fetch" && checkerProvenKind(receiver!) === "object",
      ) &&
      readCannotBeUndefined(n.whenTrue)
    ) {
      hashForms.add(`${NATIVE_FORM_PREFIX}${TYPED_NATIVE_FORM.fetch}`);
    }
    if (!skipHoistedClosures) {
      for (const form of nativeValueForms(n)) names.add(`${NATIVE_FORM_PREFIX}${form}`);
    }
    if (!skipHoistedClosures && isPlainObjectConstruction(n)) {
      names.add(`${NATIVE_FORM_PREFIX}object`);
    }
    if (ts.isNewExpression(n)) {
      // `new Foo(...)` is Ruby's `Foo.new(...)`. The Ruby extractor records the
      // call as `new`, which conventions.ts maps to the TS `constructor`; record
      // `constructor` here so an instantiation counts toward the call set. Args
      // are walked FIRST (see the call branch below), so calls nested in
      // constructor arguments (`new Foo(typeCast(x))`) are credited regardless
      // of body shape. A function-expression argument is a Ruby block
      // (`BodyProxy.new(body) { … }`) and is deferred past the call, exactly as
      // the call branch below defers it.
      visit(n.expression);
      const blocks = (n.arguments ?? []).filter(isFunctionArgument);
      for (const arg of n.arguments ?? []) if (!isFunctionArgument(arg)) visit(arg);
      if (!(skipHoistedClosures && isThrownConstruction(n))) {
        names.add("constructor");
        tally(occurrences, "constructor");
      }
      const settler = promiseSettlerName(n);
      if (settler !== undefined) promiseSettlers.push(settler);
      for (const block of blocks) visit(block);
      if (settler !== undefined) promiseSettlers.pop();
      return;
    } else if (ts.isDeleteExpression(n)) {
      visit(n.expression);
      names.add("delete");
      tally(occurrences, "delete");
      return;
    } else if (ts.isCallExpression(n)) {
      // Receiver, then the ARGUMENTS, then the call itself — Ruby's EVALUATION
      // order, matching extract-ruby-api.rb#walk_call_in_order; the two orders
      // must agree. Recording evaluation rather than lexical order makes the
      // sequence invariant to hoisting: `addToTarget(buildRecord(x))` and the
      // `const r = await buildRecord(x); addToTarget(r)` an `await` forces
      // record the same two names in the same order.
      const callee = n.expression;
      const called: string[] = [];
      // The names the `!x()` negation prefix applies to — the call's own, not
      // the extra identifier a `X.call(...)` dispatch credits below.
      const negated: string[] = [];
      if (ts.isIdentifier(callee)) {
        called.push(callee.text);
        // Renamed-import call (`import { a as b }; b()`): also credit the
        // original imported name so it matches the ported call set.
        called.push(resolve(callee.text));
        negated.push(callee.text, resolve(callee.text));
        const kernel = KERNEL_CALLEES.get(resolve(callee.text));
        if (kernel !== undefined) called.push(kernel);
        // `rbClassNewInstance(klass, ...)` is Ruby's `klass.new(...)`, as `new klass(...)` is;
        // `rbClassNewInstance(this, ...)` is the point `foldStaticNewIntoConstructor` splices at.
        if (
          resolve(callee.text) === "rbClassNewInstance" &&
          n.arguments[0]?.kind !== ts.SyntaxKind.ThisKeyword
        ) {
          called.push("constructor");
        }
        if (!skipHoistedClosures && isSuspensionTimer(callee.text, n, promiseSettlers)) {
          names.add(`${NATIVE_FORM_PREFIX}timer`);
        }
      } else if (ts.isPropertyAccessExpression(callee)) {
        visit(enumerableWrapped(callee.expression) ?? callee.expression);
        const prop = memberNameText(callee.name);
        if (!(skipHoistedClosures && isOperatorIndexRead(n))) called.push(prop);
        negated.push(prop);
        if (!skipHoistedClosures && prop === "unshift") {
          names.add(`${NATIVE_FORM_PREFIX}unshift`);
        }
        if (!skipHoistedClosures && prop === "splice" && isInsertingSplice(n)) {
          names.add(`${NATIVE_FORM_PREFIX}splice`);
        }
        // An invocation off another object gets the same foreign tally as a read
        // off one (see FOREIGN_READ_PREFIX). The `X.call(...)` identifier
        // credited below is deliberately NOT tallied: that dispatch really does
        // run a same-file body — the `this`-typed mixin convention (docs/porting/modules.md).
        if (isForeignReadReceiver(callee.expression)) tally(foreignReadOccurrences, prop);
        // `X.call(...)` / `X.apply(...)` also dispatch the function bound to
        // `X` (the project's `this`-typed mixin convention, plus Ruby's
        // `meth.call`/`send` indirection). Additionally credit the dispatched
        // identifier — resolved through import aliases — so an indirect
        // invocation of a ported method counts toward its call set. Additive:
        // the literal `call`/`apply` name is retained, so no prior match is lost.
        if ((prop === "call" || prop === "apply") && ts.isIdentifier(callee.expression)) {
          called.push(resolve(callee.expression.text));
        }
        if (prop === "new") called.push("constructor");
      } else if (callee.kind === ts.SyntaxKind.ImportKeyword) {
        const specifier = n.arguments[0];
        if (!skipHoistedClosures && specifier && !ts.isStringLiteralLike(specifier)) {
          names.add(`${NATIVE_FORM_PREFIX}import`);
        }
      } else if (callee.kind === ts.SyntaxKind.SuperKeyword) {
        // Bare `super(...)` (constructor chain) — `super.foo()` is already
        // captured as `foo` by the property-access branch. Record as "super"
        // so calls-parity can flag a ported override that drops the super call.
        called.push("super");
      } else {
        const tail = skipHoistedClosures ? undefined : receiverTailName(callee);
        if (tail !== undefined) names.add(`${NATIVE_FORM_PREFIX}invoked:${tail}`);
        visit(callee);
      }
      // A function-expression argument is the port's spelling of a Ruby BLOCK,
      // which extract-ruby-api.rb walks AFTER the call it hangs off (the block
      // of `xs.each do … end` is normally a `for` body here, following the
      // iterated expression). So it is deferred, and only the value arguments
      // are evaluated before the call.
      const blocks = n.arguments.filter(isFunctionArgument);
      for (const arg of n.arguments) if (!isFunctionArgument(arg)) visit(arg);
      for (const name of called) {
        names.add(name);
        tally(occurrences, name);
        if (!skipHoistedClosures) names.add(`${NATIVE_FORM_PREFIX}invoked:${name}`);
      }
      const evalCallback =
        skipHoistedClosures &&
        ts.isPropertyAccessExpression(callee) &&
        (callee.name.text === "moduleEval" || callee.name.text === "classEval");
      const before = evalCallback ? new Set(names) : undefined;
      for (const block of blocks) visit(block);
      if (before !== undefined) {
        for (const name of [...names].filter((c) => !before.has(c))) {
          names.delete(name);
          names.add(`${EVAL_CALLBACK_PREFIX}${name}`);
        }
      }
      addNegated(n, ...negated);
      addCallbackNegated(blocks, ...negated);
      return;
    } else if (skipHoistedClosures && isLocalBoundFunction(n)) {
      return;
    } else if (ts.isPropertyAccessExpression(n)) {
      // A property READ (`this.joinsValues`, `obj.nested`) is the faithful TS
      // mirror of a Ruby method send: Ruby has no public field access on ANY
      // receiver — `x.foo` is always a call to `foo` on `x`, whether `x` is
      // `self` or another object — so a plain read IS a call there. The rule is
      // therefore receiver-agnostic (not `this`-only): credit the property name
      // so any read counts toward the ported call set, matching Ruby's
      // reader-call semantics. Two accesses are NOT reads and are skipped:
      //   - the callee of a CallExpression (`this.foo(...)`): the isCall branch
      //     above already recorded `foo`, so crediting here double-records it;
      //   - the target of an assignment (`this.foo = x`, or a destructuring LHS
      //     `[this.foo] = arr` / `({ a: this.foo } = obj)`): that mirrors Ruby's
      //     writer send `foo=`, not the reader `foo` — crediting the reader name
      //     would be unfaithful (and makes the call set body-shape dependent).
      //   - a read of `constructor` (`this.constructor.primaryKey`): that is the
      //     port of Ruby's `self.class`, a SKIP name, but `constructor` is also
      //     what a `new Foo(...)` site records, so crediting the read lets a
      //     class reference stand in for an instantiation Rails makes.
      const parent = n.parent;
      const isCallCallee =
        parent !== undefined && ts.isCallExpression(parent) && parent.expression === n;
      visit(n.expression);
      if (n.name.text === "constructor") return;
      //   - in the ORDER stream only, a `respond_to?` guard read — see
      //     isGuardConditionRead.
      if (invoked?.has(propertyAccessKey(n)) === true && isGuardConditionRead(n)) {
        return;
      }
      if (skipHoistedClosures && isOptionsHashRead(n)) return;
      if (!isCallCallee && !isAssignmentWriteTarget(n)) {
        names.add(n.name.text);
        tally(occurrences, n.name.text);
        if (isForeignReadReceiver(n.expression)) tally(foreignReadOccurrences, n.name.text);
        addNegated(n, n.name.text);
        if (!skipHoistedClosures && n.name.text === "length") {
          names.add(`${NATIVE_FORM_PREFIX}length`);
          const tail = receiverTailName(n.expression);
          if (tail !== undefined) names.add(`${NATIVE_FORM_PREFIX}length:${tail}`);
          if (checkerProvenKind(n.expression) === "sized") {
            names.add(`${NATIVE_FORM_PREFIX}${TYPED_NATIVE_FORM.length}`);
          }
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  // The body ITSELF, not just its children: an expression-bodied arrow
  // (`= (x) => where(x)`) IS the call site, and Ruby's walk_for_calls covers it.
  visit(node);
  if (hoisted) for (const name of hoisted) names.delete(name);
  // Call SET only: the ORDER stream (extractCallSeq) is compared position by
  // position against Ruby's, and a marker has no position.
  if (!skipHoistedClosures) {
    for (const [name, count] of foreignReadOccurrences) {
      if (names.has(name) && occurrences.get(name) === count) {
        names.add(`${FOREIGN_READ_PREFIX}${name}`);
      }
    }
  }
  if (names.size === 0 && hashForms.size === 0) return undefined;
  return [...names, ...hashForms];
}

/** `xs.splice(i, 0, ...items)`: a splice that removes nothing, Ruby's `Array#insert`. */
function isInsertingSplice(n: ts.CallExpression): boolean {
  const deleteCount = n.arguments[1];
  return (
    n.arguments.length >= 3 &&
    deleteCount !== undefined &&
    ts.isNumericLiteral(deleteCount) &&
    deleteCount.text === "0"
  );
}

/**
 * A `this._scope.get("key")`: `Mapper::Scope#[]` (`mapper.rb:2359-2361`), ported
 * as `Scope#get`, read off Mapper's `@scope`. extract-ruby-api.rb#walk_call_in_order
 * records no `[]` send, so the ORDER stream leaves it out, and it cannot take
 * the position of the routing `get` the same body makes (`Mapper#resource`'s
 * `@scope[:shallow]` beside `get :new`, `mapper.rb:1357-1363`).
 */
function isOperatorIndexRead(n: ts.CallExpression): boolean {
  const callee = n.expression;
  return (
    ts.isPropertyAccessExpression(callee) &&
    memberNameText(callee.name) === "get" &&
    ts.isPropertyAccessExpression(callee.expression) &&
    callee.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
    callee.expression.name.text === "_scope" &&
    n.arguments.length === 1 &&
    ts.isStringLiteralLike(n.arguments[0])
  );
}

function nativeHashForms(
  n: ts.Node,
): [form: string, receiver: ts.Expression | undefined, key?: string][] {
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.InKeyword) {
    let test: ts.Node = n;
    while (ts.isParenthesizedExpression(test.parent) || ts.isPrefixUnaryExpression(test.parent)) {
      test = test.parent;
    }
    const guard = test.parent;
    if (ts.isIfStatement(guard) && guard.expression === test && isArgumentBindingGuard(guard)) {
      return [];
    }
    return [["in", n.right, describeArg(n.left, [])]];
  }
  if (ts.isDeleteExpression(n)) {
    const target = n.expression;
    if (ts.isPropertyAccessExpression(target)) {
      return [["delete", target.expression, `str:${escapeDescriptorText(target.name.text)}`]];
    }
    if (ts.isElementAccessExpression(target)) {
      return [["delete", target.expression, describeArg(target.argumentExpression, [])]];
    }
    return [];
  }
  if (ts.isObjectLiteralExpression(n)) {
    const first = n.properties[0];
    if (n.properties.length < 2 || !ts.isSpreadAssignment(first)) return [];
    return [["spread", first.expression]];
  }
  if (ts.isConditionalExpression(n)) {
    const test = unwrapped(n.condition);
    if (!ts.isCallExpression(test) || test.expression.getText() !== "Object.hasOwn") return [];
    const [receiver, key] = test.arguments;
    const read = unwrapped(n.whenTrue);
    if (receiver === undefined || key === undefined || !ts.isStringLiteralLike(key)) return [];
    if (!ts.isPropertyAccessExpression(read) && !ts.isElementAccessExpression(read)) return [];
    const readKey = ts.isPropertyAccessExpression(read)
      ? read.name.text
      : ts.isStringLiteralLike(read.argumentExpression)
        ? read.argumentExpression.text
        : undefined;
    if (readKey !== key.text || read.expression.getText() !== receiver.getText()) return [];
    return [["fetch", receiver, describeArg(key, [])]];
  }
  if (ts.isForOfStatement(n)) {
    const iterated = n.expression;
    if (ts.isCallExpression(iterated) && iterated.expression.getText() === "Object.entries") {
      return [["entries", iterated.arguments[0]]];
    }
    return [];
  }
  if (!ts.isCallExpression(n)) return [];
  const callee = n.expression.getText();
  if (callee === "Object.hasOwn" || callee === "Object.prototype.hasOwnProperty.call") {
    const key = n.arguments[1];
    return [["in", n.arguments[0], key === undefined ? undefined : describeArg(key, [])]];
  }
  if (callee === "Object.assign") return [["assign", n.arguments[0]]];
  return [];
}

function unwrapped(e: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e)) {
    e = e.expression;
  }
  return e;
}

function callbackParams(e: ts.Expression | undefined): string[] | undefined {
  if (e === undefined || !(ts.isArrowFunction(e) || ts.isFunctionExpression(e))) return undefined;
  const names: string[] = [];
  for (const p of e.parameters) {
    if (!ts.isIdentifier(p.name)) return undefined;
    names.push(p.name.text);
  }
  return names;
}

function callbackResult(e: ts.Expression): ts.Expression | undefined {
  if (!(ts.isArrowFunction(e) || ts.isFunctionExpression(e))) return undefined;
  if (!ts.isBlock(e.body)) return unwrapped(e.body);
  const [stmt] = e.body.statements;
  return e.body.statements.length === 1 && stmt !== undefined && ts.isReturnStatement(stmt)
    ? stmt.expression && unwrapped(stmt.expression)
    : undefined;
}

function isIdent(e: ts.Node | undefined, name: string): boolean {
  return e !== undefined && ts.isIdentifier(e) && e.text === name;
}

function isNotNullTest(e: ts.Expression | undefined, param: string): boolean {
  if (e === undefined || !ts.isBinaryExpression(e)) return false;
  if (e.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsToken) return false;
  const isNull = (x: ts.Expression): boolean => x.kind === ts.SyntaxKind.NullKeyword;
  return (isIdent(e.left, param) && isNull(e.right)) || (isNull(e.left) && isIdent(e.right, param));
}

function setOperand(e: ts.Expression | undefined): ts.Expression | undefined {
  if (e === undefined) return undefined;
  const n = unwrapped(e);
  return ts.isNewExpression(n) && n.expression.getText() === "Set" && n.arguments?.length === 1
    ? unwrapped(n.arguments[0])
    : undefined;
}

function setRoundTripForms(operand: ts.Expression | undefined): string[] {
  if (operand === undefined) return [];
  const union =
    ts.isArrayLiteralExpression(operand) &&
    operand.elements.length >= 2 &&
    operand.elements.every(ts.isSpreadElement);
  return union ? ["union"] : ["uniq"];
}

/**
 * What the TS checker proves an expression's type is: `sized` for a string,
 * array or tuple, which `.length` counts, and `object` for a plain object
 * type (an object literal, a type literal, a mapped `Record`, an interface),
 * which a rest-destructure copies. A class instance, an interface with a value
 * declaration (`Map`, `Set`, `Date`), a callable or anything
 * `any` / `unknown` proves neither, since a trails `Relation` answers `size` /
 * `except` itself. Every member of a union has to agree.
 */
/** A callback whose result the checker types `boolean`, so JS and Ruby truthiness agree. */
function isBooleanCallback(fn: ts.Expression | undefined): boolean {
  const result = fn && callbackResult(fn);
  const checker = currentChecker;
  if (result === undefined || checker === undefined) return false;
  const type = checker.getTypeAtLocation(result);
  const parts = type.isUnion() ? type.types : [type];
  return parts.every((t) => (t.flags & ts.TypeFlags.BooleanLike) !== 0);
}

/** `Object.assign(h, other)` with exactly one source the checker proves a plain object. */
function assignSourceProven(target: ts.Expression): boolean {
  const call = target.parent;
  if (!ts.isCallExpression(call) || call.arguments.length !== 2) return false;
  return checkerProvenKind(call.arguments[1]) === "object";
}

/**
 * Whether the checker proves a read cannot answer `undefined`, so an
 * `Object.hasOwn(h, "k") ? h.k : d` agrees with ruby-compat's `fetch`, whose
 * `hasKey` reads an own `undefined` as a missing key. An `as T` on the read is
 * the author's claim and is taken at its asserted type.
 */
function readCannotBeUndefined(expr: ts.Expression): boolean {
  const checker = currentChecker;
  if (checker === undefined) return false;
  let read = expr;
  while (
    ts.isParenthesizedExpression(read) ||
    ts.isAsExpression(read) ||
    ts.isTypeAssertionExpression(read) ||
    ts.isSatisfiesExpression(read)
  ) {
    read = read.expression;
  }
  const type = checker.getTypeAtLocation(read);
  const parts = type.isUnion() ? type.types : [type];
  const loose =
    ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Any | ts.TypeFlags.Unknown;
  return parts.every((t) => !(t.flags & loose));
}

/**
 * Whether the TS checker proves `expr` a JS string, for the
 * {@link TYPED_STRING_FORM} marks.
 */
function isCheckerProvenString(expr: ts.Expression): boolean {
  const checker = currentChecker;
  if (checker === undefined) return false;
  const type = checker.getTypeAtLocation(expr);
  const parts = type.isUnion() ? type.types : [type];
  return parts.every((t) => (t.flags & ts.TypeFlags.StringLike) !== 0);
}

/**
 * Whether the TS checker proves `expr` a union of string literals none of
 * which ends in `\r\n`. MRI's `rb_str_chop` drops a trailing `\r\n` as one
 * unit (`vendor/ruby/v3.3.11/string.c`, `chopped_length`), so `slice(0, -1)`
 * is the whole of `chop` only on such a receiver.
 */
function isCheckerProvenCrlfFreeString(expr: ts.Expression): boolean {
  const type = currentChecker?.getTypeAtLocation(expr);
  if (type === undefined) return false;
  const parts = type.isUnion() ? type.types : [type];
  return parts.every((t) => t.isStringLiteral() && !t.value.endsWith("\r\n"));
}

/**
 * Whether the TS checker proves `expr` a one-character string literal, the
 * operand shape for which `replaceAll` is Ruby's `tr`.
 */
function isSingleCharString(expr: ts.Expression): boolean {
  const type = currentChecker?.getTypeAtLocation(expr);
  return type !== undefined && type.isStringLiteral() && [...type.value].length === 1;
}

function checkerProvenKind(expr: ts.Expression): "sized" | "object" | undefined {
  const checker = currentChecker;
  if (checker === undefined) return undefined;
  const type = checker.getTypeAtLocation(expr);
  const parts = type.isUnion() ? type.types : [type];
  const kinds = new Set(
    parts.map((t): "sized" | "object" | undefined => {
      if (t.flags & ts.TypeFlags.StringLike) return "sized";
      if (checker.isArrayType(t) || checker.isTupleType(t)) return "sized";
      if ((t.getSymbol()?.flags ?? 0) & ts.SymbolFlags.Class && checker.isArrayLikeType(t)) {
        return "sized";
      }
      if (!(t.flags & ts.TypeFlags.Object) || t.getCallSignatures().length > 0) return undefined;
      const sym = t.getSymbol();
      if (sym === undefined) return "object";
      if (sym.flags & (ts.SymbolFlags.Class | ts.SymbolFlags.Function | ts.SymbolFlags.Variable)) {
        return undefined;
      }
      return sym.flags &
        (ts.SymbolFlags.TypeLiteral | ts.SymbolFlags.ObjectLiteral | ts.SymbolFlags.Interface)
        ? "object"
        : undefined;
    }),
  );
  return kinds.size === 1 ? [...kinds][0] : undefined;
}

/**
 * `[xs.at(i), xs.at(j)]` over one array or tuple the checker proves: Ruby's
 * `xs.values_at(i, j)` with Integer indexes (`rb_ary_values_at`).
 */
function isTypedValuesAtLiteral(n: ts.ArrayLiteralExpression): boolean {
  if (n.elements.length < 2) return false;
  const subjects = n.elements.map((el) => {
    let read = unwrapped(el);
    if (
      ts.isBinaryExpression(read) &&
      read.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
      read.right.kind === ts.SyntaxKind.NullKeyword
    ) {
      read = unwrapped(read.left);
    }
    return ts.isCallExpression(read) &&
      ts.isPropertyAccessExpression(read.expression) &&
      read.expression.name.text === "at" &&
      read.arguments.length === 1
      ? read.expression.expression
      : undefined;
  });
  const [subject] = subjects;
  return (
    subject !== undefined &&
    subjects.every((s) => s?.getText() === subject.getText()) &&
    checkerProvenKind(subject) === "sized"
  );
}

function nativeValueForms(n: ts.Node): string[] {
  if (ts.isArrayLiteralExpression(n)) {
    const [only] = n.elements;
    if (n.elements.length === 1 && only !== undefined && ts.isSpreadElement(only)) {
      return ["toA", ...setRoundTripForms(setOperand(only.expression))];
    }
    return isTypedValuesAtLiteral(n) ? [TYPED_NATIVE_FORM.valuesAt] : [];
  }
  if (ts.isObjectLiteralExpression(n)) {
    const [only] = n.properties;
    return n.properties.length === 1 && only !== undefined && ts.isSpreadAssignment(only)
      ? ["dup"]
      : [];
  }
  if (ts.isObjectBindingPattern(n)) {
    const last = n.elements.at(-1);
    if (last?.dotDotDotToken === undefined || n.elements.length < 2) return [];
    const literal = n.elements
      .slice(0, -1)
      .every(
        (el) =>
          el.dotDotDotToken === undefined &&
          (el.propertyName === undefined ||
            ts.isIdentifier(el.propertyName) ||
            ts.isStringLiteral(el.propertyName)),
      );
    if (!literal) return [];
    const source = ts.isVariableDeclaration(n.parent) ? n.parent.initializer : undefined;
    return source !== undefined && checkerProvenKind(source) === "object"
      ? ["except", TYPED_NATIVE_FORM.except]
      : ["except"];
  }
  if (ts.isElementAccessExpression(n) && n.argumentExpression.getText() === "0") {
    return checkerProvenKind(n.expression) === "sized" ? [TYPED_NATIVE_FORM.first] : [];
  }
  if (ts.isForOfStatement(n)) {
    const iterated = unwrapped(n.expression);
    return ts.isCallExpression(iterated) && iterated.expression.getText() === "Object.values"
      ? ["eachValue"]
      : [];
  }
  if (ts.isPropertyAccessExpression(n) && n.name.text === "length") {
    const counted = unwrapped(n.expression);
    return ts.isCallExpression(counted) &&
      ts.isPropertyAccessExpression(counted.expression) &&
      counted.expression.name.text === "filter"
      ? checkerProvenKind(counted.expression.expression) === "sized" &&
        isBooleanCallback(counted.arguments[0])
        ? ["count", TYPED_NATIVE_FORM.count]
        : ["count"]
      : [];
  }
  if (ts.isConditionalExpression(n)) {
    const test = unwrapped(n.condition);
    const sliced = unwrapped(n.whenTrue);
    if (!ts.isCallExpression(test) || !ts.isPropertyAccessExpression(test.expression)) return [];
    if (test.expression.name.text !== "endsWith" || test.arguments.length !== 1) return [];
    if (!ts.isCallExpression(sliced) || !ts.isPropertyAccessExpression(sliced.expression)) {
      return [];
    }
    const subject = test.expression.expression.getText();
    const suffix = test.arguments[0];
    const [start, end] = sliced.arguments;
    const suffixLength = ts.isStringLiteral(suffix) ? `${suffix.text.length}` : undefined;
    const chomped =
      sliced.expression.name.text === "slice" &&
      sliced.expression.expression.getText() === subject &&
      unwrapped(n.whenFalse).getText() === subject &&
      start?.getText() === "0" &&
      end !== undefined &&
      (end.getText() === `-${suffix.getText()}.length` ||
        (suffixLength !== undefined && end.getText() === `-${suffixLength}`));
    return chomped ? ["chomp"] : [];
  }
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AsteriskToken) {
    const callee = (e: ts.Expression | undefined): string | undefined => {
      const call = e && unwrapped(e);
      return call !== undefined && ts.isCallExpression(call)
        ? call.expression.getText()
        : undefined;
    };
    const rounded = unwrapped(n.right);
    const halfAway =
      callee(n.left) === "Math.sign" &&
      callee(rounded) === "Math.round" &&
      callee((rounded as ts.CallExpression).arguments[0]) === "Math.abs";
    return halfAway ? ["round"] : [];
  }
  if (!ts.isCallExpression(n)) return [];
  const callee = n.expression.getText();
  const args = n.arguments;
  switch (callee) {
    case "Array.from":
      return args.length === 1 ? ["toA", ...setRoundTripForms(setOperand(args[0]))] : [];
    case "Object.keys":
      return ["keys"];
    case "Object.values":
      return ["values"];
    case "Object.fromEntries": {
      const mapped = args[0] && unwrapped(args[0]);
      const entries =
        mapped !== undefined &&
        ts.isCallExpression(mapped) &&
        ts.isPropertyAccessExpression(mapped.expression) &&
        mapped.expression.name.text === "map"
          ? unwrapped(mapped.expression.expression)
          : undefined;
      if (
        entries === undefined ||
        !ts.isCallExpression(entries) ||
        entries.expression.getText() !== "Object.entries"
      ) {
        return ["toH"];
      }
      const [hash] = entries.arguments;
      return hash !== undefined && checkerProvenKind(hash) === "object"
        ? ["toH", "transformValues", TYPED_NATIVE_FORM.transformValues]
        : ["toH", "transformValues"];
    }
    case "Number.parseInt":
      return args.length === 2 && args[1].getText() === "10" ? ["toI"] : [];
    case "Number.parseFloat":
      return ["toF"];
    case "Number.isNaN":
      return ["isNaN"];
  }
  if (!ts.isPropertyAccessExpression(n.expression)) return [];
  const method = n.expression.name.text;
  const [first, second] = args;
  switch (method) {
    case "slice": {
      const typed = checkerProvenKind(n.expression.expression) === "sized";
      if (args.length === 1) {
        if (/^-[1-9]\d*$/.test(first.getText())) return typed ? [TYPED_NATIVE_FORM.last] : [];
        return typed ? ["drop", TYPED_NATIVE_FORM.drop] : ["drop"];
      }
      if (args.length !== 2 || first.getText() !== "0") return [];
      if (second.getText() === "-1" && isCheckerProvenCrlfFreeString(n.expression.expression)) {
        return [TYPED_STRING_FORM.chop];
      }
      return typed ? ["take", TYPED_NATIVE_FORM.take, TYPED_NATIVE_FORM.first] : ["take"];
    }
    case "at":
      return args.length === 1 &&
        first.getText() === "-1" &&
        checkerProvenKind(n.expression.expression) === "sized"
        ? [TYPED_NATIVE_FORM.last]
        : [];
    case "trim":
    case "trimEnd":
      if (args.length !== 0) return [];
      return isCheckerProvenString(n.expression.expression)
        ? [method, TYPED_STRING_FORM[method]]
        : [method];
    case "trimStart":
    case "toUpperCase":
    case "toLowerCase":
    case "normalize":
      return isCheckerProvenString(n.expression.expression) ? [TYPED_STRING_FORM[method]] : [];
    case "replaceAll":
      if (args.length !== 2 || checkerProvenKind(n.expression.expression) !== "sized") return [];
      return isCheckerProvenString(n.expression.expression) &&
        isSingleCharString(first) &&
        isSingleCharString(second)
        ? ["gsub", TYPED_STRING_FORM.replaceAll]
        : ["gsub"];
    case "replace": {
      if (args.length !== 2 || checkerProvenKind(n.expression.expression) !== "sized") return [];
      if (ts.isStringLiteralLike(first)) return ["sub"];
      if (!ts.isRegularExpressionLiteral(first)) return ["sub", "gsub"];
      return /\/[a-z]*g[a-z]*$/.test(first.text) ? ["gsub"] : ["sub"];
    }
    case "filter": {
      const [param] = callbackParams(first) ?? [];
      if (param === undefined || !isNotNullTest(callbackResult(first), param)) return [];
      return checkerProvenKind(n.expression.expression) === "sized"
        ? ["compact", TYPED_NATIVE_FORM.compact]
        : ["compact"];
    }
    case "map": {
      const params = callbackParams(first);
      const result = first && callbackResult(first);
      if (params === undefined || result === undefined) return [];
      const read =
        ts.isBinaryExpression(result) &&
        result.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
        result.right.kind === ts.SyntaxKind.NullKeyword
          ? unwrapped(result.left)
          : result;
      if (params.length === 1 && ts.isElementAccessExpression(read)) {
        if (!isIdent(read.argumentExpression, params[0])) return [];
        return checkerProvenKind(read.expression) === "object"
          ? ["valuesAt", TYPED_NATIVE_FORM.valuesAt]
          : ["valuesAt"];
      }
      const zipped =
        params.length === 2 &&
        second === undefined &&
        ts.isArrayLiteralExpression(result) &&
        result.elements.length === 2 &&
        isIdent(result.elements[0], params[0]) &&
        ts.isElementAccessExpression(result.elements[1]) &&
        isIdent(result.elements[1].argumentExpression, params[1]);
      return zipped ? ["zip"] : [];
    }
  }
  return [];
}

/**
 * A `{}` literal, an `Object.create(null)` or a `new HashWithIndifferentAccess(…)`
 * — the constructions a Rails `HashWithIndifferentAccess.new` /
 * `with_indifferent_access` ports as (RFC 0190; compare.ts#isCoreNewWithNoNewExpression).
 */
function isPlainObjectConstruction(n: ts.Node): boolean {
  if (ts.isObjectLiteralExpression(n)) return n.properties.length === 0;
  if (ts.isNewExpression(n)) return n.expression.getText() === "HashWithIndifferentAccess";
  return (
    ts.isCallExpression(n) &&
    n.expression.getText() === "Object.create" &&
    n.arguments.length === 1 &&
    n.arguments[0].kind === ts.SyntaxKind.NullKeyword
  );
}

/**
 * The names a leading spread's operand answers a Ruby `merge` receiver by, the
 * TS half of extract-ruby-api.rb#merge_receiver_name: {@link receiverTailName},
 * `super` for a `super.m()` / `superFn()` call (`super.merge(...)`), the
 * left operand of `x || {}` / `x ?? {}` (`(options || {}).merge`), the
 * camelized key of a string-keyed index read (`result["path_params"]`, Ruby
 * `result[:path_params]`), and either branch of a conditional.
 */
function spreadReceiverNames(
  receiver: ts.Expression,
  conventions: Conventions,
): (string | undefined)[] {
  let e = receiver;
  while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e)) {
    e = e.expression;
  }
  if (ts.isConditionalExpression(e)) {
    return [
      ...spreadReceiverNames(e.whenTrue, conventions),
      ...spreadReceiverNames(e.whenFalse, conventions),
    ];
  }
  if (
    ts.isBinaryExpression(e) &&
    (e.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) &&
    ts.isObjectLiteralExpression(e.right) &&
    e.right.properties.length === 0
  ) {
    return spreadReceiverNames(e.left, conventions);
  }
  if (ts.isCallExpression(e)) {
    const callee = e.expression;
    if (
      (ts.isPropertyAccessExpression(callee) &&
        callee.expression.kind === ts.SyntaxKind.SuperKeyword) ||
      (ts.isIdentifier(callee) && callee.text === "superFn")
    ) {
      return ["super"];
    }
  }
  if (ts.isElementAccessExpression(e) && ts.isStringLiteral(e.argumentExpression)) {
    return [snakeToCamel(e.argumentExpression.text, conventions)];
  }
  return [receiverTailName(e)];
}

/**
 * The name a `.length` read's receiver ends in — `cursor`, `result.columns` →
 * `columns`, `(await c.selectRows(…))` → `selectRows`, `wrap(ids)` → `wrap` —
 * the TS half of extract-ruby-api.rb#receiver_tail_name.
 */
function receiverTailName(receiver: ts.Expression): string | undefined {
  let e = receiver;
  while (
    ts.isParenthesizedExpression(e) ||
    ts.isAwaitExpression(e) ||
    ts.isNonNullExpression(e) ||
    ts.isAsExpression(e)
  ) {
    e = e.expression;
  }
  if (ts.isElementAccessExpression(e) && ts.isStringLiteralLike(e.argumentExpression)) {
    return e.argumentExpression.text;
  }
  if (
    ts.isCallExpression(e) &&
    ts.isPropertyAccessExpression(e.expression) &&
    e.expression.name.text === "get" &&
    e.arguments.length === 1 &&
    ts.isStringLiteralLike(e.arguments[0])
  ) {
    return e.arguments[0].text;
  }
  const positional = positionalReadName(e);
  if (positional !== undefined) return positional;
  if (ts.isCallExpression(e)) e = e.expression;
  if (
    ts.isBinaryExpression(e) &&
    e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionEqualsToken &&
    ts.isElementAccessExpression(e.left)
  ) {
    return receiverTailName(e.left.expression);
  }
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) return e.name.text;
  return undefined;
}

/**
 * Whether a property read's receiver names some OTHER object — so the member it
 * reads is not this file's member of that name. `this` and `super` are the
 * body's own receiver, and a capitalized identifier is a class/namespace
 * reference (`Base.connection`), whose static of the same name is a same-file
 * member when the class is declared here. Everything else — a parameter, a
 * local, a chain (`details.locale`, `record.klass.table`) — is foreign.
 */
function isForeignReadReceiver(receiver: ts.Node): boolean {
  if (receiver.kind === ts.SyntaxKind.ThisKeyword || receiver.kind === ts.SyntaxKind.SuperKeyword) {
    return false;
  }
  if (ts.isIdentifier(receiver)) return !/^[A-Z]/.test(receiver.text);
  return true;
}

function isOptionsHashRead(access: ts.PropertyAccessExpression): boolean {
  const receiver = access.expression;
  if (!ts.isIdentifier(receiver)) return false;
  const decl = currentChecker?.getSymbolAtLocation(receiver)?.valueDeclaration;
  if (decl === undefined || !ts.isParameter(decl)) return false;
  if (decl.initializer === undefined || !ts.isObjectLiteralExpression(decl.initializer)) {
    return false;
  }
  return checkerProvenKind(receiver) === "object";
}

/**
 * Whether a property read sits in the CONDITION of a guard — `if (x.foo)`,
 * `x.foo ? … : …`, `x.foo && …`, `x.foo ?? …`, and the negated/parenthesized
 * spellings of each.
 *
 * Rails guards an optional collaborator with `respond_to?`
 * (`logger.respond_to?(:push_tags)`, railties/lib/rails/rack/logger.rb:23) and
 * TS has no such operator, so reading the method itself is the only spelling of
 * the question. Ruby records `respond_to?` at that position, not `push_tags`;
 * letting the read claim it puts the name ahead of the arguments Rails
 * evaluates first (`compute_tags`) and reports an inversion in a body whose
 * order matches Rails. So the ORDER stream withholds the position — the call
 * itself still takes its own, and the call SET is untouched. Same rule as
 * compare.ts#ambiguousTsNames: a position is attributable to exactly one call.
 */
function isGuardConditionRead(access: ts.PropertyAccessExpression): boolean {
  let node: ts.Node = access;
  let parent = node.parent as ts.Node | undefined;
  while (
    parent !== undefined &&
    (ts.isParenthesizedExpression(parent) ||
      ts.isNonNullExpression(parent) ||
      (ts.isPrefixUnaryExpression(parent) && parent.operator === ts.SyntaxKind.ExclamationToken))
  ) {
    node = parent;
    parent = node.parent;
  }
  if (parent === undefined) return false;
  if (ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent)) {
    return parent.expression === node;
  }
  if (ts.isConditionalExpression(parent)) return parent.condition === node;
  if (ts.isBinaryExpression(parent)) {
    return (
      parent.left === node &&
      (parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
        parent.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
        parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
    );
  }
  return false;
}

/**
 * `receiver.name` for every property-access call the body makes — the key
 * `isGuardConditionRead`'s call site matches a guard read against. The RECEIVER
 * is part of the key on purpose: `if (this.index) table.index(…)`
 * (schema_definitions.rb:238-240) guards one object's reader around a call on
 * ANOTHER object, and Ruby records that reader — `index` — at the guard's
 * position, so the read must keep it. Only `x.foo ? x.foo(…)`, the same
 * receiver and the same name, is the `respond_to?` spelling.
 */
function invokedCallKeys(node: ts.Node): Set<string> {
  const found = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      found.add(propertyAccessKey(n.expression));
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

function propertyAccessKey(access: ts.PropertyAccessExpression): string {
  return `${access.expression.getText()}.${access.name.text}`;
}

/** `const block = () => { … }` / `= function () { … }` — see collectCalls. */
function isLocalBoundFunction(node: ts.Node): boolean {
  return (
    ts.isVariableDeclaration(node) &&
    ts.isIdentifier(node.name) &&
    node.initializer !== undefined &&
    isFunctionArgument(node.initializer)
  );
}

/** Every call name reachable from a hoisted closure's body. See collectCalls. */
function hoistedClosureCalls(node: ts.Node, conventions: Conventions): Set<string> {
  const found = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (isLocalBoundFunction(n)) {
      for (const name of collectCalls(
        (n as ts.VariableDeclaration).initializer,
        undefined,
        conventions,
      ) ?? []) {
        found.add(name);
      }
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

/**
 * If `body` is a trivial single-statement delegation to a sibling instance
 * method — `return this.helper(...)` or a bare `this.helper(...)` as the only
 * statement — return that helper's name, else undefined. Used to credit the
 * helper's call-set back to the delegating method (one level only), so a method
 * extracted into a one-line private helper reads as equivalent to inlining it.
 * Concrete repro: `buildStatementPool() { return this.makeStatementPool(c); }`.
 */
function delegatedHelper(body: ts.Node | undefined): string | undefined {
  if (!body || !ts.isBlock(body) || body.statements.length !== 1) return undefined;
  const stmt = body.statements[0];
  const expr = ts.isReturnStatement(stmt)
    ? stmt.expression
    : ts.isExpressionStatement(stmt)
      ? stmt.expression
      : undefined;
  if (!expr || !ts.isCallExpression(expr)) return undefined;
  const callee = expr.expression;
  if (
    ts.isPropertyAccessExpression(callee) &&
    callee.expression.kind === ts.SyntaxKind.ThisKeyword &&
    ts.isIdentifier(callee.name)
  ) {
    return callee.name.text;
  }
  return undefined;
}

/**
 * If `body` is a whole-body forward to the SAME-NAMED method of another object
 * reached off `this` — `return this.acc().name(...)`, its `await` form, or the
 * property form `return this.acc.name(...)` — return the name of the class /
 * interface that declares the receiver, else undefined.
 *
 * The target is resolved from the accessor's return type through the checker.
 * Name- or path-based alternatives are unsound here: they would credit
 * `abstract-mysql-adapter.ts` with calls made in
 * `postgresql/schema-statements-class.ts` (sibling implementations of one
 * interface), which is exactly the per-adapter fidelity gap the gate
 * exists to catch. The resolved type must actually declare `name`, so an
 * accessor whose type the checker cannot resolve records no edge.
 */
function delegationTargetName(
  body: ts.Node | undefined,
  name: string,
  hostName: string,
  checker: ts.TypeChecker,
): string | undefined {
  if (!body || !ts.isBlock(body) || body.statements.length !== 1) return undefined;
  const stmt = body.statements[0];
  let expr = ts.isReturnStatement(stmt)
    ? stmt.expression
    : ts.isExpressionStatement(stmt)
      ? stmt.expression
      : undefined;
  if (expr && ts.isAwaitExpression(expr)) expr = expr.expression;
  if (!expr || !ts.isCallExpression(expr)) return undefined;

  // Callee must be `<receiver>.<name>` with `<name>` identical to the forwarding
  // method — a differently-named callee is ordinary collaboration, not the
  // Rails-module-moved-to-a-class shape this edge models.
  const callee = expr.expression;
  if (!ts.isPropertyAccessExpression(callee) || !ts.isIdentifier(callee.name)) return undefined;
  if (callee.name.text !== name) return undefined;

  // The receiver is `this.acc()` or `this.acc` — never a bare `this` (that is
  // in-class dispatch) and never a free identifier (namespace delegation, see
  // namespaceSelfDelegationName).
  let receiver = callee.expression;
  if (ts.isCallExpression(receiver) && receiver.arguments.length === 0) {
    receiver = receiver.expression;
  }
  if (
    !ts.isPropertyAccessExpression(receiver) ||
    receiver.expression.kind !== ts.SyntaxKind.ThisKeyword
  ) {
    return undefined;
  }

  const type = checker.getTypeAtLocation(callee.expression);
  if (!type.getProperty(name)) return undefined;
  const targetName = type.getSymbol()?.getName();
  if (!targetName || targetName === hostName) return undefined;
  // Anonymous/structural types carry synthetic symbol names; they name no
  // declaring module a consumer could resolve.
  if (targetName.startsWith("__")) return undefined;
  return targetName;
}

/**
 * If `body` is a trivial single-statement delegation to a same-named module
 * function reached through a namespace-import object — `return NS.fn(...)`,
 * `NS.fn(...)`, or the `.call`/`.apply` forms `NS.fn.call(this, ...)` — return
 * that function's name, else undefined. Distinct from {@link delegatedHelper}
 * (which handles `this.helper(...)` same-class delegation): here the callee's
 * receiver is a bare identifier (a namespace alias like `_qm`), not `this`.
 * Used to identify Rails-layout wrapper methods whose real body lives in the
 * canonical module file, so the wrapper's meaningless call-set is suppressed.
 */
function namespaceSelfDelegationName(
  body: ts.Node | undefined,
  checker: ts.TypeChecker,
): string | undefined {
  if (!body || !ts.isBlock(body) || body.statements.length !== 1) return undefined;
  const stmt = body.statements[0];
  const expr = ts.isReturnStatement(stmt)
    ? stmt.expression
    : ts.isExpressionStatement(stmt)
      ? stmt.expression
      : undefined;
  if (!expr || !ts.isCallExpression(expr)) return undefined;
  let callee = expr.expression;
  // Peel a trailing `.call` / `.apply` so `NS.fn.call(this, ...)` resolves to fn.
  if (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.name) &&
    (callee.name.text === "call" || callee.name.text === "apply")
  ) {
    callee = callee.expression;
  }
  // The receiver must be a bare identifier (not `this` — `this.x` delegation is
  // handled by delegatedHelper).
  if (
    !ts.isPropertyAccessExpression(callee) ||
    !ts.isIdentifier(callee.expression) ||
    !ts.isIdentifier(callee.name)
  ) {
    return undefined;
  }
  // …and it must positively resolve to a MODULE/namespace receiver, NOT a class.
  // `QueryAttribute.withCastValue(...)` is an in-class instance→static delegation
  // whose body has real reads (`this.name`, `this.type`) that must be kept; a
  // namespace/module receiver (`_qm`, `_fm`, `ConnectionHandling` — all
  // `import * as` / named module-object imports) is the Rails-layout wrapper we
  // do want to drop. An UNRESOLVABLE receiver (no symbol — only reachable for a
  // genuinely unbound identifier, i.e. non-compiling code) fails toward tracking
  // rather than risk a false-positive suppression that silently drops a real
  // call-set. A class receiver's symbol carries the Class flag (in a fully
  // type-resolved program the alias resolves through to the imported class too);
  // a namespace/module object does not.
  let recvSym = checker.getSymbolAtLocation(callee.expression);
  if (!recvSym) return undefined;
  if (recvSym.flags & ts.SymbolFlags.Alias) recvSym = checker.getAliasedSymbol(recvSym);
  if (recvSym.flags & ts.SymbolFlags.Class) return undefined;
  return callee.name.text;
}

function extractParameters(params: ts.NodeArray<ts.ParameterDeclaration>): ParamInfo[] {
  return params.map((p) => {
    const name = p.name.getText();
    let kind: ParamInfo["kind"] = "required";
    if (p.dotDotDotToken) {
      kind = "rest";
    } else if (p.questionToken || p.initializer) {
      kind = "optional";
    }
    const result: ParamInfo = { name, kind };
    if (p.initializer) {
      result.default = "...";
      result.literal = tsLiteralValue(p.initializer) ?? { kind: "expr" };
    }
    if (p.type) {
      result.type = p.type.getText();
    }
    if (admitsFunction(p)) result.admitsFunction = true;
    return result;
  });
}

/**
 * The receiver of a CLAUDE.md native spelling (`Object.assign`'s first
 * argument, the `.slice()` / `.flat()` / `.filter()` receiver), where the
 * checker does not prove it an Array or a plain object. naming-taxonomy.ts's
 * `isEquivalentSpelling` credits the spelling only on those two: a ruby-compat
 * `Hash`, a `Map` or any other class keeps the helper (§ "Hash calls on a
 * plain object", § "Array, String and Enumerable calls on a native value").
 */
function nativeSpellingOnOtherReceiver(call: ts.CallExpression, name: string): boolean {
  const checker = currentChecker;
  if (checker === undefined || !ts.isPropertyAccessExpression(call.expression)) return false;
  let receiver: ts.Expression | undefined;
  if (name === "assign") {
    if (call.expression.expression.getText() !== "Object") return false;
    receiver = call.arguments[0];
  } else if (name === "slice" || name === "flat" || name === "filter") {
    if (name === "slice" && call.arguments.length !== 0) return false;
    receiver = call.expression.expression;
  }
  if (receiver === undefined) return false;
  return !isArrayOrPlainObjectType(checker, checker.getTypeAtLocation(receiver));
}

/**
 * An allowlist: an Array or tuple, or an object type written in the program
 * as an object literal, a type literal, a mapped type or an interface that
 * extends only such types, none of whose properties is declared as a method. A lib type (`Uint8Array`, `Date`,
 * `Map`), a class instance, anything callable, `any` and `unknown` are not. A
 * type parameter answers for its constraint.
 */
function isArrayOrPlainObjectType(checker: ts.TypeChecker, type: ts.Type): boolean {
  if (type.flags & ts.TypeFlags.TypeParameter) {
    const constraint = checker.getBaseConstraintOfType(type);
    return (
      constraint !== undefined &&
      constraint !== type &&
      isArrayOrPlainObjectType(checker, constraint)
    );
  }
  if (type.isUnion()) {
    return type.types
      .filter((t) => !(t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)))
      .every((t) => isArrayOrPlainObjectType(checker, t));
  }
  if (type.isIntersection()) return type.types.every((t) => isArrayOrPlainObjectType(checker, t));
  if (checker.isArrayType(type) || checker.isTupleType(type)) return true;
  if (!(type.flags & ts.TypeFlags.Object)) return false;
  if (type.getCallSignatures().length > 0 || type.getConstructSignatures().length > 0) return false;
  const declaresMethod = checker
    .getPropertiesOfType(type)
    .some((prop) =>
      (prop.declarations ?? []).some((d) => ts.isMethodSignature(d) || ts.isMethodDeclaration(d)),
    );
  if (declaresMethod) return false;
  const symbol = type.getSymbol();
  if (symbol === undefined) return true;
  if (symbol.flags & (ts.SymbolFlags.ObjectLiteral | ts.SymbolFlags.TypeLiteral)) return true;
  if (!(symbol.flags & ts.SymbolFlags.Interface) || symbol.flags & ts.SymbolFlags.Class)
    return false;
  const declarations = symbol.declarations ?? [];
  if (declarations.some((d) => /[\\/]lib\.[^\\/]*\.d\.ts$/.test(d.getSourceFile().fileName))) {
    return false;
  }
  const bases = checker.getBaseTypes(type as ts.InterfaceType) ?? [];
  return bases.every((base) => isArrayOrPlainObjectType(checker, base));
}

/** Can a function be passed in this parameter's position? An untyped parameter
 *  is judged by nothing, so it does not count. `any`/`unknown` do not either: a
 *  port that took Ruby's block would type it. A rest typed as a tuple whose
 *  element is a function (`...args: unknown[] | [...unknown[], Fn]`) is Ruby's
 *  `*args, &block`, the block riding last in the splat. */
function admitsFunction(p: ts.ParameterDeclaration): boolean {
  if (!p.type) return false;
  if (!currentChecker) return ts.isFunctionTypeNode(p.type);
  const checker = currentChecker;
  let type = checker.getTypeAtLocation(p.type);
  if (p.dotDotDotToken) {
    const tuples = (type.isUnion() ? type.types : [type]).filter((t) => checker.isTupleType(t));
    const elements = tuples.flatMap((t) => checker.getTypeArguments(t as ts.TypeReference));
    if (elements.some((t) => t.getCallSignatures().length > 0)) return true;
    type = checker.getIndexTypeOfType(type, ts.IndexKind.Number) ?? type;
  }
  const members = type.isUnion() ? type.types : [type];
  return members.some(
    (t) =>
      t.getCallSignatures().length > 0 ||
      (t.getSymbol()?.getName() === "Function" && !(t.flags & ts.TypeFlags.Any)),
  );
}

function signatureReturnsVoid(
  decl: ts.MethodDeclaration | ts.FunctionDeclaration,
  checker: ts.TypeChecker,
): boolean {
  const signature = checker.getSignatureFromDeclaration(decl);
  if (signature === undefined) return false;
  const type = checker.getReturnTypeOfSignature(signature);
  const awaited = checker.getAwaitedType(type) ?? type;
  return (awaited.flags & ts.TypeFlags.Void) !== 0;
}

/** `MethodInfo.admitsBoolean`; `undefined` for a callable member. */
function memberAdmitsBoolean(
  member: ts.GetAccessorDeclaration | ts.PropertyDeclaration,
  checker: ts.TypeChecker,
): boolean | undefined {
  const signature = ts.isGetAccessorDeclaration(member)
    ? checker.getSignatureFromDeclaration(member)
    : undefined;
  const type = signature
    ? checker.getReturnTypeOfSignature(signature)
    : checker.getTypeAtLocation(member.type ?? member);
  return type.getCallSignatures().length > 0 ? undefined : typeAdmitsBoolean(type);
}

function typeAdmitsBoolean(type: ts.Type): boolean {
  const open =
    ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.BooleanLike | ts.TypeFlags.TypeParameter;
  if (type.flags & open) return true;
  return type.isUnionOrIntersection() && type.types.some(typeAdmitsBoolean);
}

function optionsParam(
  parameters: ts.NodeArray<ts.ParameterDeclaration>,
): ts.ParameterDeclaration | undefined {
  return (
    parameters.find((p) => ts.isIdentifier(p.name) && /^(options|opts)$/.test(p.name.text)) ??
    parameters[parameters.length - 1]
  );
}

/**
 * Advisory option-key extraction (see options-keys.ts). Resolves the options
 * parameter's object type — one named `options` / `opts`, the names
 * extract-ruby-api.rb `option_var_names` picks, else the trailing one — to its
 * property names. Returns: undefined (no options-shaped param), null (uncheckable — `any`/`unknown` or a
 * string-index bag that names no key, like `Record<string, unknown>`, distinct
 * from `[]`), or the sorted/deduped property names, an index signature beside
 * them or not. Only interface/type-literal/intersection
 * trailing params are inspected. A trailing kwargs bag that carries the options
 * hash as its `options` / `opts` property (Ruby `def m(role, types:, options:)`,
 * delegated_type.rb:237) is read through to that property, since those are the
 * names extract-ruby-api.rb `option_var_names` reads keys off.
 */
export function extractOptionKeys(
  parameters: ts.NodeArray<ts.ParameterDeclaration>,
  checker: ts.TypeChecker,
): string[] | null | undefined {
  const last = optionsParam(parameters);
  if (last === undefined || last.dotDotDotToken || !last.type) return undefined;
  const tn = last.type;
  if (!ts.isTypeLiteralNode(tn) && !ts.isIntersectionTypeNode(tn) && !ts.isTypeReferenceNode(tn)) {
    return undefined;
  }
  let type = checker.getTypeFromTypeNode(tn);
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return null;
  // An index signature accepts ANY key, so a type that names none is not an
  // enumerable contract. One that names some beside it is, for the keys it names.
  // Inline-literal index signatures don't survive `getTypeFromTypeNode`, so
  // check syntax too.
  let isOpen =
    hasSyntacticIndexSignature(tn) ||
    checker
      .getIndexInfosOfType(type)
      .some((i) => (i.keyType.flags & (ts.TypeFlags.String | ts.TypeFlags.Number)) !== 0);
  const nested = type.getProperty("options") ?? type.getProperty("opts");
  if (nested) {
    const nestedType = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(nested, last));
    if (nestedType.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return null;
    isOpen = checker.getIndexInfosOfType(nestedType).length > 0;
    type = nestedType;
  }
  // A number index alone is a list (`Array`, `Uint8Array`), whose properties
  // are methods and not option keys.
  const indexes = checker.getIndexInfosOfType(type).map((i) => i.keyType.flags);
  const isList =
    indexes.some((flags) => (flags & ts.TypeFlags.Number) !== 0) &&
    !indexes.some((flags) => (flags & ts.TypeFlags.String) !== 0);
  if (isList) return null;
  const names = checker
    .getPropertiesOfType(type)
    .map((s) => s.getName())
    .filter((n) => !n.startsWith("__"));
  if (names.length === 0 && isOpen) return null;
  // No named props — e.g. `opts: {}` or a marker interface. Deliberately
  // `undefined` ("nothing to check"), NOT `[]`: an empty object type is
  // structurally "any object", so diffing it would flag every Ruby key as a
  // bogus `missingInTs`. Use `Record<string, unknown>` to mean a real keyed bag
  // (that path returns `null` above).
  if (names.length === 0) return undefined;
  return [...new Set(names)].sort();
}

/**
 * The option keys a body READS off its trailing options param — the TS half of
 * extract-ruby-api.rb `collect_option_keys`, and like it an under-approximation
 * read off the same shapes: `options.k` / `options["k"]` (Ruby `options[:k]`),
 * a destructuring of the hash, `"k" in options`, and a reader call
 * (`fetch(options, "k")`, Ruby `options.fetch(:k)`). A plain assignment target
 * (`options.k = v`) is not a read; a compound one (`options.k ??= v`, Ruby
 * `options[:k] ||= v`) is. An `Object.prototype` member (`options.toString()`)
 * is not a key, as Ruby's bare `options.keys` is not.
 *
 * The declared options TYPE says what a caller may pass, which for a shared
 * type (`ColumnOptions`) is every key any method on the surface accepts, so
 * {@link extractOptionKeys} cannot say which keys this body branches on. A rest
 * binding (`{ types, ...options }`) and a copy (`const opts = { ...options }`,
 * or a `slice` / `except` / `merge` / `rbObjDup` / `rbObjClone` call, the TS
 * spellings of extract-ruby-api.rb `OPTION_COPY_METHODS`), declared or assigned,
 * carry the hash on under a new name, until it is reassigned from anything
 * else. A multiple assignment (`a, b = options.dup, x`) is not followed, on
 * either side. A kwargs bag carrying the hash as its
 * `options` property is read through to it, as {@link extractOptionKeys} does.
 * The reader calls are the TS spellings of extract-ruby-api.rb
 * `OPTION_READER_METHODS`, plus `valuesAt`, which reads every key it names.
 * `undefined` when there is no body or no options param.
 */
export function extractOptionReads(
  parameters: ts.NodeArray<ts.ParameterDeclaration>,
  body: ts.Node | undefined,
): string[] | undefined {
  const last = optionsParam(parameters);
  if (last === undefined || body === undefined || last.dotDotDotToken) return undefined;
  const vars = new Set<string>();
  const bags = new Set<string>();
  const keys = new Set<string>();

  const unwrap = (e: ts.Expression): ts.Expression => {
    while (
      ts.isParenthesizedExpression(e) ||
      ts.isAsExpression(e) ||
      ts.isNonNullExpression(e) ||
      ts.isSatisfiesExpression(e)
    ) {
      e = e.expression;
    }
    if (
      ts.isBinaryExpression(e) &&
      (e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
        e.operatorToken.kind === ts.SyntaxKind.BarBarToken)
    ) {
      return unwrap(e.left);
    }
    return e;
  };
  const isOptionsName = (name: string): boolean => name === "options" || name === "opts";
  const isOptions = (expr: ts.Expression): boolean => {
    const e = unwrap(expr);
    if (ts.isIdentifier(e)) return vars.has(e.text);
    return (
      ts.isPropertyAccessExpression(e) &&
      isOptionsName(e.name.text) &&
      ts.isIdentifier(e.expression) &&
      bags.has(e.expression.text)
    );
  };
  const bind = (pattern: ts.ObjectBindingPattern, bag: boolean): void => {
    for (const el of pattern.elements) {
      const key = el.propertyName ?? el.name;
      const local = ts.isIdentifier(el.name) ? el.name.text : undefined;
      if (el.dotDotDotToken || (bag && ts.isIdentifier(key) && isOptionsName(key.text))) {
        if (local !== undefined) vars.add(local);
      } else if (!bag && (ts.isIdentifier(key) || ts.isStringLiteralLike(key))) {
        keys.add(key.text);
      }
    }
  };
  const isBag = (pattern: ts.ObjectBindingPattern): boolean =>
    pattern.elements.some((el) => {
      const key = el.propertyName ?? el.name;
      return !el.dotDotDotToken && ts.isIdentifier(key) && isOptionsName(key.text);
    });

  if (ts.isIdentifier(last.name)) {
    vars.add(last.name.text);
    bags.add(last.name.text);
  } else if (ts.isObjectBindingPattern(last.name)) {
    bind(last.name, isBag(last.name));
  } else {
    return undefined;
  }

  const isAssignmentTarget = (node: ts.Node): boolean => {
    const parent = node.parent;
    return (
      ts.isBinaryExpression(parent) &&
      parent.left === node &&
      parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
    );
  };
  const readerKeys = (call: ts.CallExpression): string[] => {
    const callee = call.expression;
    const name = ts.isIdentifier(callee)
      ? callee.text
      : ts.isPropertyAccessExpression(callee)
        ? callee.name.text
        : undefined;
    if (name === undefined) return [];
    const viaCall =
      name === "call" &&
      ts.isPropertyAccessExpression(callee) &&
      ts.isPropertyAccessExpression(callee.expression) &&
      callee.expression.name.text === "hasOwnProperty";
    const at = call.arguments.findIndex((a) => isOptions(a));
    if (at === -1) return [];
    const after = call.arguments.slice(at + 1).filter(ts.isStringLiteralLike);
    if (name === "valuesAt") return after.map((a) => a.text);
    if (!viaCall && !OPTION_READER_FUNCTIONS.has(name)) return [];
    const key = call.arguments[at + 1];
    return key !== undefined && ts.isStringLiteralLike(key) ? [key.text] : [];
  };

  const isCopy = (expr: ts.Expression): boolean => {
    const e = unwrap(expr);
    if (isOptions(e)) return true;
    if (ts.isObjectLiteralExpression(e)) {
      return e.properties.some((p) => ts.isSpreadAssignment(p) && isCopy(p.expression));
    }
    if (!ts.isCallExpression(e) || !ts.isIdentifier(e.expression)) return false;
    if (!OPTION_COPY_FUNCTIONS.has(e.expression.text)) return false;
    const [receiver, ...rest] = e.arguments;
    return (
      (receiver !== undefined && isCopy(receiver)) ||
      (e.expression.text === "merge" && rest.some(isCopy))
    );
  };

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = unwrap(node.initializer);
      if (ts.isObjectBindingPattern(node.name)) {
        if (isOptions(init)) bind(node.name, false);
        else if (ts.isIdentifier(init) && bags.has(init.text) && isBag(node.name)) {
          bind(node.name, true);
        }
      } else if (ts.isIdentifier(node.name) && isCopy(init)) {
        vars.add(node.name.text);
      }
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    ) {
      if (isCopy(node.right)) vars.add(node.left.text);
      else vars.delete(node.left.text);
    } else if (ts.isPropertyAccessExpression(node) && isOptions(node.expression)) {
      const call = node.parent;
      if (ts.isCallExpression(call) && call.expression === node) {
        const key = call.arguments[0];
        if (OPTION_READER_METHODS.has(node.name.text)) {
          if (key !== undefined && ts.isStringLiteralLike(key)) keys.add(key.text);
        } else if (!Object.hasOwn(Object.prototype, node.name.text)) {
          keys.add(node.name.text);
        }
      } else if (!isAssignmentTarget(node) && !Object.hasOwn(Object.prototype, node.name.text)) {
        keys.add(node.name.text);
      }
    } else if (ts.isElementAccessExpression(node) && isOptions(node.expression)) {
      const key = node.argumentExpression;
      if (ts.isStringLiteralLike(key) && !isAssignmentTarget(node)) keys.add(key.text);
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isObjectLiteralExpression(node.left) &&
      isOptions(node.right)
    ) {
      for (const prop of node.left.properties) {
        if (ts.isSpreadAssignment(prop)) {
          if (ts.isIdentifier(prop.expression)) vars.add(prop.expression.text);
        } else if (prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name))) {
          keys.add(prop.name.text);
        }
      }
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.InKeyword &&
      ts.isStringLiteralLike(node.left) &&
      isOptions(node.right)
    ) {
      keys.add(node.left.text);
    } else if (ts.isCallExpression(node)) {
      for (const key of readerKeys(node)) keys.add(key);
    }
    ts.forEachChild(node, visit);
  };
  visit(body);
  return [...keys].sort();
}

/** Does a type node carry a string/number index signature in its syntax? Covers
 *  inline `{ [k: string]: … }` literals (whose index info is lost by
 *  `getTypeFromTypeNode`) and intersection arms that contain one. */
function hasSyntacticIndexSignature(tn: ts.TypeNode): boolean {
  if (ts.isTypeLiteralNode(tn)) {
    return tn.members.some((m) => ts.isIndexSignatureDeclaration(m));
  }
  if (ts.isIntersectionTypeNode(tn)) {
    return tn.types.some(hasSyntacticIndexSignature);
  }
  return false;
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return modifiers?.some((m) => m.kind === kind) ?? false;
}

function memberNameText(name: ts.MemberName): string {
  return ts.isPrivateIdentifier(name) ? name.text.slice(1) : name.text;
}

function getMemberName(member: ts.ClassElement): string | undefined {
  if (member.name) {
    if (ts.isIdentifier(member.name)) {
      return member.name.text;
    }
    if (ts.isPrivateIdentifier(member.name)) {
      return ts.isPropertyDeclaration(member) ? member.name.text : member.name.text.slice(1);
    }
    if (ts.isStringLiteral(member.name)) {
      return member.name.text;
    }
    if (ts.isComputedPropertyName(member.name)) {
      return member.name.getText();
    }
  }
  return undefined;
}

/**
 * Arity of a member the `__mixin` walker reached through the type checker: it
 * holds a symbol's declaration rather than a syntax node, so the kind split
 * the top-level class walker gets for free happens here instead — methods and
 * set accessors carry parameters, getters and property declarations report
 * none. Unlike the JSDoc reason, this is extracted for a FOREIGN declaration
 * too: arity is the member's own signature, which the arity check compares
 * against the Ruby entry whichever file declared it.
 */
function declarationArity(
  decl: ts.Declaration | undefined,
  checker: ts.TypeChecker,
): { params: ParamInfo[]; optionKeys?: string[] | null; optionReads?: string[] } {
  const parameters = decl !== undefined ? parameterListOf(decl) : undefined;
  if (parameters === undefined) return { params: [] };
  const optionKeys = extractOptionKeys(parameters, checker);
  const body = ts.isMethodSignature(decl!) ? undefined : (decl as ts.FunctionLikeDeclaration).body;
  const optionReads = extractOptionReads(parameters, body);
  return {
    params: extractParameters(parameters),
    ...(optionKeys !== undefined ? { optionKeys } : {}),
    ...(optionKeys != null && optionReads !== undefined ? { optionReads } : {}),
  };
}

function parameterListOf(decl: ts.Declaration): ts.NodeArray<ts.ParameterDeclaration> | undefined {
  if (ts.isMethodDeclaration(decl) || ts.isMethodSignature(decl)) return decl.parameters;
  if (ts.isSetAccessorDeclaration(decl) || ts.isConstructorDeclaration(decl))
    return decl.parameters;
  return undefined;
}

/**
 * Returns the effective visibility of a class member, treating
 * `#`-prefixed private fields as `private`.
 */
function memberVisibility(member: ts.ClassElement): "public" | "private" | "protected" {
  if (hasModifier(member, ts.SyntaxKind.PrivateKeyword)) return "private";
  if (hasModifier(member, ts.SyntaxKind.ProtectedKeyword)) return "protected";
  if (member.name && ts.isPrivateIdentifier(member.name)) return "private";
  return "public";
}

function constructorAssignedFields(node: ts.ClassLikeDeclaration): string[] {
  const names = new Set<string>();
  for (const member of node.members) {
    const isStatic = hasModifier(member, ts.SyntaxKind.StaticKeyword);
    if (ts.isPropertyDeclaration(member)) {
      const name = getMemberName(member);
      if (name && member.initializer !== undefined && !isStatic) names.add(name);
    } else if (ts.isConstructorDeclaration(member)) {
      for (const param of member.parameters) {
        if (ts.isIdentifier(param.name) && parameterPropertyVisibility(param) !== undefined) {
          names.add(param.name.text);
        }
      }
      collectAssignedFields(member, undefined, names);
    } else if (ts.isMethodDeclaration(member) && isStatic && getMemberName(member) === "new") {
      collectAssignedFields(member, node, names);
    }
  }
  return [...names].sort();
}

function rebindsThis(node: ts.Node): boolean {
  return ts.isClassLike(node) || (ts.isFunctionLike(node) && !ts.isArrowFunction(node));
}

function constructsInstance(expr: ts.Expression, klass: ts.ClassLikeDeclaration): boolean {
  if (ts.isNewExpression(expr)) {
    const callee = unwrapArg(expr.expression);
    return (
      callee.kind === ts.SyntaxKind.ThisKeyword ||
      (ts.isIdentifier(callee) && callee.text === klass.name?.text)
    );
  }
  if (!ts.isCallExpression(expr)) return false;
  const isSuperNew = (callee: ts.Expression): boolean =>
    ts.isPropertyAccessExpression(callee) &&
    callee.name.text === "new" &&
    callee.expression.kind === ts.SyntaxKind.SuperKeyword;
  const callee = expr.expression;
  if (isSuperNew(callee)) return true;
  const builds =
    (ts.isIdentifier(callee) && callee.text === "rbClassNewInstance") ||
    (ts.isPropertyAccessExpression(callee) &&
      callee.name.text === "call" &&
      isSuperNew(callee.expression));
  const [receiver] = expr.arguments;
  return builds && receiver !== undefined && unwrapArg(receiver).kind === ts.SyntaxKind.ThisKeyword;
}

function collectAssignedFields(
  body: ts.ConstructorDeclaration | ts.MethodDeclaration,
  staticNewOf: ts.ClassLikeDeclaration | undefined,
  names: Set<string>,
): void {
  const holders = new Set<string>();
  const isInstance = (node: ts.Expression): boolean => {
    const expr = unwrapArg(node);
    if (ts.isIdentifier(expr)) return holders.has(expr.text);
    return staticNewOf === undefined
      ? expr.kind === ts.SyntaxKind.ThisKeyword
      : constructsInstance(expr, staticNewOf);
  };
  const target = (left: ts.Expression): void => {
    const expr = unwrapArg(left);
    if (ts.isPropertyAccessExpression(expr)) {
      if (isInstance(expr.expression)) names.add(expr.name.text);
    } else if (ts.isElementAccessExpression(expr)) {
      const name = ivarSymbolName(expr.argumentExpression);
      if (name !== undefined && isInstance(expr.expression)) names.add(name);
    } else if (ts.isArrayLiteralExpression(expr)) {
      expr.elements.forEach(target);
    } else if (ts.isObjectLiteralExpression(expr)) {
      for (const prop of expr.properties) {
        if (ts.isPropertyAssignment(prop)) target(prop.initializer);
      }
    }
  };
  const visit = (node: ts.Node): void => {
    if (rebindsThis(node)) return;
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      if (isInstance(node.initializer)) holders.add(node.name.text);
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    ) {
      const left = unwrapArg(node.left);
      if (ts.isIdentifier(left) && isInstance(node.right)) holders.add(left.text);
      target(left);
    } else if (ts.isCallExpression(node) && IVAR_SETTERS.has(node.expression.getText())) {
      const [recv, name] = node.arguments;
      if (name !== undefined && ts.isStringLiteralLike(name) && isInstance(recv)) {
        names.add(name.text.replace(/^@/, ""));
      }
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(body, visit);
}

function ivarSymbolName(expr: ts.Expression): string | undefined {
  const name = ts.isPropertyAccessExpression(expr) ? expr.name : expr;
  let symbol = currentChecker?.getSymbolAtLocation(name);
  if (symbol !== undefined && symbol.flags & ts.SymbolFlags.Alias) {
    symbol = currentChecker!.getAliasedSymbol(symbol);
  }
  const decl = symbol?.valueDeclaration;
  if (decl === undefined || !ts.isVariableDeclaration(decl)) return undefined;
  const init = decl.initializer;
  if (init === undefined && decl.type?.getText() === "unique symbol") {
    return /^_?(\w+)Ivar$/.exec(decl.name.getText())?.[1];
  }
  if (init === undefined || !ts.isCallExpression(init) || init.expression.getText() !== "Symbol") {
    return undefined;
  }
  const [description] = init.arguments;
  return description !== undefined && ts.isStringLiteralLike(description)
    ? /^@(\w+)$/.exec(description.text)?.[1]
    : undefined;
}

/**
 * The visibility of a constructor parameter property — a parameter carrying an
 * accessibility modifier or `readonly`, which TypeScript turns into a field of
 * the class. `undefined` for an ordinary parameter, which declares nothing.
 */
function parameterPropertyVisibility(
  param: ts.ParameterDeclaration,
): "public" | "private" | "protected" | undefined {
  if (hasModifier(param, ts.SyntaxKind.PrivateKeyword)) return "private";
  if (hasModifier(param, ts.SyntaxKind.ProtectedKeyword)) return "protected";
  if (
    hasModifier(param, ts.SyntaxKind.PublicKeyword) ||
    hasModifier(param, ts.SyntaxKind.ReadonlyKeyword)
  ) {
    return "public";
  }
  return undefined;
}

function isExported(node: ts.Node): boolean {
  return hasModifier(node, ts.SyntaxKind.ExportKeyword);
}

// Run main() only on the main thread when invoked as a script.
// Worker threads dispatch via the early `!isMainThread` block above
// and never reach this guard. Importing the module from a test file
// also leaves both branches inert.
if (
  isMainThread &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const scope = scopeOf(process.argv.slice(2));
  if (scope === null) {
    await main(TS_EXTRACT_PACKAGES);
  } else {
    const { blazetrailsDepKeys } = await import("./compare.js");
    const read = new Set([...siblingUnits(scope), ...blazetrailsDepKeys(scope)]);
    const deps = [...read].filter((dep) => dep !== scope && TS_EXTRACT_PACKAGES.includes(dep));
    await main([scope, ...deps], undefined, OUTPUT_DIR, deps);
  }
}

/** The dotted paths (`Conversions.Document`) a file passes as the module
 *  argument of `include` / `prepend`. */
function collectMixedInPaths(sourceFile: ts.SourceFile): Set<string> {
  const paths = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ["include", "prepend"].includes(node.expression.text)
    ) {
      for (const arg of node.arguments.slice(1)) {
        if (ts.isPropertyAccessExpression(arg)) paths.add(arg.getText(sourceFile));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return paths;
}
