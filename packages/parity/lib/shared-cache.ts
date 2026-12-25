/**
 * Cross-worktree shared cache for the `parity:*` tools (`parity:api` and
 * `parity:test` both read and write it).
 *
 * Every worktree extracts the SAME vendored Rails sources and TS packages, so
 * the expensive extracts (ruby `rails-api.json`, the TS Compiler-API pass)
 * reproduce identical output across worktrees. The in-tree
 * `output/ts-api-cache/<pkg>.json` cache is mtime-keyed and lives inside one
 * worktree, so a fresh worktree (different checkout mtimes) always misses. This
 * module adds a second, CONTENT-keyed layer anchored at the git COMMON dir —
 * shared by every linked worktree — so worktree B reuses worktree A's work.
 * `CACHE_VERSION` namespaces the directory for whole-tree invalidation.
 *
 * Constraints: async fs only, no `node:` specifiers, no `process` references —
 * pure I/O over paths the caller supplies.
 */
import * as fs from "fs/promises";
import * as path from "path";
import { createHash } from "crypto";

export const CACHE_VERSION = 3;

const CACHE_SUBDIRS = ["class-paths", "constant-seats"];

/**
 * The pre-rename directory name. `api-compare-cache` claimed one of the two
 * tools that write here; `pruneSharedCache` removes the whole tree so the
 * rename doesn't orphan it in every checkout forever.
 */
const LEGACY_CACHE_DIR_NAME = "api-compare-cache";

/**
 * Default staleness horizon for cache entries: an entry whose mtime is older
 * than this is pruned. Content keys are append-only — every source edit mints a
 * new key and orphans the old entry forever — so without eviction the cache
 * grows unbounded. 14 days comfortably outlives a normal rebase/CI cadence.
 */
export const CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Resolve the shared cache directory from a repo root, or null if it isn't a
 * git checkout. `<root>/.git` is a directory in the main checkout and a
 * `gitdir: <path>` pointer file in a linked worktree; the git COMMON dir
 * (`.../<repo>/.git`) is shared by all of them, so we anchor the cache there.
 * `override` (CI passes `PARITY_CACHE_DIR`) replaces that anchor, so the cache
 * can live outside `.git` where `actions/cache` saves and restores it.
 */
export async function sharedCacheDir(rootDir: string, override?: string): Promise<string | null> {
  if (override) return path.join(path.resolve(rootDir, override), `v${CACHE_VERSION}`);
  const dotGit = path.join(rootDir, ".git");
  let stat;
  try {
    stat = await fs.stat(dotGit);
  } catch {
    return null;
  }
  let commonDir: string;
  if (stat.isDirectory()) {
    commonDir = dotGit;
  } else {
    const pointer = await fs.readFile(dotGit, "utf-8");
    const match = pointer.match(/^gitdir:\s*(.+)$/m);
    if (!match) return null;
    // `<repo>/.git/worktrees/<name>` → up two levels is `<repo>/.git`.
    const gitdir = path.resolve(rootDir, match[1].trim());
    commonDir = path.dirname(path.dirname(gitdir));
  }
  return path.join(commonDir, "parity-cache", `v${CACHE_VERSION}`);
}

/** sha1 over NUL-delimited parts (delimiter prevents boundary ambiguity). */
export function hashParts(parts: string[]): string {
  const hash = createHash("sha1");
  for (const part of parts) {
    hash.update(part);
    hash.update("\0");
  }
  return hash.digest("hex");
}

/**
 * Content fingerprint of `files`: sha1 over sorted `relPath\tsha1(content)`
 * lines. Sorting makes it order-independent; the path makes it rename/move
 * sensitive; hashing CONTENT (not mtime/size) makes it stable across checkouts
 * so the cache actually hits cross-worktree.
 */
export async function contentFingerprint(files: string[], baseDir: string): Promise<string> {
  const lines = await Promise.all(
    files.map(async (file) => {
      const buf = await fs.readFile(file);
      const rel = path.relative(baseDir, file).replace(/\\/g, "/");
      return `${rel}\t${createHash("sha1").update(buf).digest("hex")}`;
    }),
  );
  lines.sort();
  return hashParts(lines);
}

/** sha1 of one file's contents, or null if it doesn't exist. */
export async function fileHash(file: string): Promise<string | null> {
  try {
    return createHash("sha1")
      .update(await fs.readFile(file))
      .digest("hex");
  } catch {
    return null;
  }
}

/**
 * The RESOLVED READ-SET of one extraction: repo-relative POSIX path → sha1 of
 * the file's contents at extraction time.
 *
 * The TS extractor compiles a package with the real module resolver, so an
 * `import { htmlEscapeOnce } from "@blazetrails/activesupport"` pulls the
 * DECLARING file out of a sibling package, and the extracted surface for the
 * importer depends on that sibling. A cache key built from the package's OWN
 * files alone therefore survives an edit that changes its extraction — which is
 * exactly how a cached run and an `API_COMPARE_FORCE=1` run came to disagree.
 *
 * Widening the key with each dependency PACKAGE's fingerprint fixes that but is
 * far too coarse: one line appended to an activesupport core-ext invalidates 12
 * of 13 packages, nearly all of which never resolve that file. `ts.Program`
 * already knows the truth — `program.getSourceFiles()` enumerates exactly what
 * the compiler read — so we record those paths' hashes in the cache entry and
 * serve the entry only while every one of them still hashes the same. The
 * read-set is known only AFTER an extraction, hence entries carry their own
 * input list (a first run on a package still extracts).
 *
 * A program loads far more than its checker consults, so `extract-ts-api.ts`
 * records only the consulted files here; `consulted-declarations.ts` keys the
 * rest by what loading them contributes.
 */
export type ReadSet = Record<string, string>;

export interface ResolutionShape {
  /**
   * The declaration-name hash of each package an extraction depends on for
   * resolution: every package whose `dist` its read-set reads, and every
   * package of its production closure (`dependencies`, `peerDependencies`,
   * `optionalDependencies`), where an import that resolved to nothing could
   * resolve after a build. A package outside the workspace graph has no links,
   * so only its read-set counts. Dev dependencies, which `lib` does not
   * import, are left out.
   */
  shapeFor(dirName: string, readSet: Readonly<Record<string, unknown>>): ReadSet;
  /** Whether every package of a recorded {@link shapeFor} still declares the same names. */
  shapeMatches(recorded: ReadSet): boolean;
}

export async function resolutionShape(packagesDir: string): Promise<ResolutionShape> {
  let dirs: string[];
  try {
    dirs = await fs.readdir(packagesDir);
  } catch {
    dirs = [];
  }
  const names = new Map<string, string[]>();
  await Promise.all(
    dirs.map(async (dir) => {
      const dist = path.join(packagesDir, dir, "dist");
      const files = await declarationsUnder(dist);
      names.set(
        dir,
        files.map((file) => `${dir}/${path.relative(dist, file).replace(/\\/g, "/")}`),
      );
    }),
  );
  const production = await readWorkspaceGraph(packagesDir, dirs, false);
  const namesKey = (dir: string) => hashParts(names.get(dir) ?? []);
  return {
    shapeFor(dirName, readSet) {
      const dirs = new Set(production.has(dirName) ? transitiveDeps(production, dirName) : []);
      for (const rel of Object.keys(readSet)) {
        const match = /^packages\/([^/]+)\/dist\//.exec(rel);
        if (match) dirs.add(match[1]);
      }
      return Object.fromEntries([...dirs].sort().map((dir) => [dir, namesKey(dir)]));
    },
    shapeMatches: (recorded) =>
      Object.entries(recorded).every(([dir, key]) => namesKey(dir) === key),
  };
}

/**
 * Each workspace package dir's transitive dependency dirs, itself first: what
 * a `node` started in `packages/<dir>` can import through its links. An
 * unknown dir closes over itself alone.
 */
export async function workspaceClosures(packagesDir: string): Promise<(dir: string) => string[]> {
  let dirs: string[];
  try {
    dirs = await fs.readdir(packagesDir);
  } catch {
    dirs = [];
  }
  const graph = await readWorkspaceGraph(packagesDir, dirs);
  return (dir) => transitiveDeps(graph, dir);
}

async function readWorkspaceGraph(
  packagesDir: string,
  dirs: string[],
  development = true,
): Promise<Map<string, string[]>> {
  const manifests = await Promise.all(
    dirs.map(async (dir) => readManifest(packagesDir, dir, development)),
  );
  const dirOfName = new Map<string, string>();
  for (const manifest of manifests) {
    if (manifest) dirOfName.set(manifest.name, manifest.dir);
  }
  const graph = new Map<string, string[]>();
  for (const manifest of manifests) {
    if (!manifest) continue;
    const deps = manifest.deps
      .map((dep) => dirOfName.get(dep))
      .filter((dir): dir is string => dir !== undefined && dir !== manifest.dir);
    graph.set(manifest.dir, [...new Set(deps)]);
  }
  return graph;
}

interface PackageManifest {
  dir: string;
  name: string;
  deps: string[];
}

async function readManifest(
  packagesDir: string,
  dir: string,
  development: boolean,
): Promise<PackageManifest | null> {
  let json: {
    name?: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
  };
  try {
    json = JSON.parse(await fs.readFile(path.join(packagesDir, dir, "package.json"), "utf-8"));
  } catch {
    return null;
  }
  if (typeof json.name !== "string" || json.name.length === 0) return null;
  const declared = Object.keys({
    ...json.dependencies,
    ...(development ? json.devDependencies : {}),
    ...json.peerDependencies,
    ...json.optionalDependencies,
  });
  const linked = development ? await linkedPackages(packagesDir, dir) : [];
  return { dir, name: json.name, deps: [...declared, ...linked] };
}

async function linkedPackages(packagesDir: string, dir: string): Promise<string[]> {
  const scopesDir = path.join(packagesDir, dir, "node_modules");
  let scopes: string[];
  try {
    scopes = (await fs.readdir(scopesDir, { withFileTypes: true }))
      .filter((entry) => entry.name.startsWith("@"))
      .map((entry) => entry.name);
  } catch {
    return [];
  }
  const nested = await Promise.all(
    scopes.map(async (scope) => {
      try {
        const members = await fs.readdir(path.join(scopesDir, scope));
        return members.map((member) => `${scope}/${member}`);
      } catch {
        return [];
      }
    }),
  );
  return nested.flat();
}

function transitiveDeps(graph: Map<string, string[]>, dir: string): string[] {
  const seen = new Set<string>([dir]);
  const queue = [dir];
  while (queue.length > 0) {
    const next = queue.pop();
    if (next === undefined) break;
    for (const dep of graph.get(next) ?? []) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      queue.push(dep);
    }
  }
  return [...seen];
}

/**
 * Hash of the workspace's THIRD-PARTY declaration state: the content of
 * `pnpm-lock.yaml`.
 *
 * Neither of the other two keys can see `node_modules`: `normalizeReadSet`
 * drops every path under it and `resolutionShape` only walks
 * `packages/*\/dist`. Yet most of what the compiler reads is third-party — on
 * actionview, 197 of 241 resolved files (`@types/node`, `typescript`'s
 * `lib.*.d.ts`, `undici-types`, `@types/pg`) — so a dependency bump changes the
 * extracted surface with every cache entry still valid.
 *
 * Keeping those paths in the read-set would be precise but costs ~23 ms per
 * warm run (228 unique third-party files hashed, memoised across the 13
 * packages) plus a `realpath` and a cache-entry line for each of ~200 paths per
 * package; the lockfile is one 400 KB read, ~2 ms per run, once. Third-party
 * declarations only move on an install, and an install rewrites the lockfile,
 * so the coarse key catches every real case at a tenth of the cost. Returns a
 * sentinel when there is no lockfile so a lockfile-less tree still keys stably.
 */
export async function dependencyKey(rootDir: string): Promise<string> {
  const hash = await fileHash(path.join(rootDir, "pnpm-lock.yaml"));
  return hashParts([hash ?? "no-lockfile"]);
}

/**
 * The lockfile for an extraction that knows which files it loaded, split so that
 * an edit to one package's dependencies leaves the others' entries standing.
 */
export interface LockfileKeys {
  /**
   * The key of a package's cache entry, given the fingerprint of its own files:
   * with it, everything in the lockfile but `importers`, and what pnpm hoisted.
   */
  entryKey(ownFingerprint: string): string;
  /**
   * The `importers` entries of the packages `files` (repo-relative) sit in, and
   * of the root, whose `node_modules` every resolution can fall back to.
   */
  importersKey(files: Iterable<string>): string;
}

/**
 * {@link dependencyKey} split into {@link LockfileKeys}. An importer entry says
 * what the imports of that package's own files resolve to. It reaches past them
 * in one way: which version of a package pnpm hoists for undeclared imports
 * depends on every importer, so the hoisted links are part of `entryKey`.
 */
export async function lockfileKeys(rootDir: string): Promise<LockfileKeys> {
  let text: string;
  try {
    text = await fs.readFile(path.join(rootDir, "pnpm-lock.yaml"), "utf-8");
  } catch {
    text = "no-lockfile";
  }
  const shared: string[] = [];
  const importers = new Map<string, string[]>();
  let inImporters = false;
  let entry: string[] | undefined;
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) {
      inImporters = line === "importers:";
      entry = undefined;
    } else if (inImporters && /^ {2}\S/.test(line)) {
      const name = /^ {2}(['"]?)(.+?)\1:(?: \{\})?$/.exec(line)?.[2];
      if (name === undefined) {
        entry = undefined;
      } else {
        entry = importers.get(name) ?? [];
        importers.set(name, entry);
      }
    }
    (entry ?? shared).push(line);
  }
  const sharedKey = hashParts([...shared, ...(await hoistedLinks(rootDir))]);
  return {
    entryKey: (ownFingerprint) => hashParts([ownFingerprint, sharedKey]),
    importersKey(files) {
      const reached = new Set(["."]);
      for (const file of files) {
        for (let dir = path.posix.dirname(file); dir !== "."; dir = path.posix.dirname(dir))
          reached.add(dir);
      }
      return hashParts([...importers].filter(([dir]) => reached.has(dir)).flat(2));
    },
  };
}

async function hoistedLinks(rootDir: string): Promise<string[]> {
  const store = path.join(rootDir, "node_modules", ".pnpm");
  const linksIn = async (dir: string): Promise<string[]> => {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const links = await Promise.all(
      entries.map(async (entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return entry.name.startsWith("@") ? linksIn(full) : [];
        if (!entry.isSymbolicLink()) return [];
        const target = path.relative(store, path.resolve(dir, await fs.readlink(full)));
        return target.startsWith("..") ? [] : [`${path.relative(store, full)}\t${target}`];
      }),
    );
    return links.flat();
  };
  return (await linksIn(path.join(store, "node_modules"))).sort();
}

async function declarationsUnder(dir: string): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return declarationsUnder(full);
      return entry.name.endsWith(".d.ts") ? [full] : [];
    }),
  );
  return nested.flat();
}

/**
 * Reduce raw `program.getSourceFiles()` file names to the repo-relative paths
 * worth validating: real paths (pnpm resolves `@blazetrails/<dep>` through a
 * `node_modules` symlink into `packages/<dep>/dist`, and the symlinked spelling
 * would be an unstable key), inside `rootDir`, and outside `node_modules` —
 * third-party declarations are covered instead by the lockfile. `exclude`
 * drops paths already covered by the caller's own fingerprint, so the recorded
 * set is the CROSS-package remainder.
 */
export async function normalizeReadSet(
  fileNames: string[],
  rootDir: string,
  exclude: ReadonlySet<string> = new Set(),
): Promise<string[]> {
  const prefix = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;
  const resolved = await Promise.all(
    fileNames.map(async (file) => {
      try {
        return await fs.realpath(file);
      } catch {
        return file;
      }
    }),
  );
  const rels = new Set<string>();
  for (const file of resolved) {
    if (!file.startsWith(prefix)) continue;
    const rel = path.relative(rootDir, file).replace(/\\/g, "/");
    if (rel.split("/").includes("node_modules")) continue;
    if (exclude.has(rel)) continue;
    rels.add(rel);
  }
  return [...rels].sort();
}

/**
 * Hash every path of a read-set. Missing files are omitted — a path that can't
 * be read now was not one of the inputs that produced the entry, and recording
 * a placeholder would make the entry permanently unservable.
 */
export async function hashReadSet(
  relPaths: string[],
  rootDir: string,
  cache?: Map<string, Promise<string | null>>,
): Promise<ReadSet> {
  const hashes = await Promise.all(relPaths.map((rel) => hashOf(path.join(rootDir, rel), cache)));
  const readSet: ReadSet = {};
  relPaths.forEach((rel, i) => {
    const hash = hashes[i];
    if (hash !== null) readSet[rel] = hash;
  });
  return readSet;
}

/**
 * Whether every recorded input still hashes to the value it had when the entry
 * was written. A vanished file fails (its hash is null), which is right: the
 * compiler would resolve something else now.
 */
export async function readSetMatches(
  recorded: ReadSet,
  rootDir: string,
  cache?: Map<string, Promise<string | null>>,
): Promise<boolean> {
  const entries = Object.entries(recorded);
  const current = await Promise.all(entries.map(([rel]) => hashOf(path.join(rootDir, rel), cache)));
  return entries.every(([, hash], i) => current[i] === hash);
}

/** `fileHash` memoised per absolute path across the packages of one run. */
function hashOf(file: string, cache?: Map<string, Promise<string | null>>): Promise<string | null> {
  if (!cache) return fileHash(file);
  let pending = cache.get(file);
  if (!pending) {
    pending = fileHash(file);
    cache.set(file, pending);
  }
  return pending;
}

/**
 * The shape a leaked path takes: a checkout path, which always names a
 * `packages/` or `src/` segment or a module file. Prose in an extracted doc
 * comment can spell an absolute-looking token too (`//guides.rubyonrails.org/
 * routing.html`), and that is not a path — flagging it would refuse a run over
 * a correct manifest.
 */
const SOURCE_PATH = /(^|\/)(packages|src)\/|\.(m?[jt]sx?|d\.ts|json)$/;

/**
 * A `/`-rooted, multi-segment token, not preceded by a path or URL character,
 * nor by the `}` closing a template literal's interpolation placeholder: the
 * manifest records `` `${__dir__}/templates/x.ts` `` as `tpl:${}/templates/x.ts`,
 * a relative tail, not a path.
 */
const ABSOLUTE_PATH = /(?:^|[^A-Za-z0-9._@+:/\\}-])(\/(?:[A-Za-z0-9._@+-]+\/)+[A-Za-z0-9._@+-]+)/g;

/**
 * The first checkout-shaped absolute path in `body`, whichever worktree it
 * belongs to, or null when there is none.
 *
 * The invariant a shared-cache payload must satisfy, and the strictest of the
 * pair: an entry is written once and read by every linked worktree, so a path
 * that is merely LOCAL to the writer is exactly as poisonous as a foreign one —
 * it is the reader for whom it is foreign. Publishing is therefore gated on
 * this, not on {@link foreignAbsolutePath}.
 */
export function absoluteSourcePath(body: string): string | null {
  for (const match of body.matchAll(ABSOLUTE_PATH)) {
    if (SOURCE_PATH.test(match[1])) return match[1];
  }
  return null;
}

/**
 * The first checkout-shaped absolute path in `body` that lies OUTSIDE
 * `rootDir`, or null when there is none.
 *
 * The reader's half. The shared cache is anchored at the git COMMON dir, so
 * every linked worktree reads and writes the same entries. A payload naming
 * another checkout is not describing the tree being measured: measured on PR
 * #6964, `extract-ts-api.ts` recorded a namespace import's module symbol —
 * whose TypeScript `name` is the quoted absolute path of the module — onto
 * `ClassInfo.extends`, so a sibling worktree's run was served entries naming
 * `/mnt/.../worktrees/<since-deleted>/packages/activerecord/lib/querying`. The
 * name resolved to nothing, whole mixins dropped out of the compared surface,
 * and the ratchet reported another branch's numbers (1488 baselined vs this
 * branch's true 417) with no error and no warning.
 *
 * `extendsModuleName` fixed that producer; these two are the layers that keep
 * the class of bug from crossing a worktree boundary again — a poisoned entry
 * is neither published nor served, so a replay cannot be mistaken for a verdict
 * (RFC 0126).
 */
export function foreignAbsolutePath(body: string, rootDir: string): string | null {
  const prefix = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;
  for (const match of body.matchAll(ABSOLUTE_PATH)) {
    const candidate = match[1];
    if (!SOURCE_PATH.test(candidate)) continue;
    if (!candidate.startsWith(prefix)) return candidate;
  }
  return null;
}

/**
 * Read a shared entry ON BEHALF OF the worktree at `rootDir`: {@link readShared},
 * except that a payload naming a path outside `rootDir` is a MISS.
 *
 * The gate belongs to the cache contract, not to one caller's policy — the
 * entries are reachable from every linked worktree, so any consumer that serves
 * one unchecked can be handed another checkout's measurements. Pair with
 * {@link publishShared}.
 */
export async function readSharedFor(
  dir: string,
  name: string,
  key: string,
  rootDir: string,
): Promise<string | null> {
  const body = await readShared(dir, name, key);
  if (body === null) return null;
  return foreignAbsolutePath(body, rootDir) === null ? body : null;
}

/**
 * Publish a shared entry, unless it names an absolute path at all. Returns
 * whether it was published.
 *
 * The writer's test is strictly stronger than {@link readSharedFor}'s, and has
 * to be: the publisher's OWN path is not foreign to the publisher, yet it is
 * exactly as poisonous to every other worktree that reads the entry.
 */
export async function publishShared(
  dir: string,
  name: string,
  key: string,
  body: string,
  tag: string,
): Promise<boolean> {
  if (absoluteSourcePath(body) !== null) return false;
  await writeShared(dir, name, key, body, tag);
  return true;
}

function entryPath(dir: string, name: string, key: string): string {
  return path.join(dir, `${name}-${key}.json`);
}

/** Outcome of a prune pass — counts so callers can log what was reclaimed. */
export interface PruneResult {
  /** Stale `<name>-<key>.json` entry files removed from the current-version dir. */
  removedEntries: number;
  /** Stale crashed-writer `.tmp-` fragments removed from the current-version dir. */
  removedFragments: number;
  /** Superseded `v<N>` (N < CACHE_VERSION) sibling directories removed wholesale. */
  removedVersionDirs: number;
  /** Whether the superseded pre-rename `api-compare-cache` tree was removed. */
  removedLegacyDir: boolean;
}

/**
 * Evict from the shared cache anchored at `rootDir`:
 *
 *   1. Entry files (and crashed-writer `.tmp-` fragments) in the current
 *      `v${CACHE_VERSION}` dir and its `class-paths` and `constant-seats` whose mtime is older than `maxAgeMs` — orphaned
 *      content keys and partial writes (see CACHE_MAX_AGE_MS).
 *   2. The pre-rename `api-compare-cache` tree, wholesale — the rename to
 *      `parity-cache` moved the parent, so nothing else would ever reclaim it.
 *   3. Sibling `v<N>` directories left behind by a SUPERSEDED CACHE_VERSION,
 *      i.e. only N < CACHE_VERSION. Higher-numbered dirs belong to a newer code
 *      version that may be running concurrently (a bisect or mixed-version
 *      parallel run); wiping those would mutually destroy the live cache, so we
 *      leave them strictly alone.
 *
 * `now` is injected (defaulting to the wall clock) so tests pin the horizon
 * without touching the entries' real mtimes. Entirely best-effort: a missing or
 * unreadable cache is a no-op, and per-file/dir failures are swallowed — the
 * cache is an optimisation and pruning must never break a run.
 */
export async function pruneSharedCache(
  rootDir: string,
  opts: { now?: number; maxAgeMs?: number; override?: string } = {},
): Promise<PruneResult> {
  const result: PruneResult = {
    removedEntries: 0,
    removedFragments: 0,
    removedVersionDirs: 0,
    removedLegacyDir: false,
  };
  const currentDir = await sharedCacheDir(rootDir, opts.override);
  if (!currentDir) return result;
  const parent = path.dirname(currentDir);
  const legacyDir = path.join(path.dirname(parent), LEGACY_CACHE_DIR_NAME);
  if (!opts.override) {
    try {
      await fs.stat(legacyDir);
      await fs.rm(legacyDir, { recursive: true, force: true });
      result.removedLegacyDir = true;
    } catch {
      // best-effort
    }
  }
  const now = opts.now ?? Date.now();
  const maxAgeMs = opts.maxAgeMs ?? CACHE_MAX_AGE_MS;

  let siblings: string[];
  try {
    siblings = await fs.readdir(parent);
  } catch {
    return result;
  }
  for (const name of siblings) {
    const match = name.match(/^v(\d+)$/);
    if (!match || Number(match[1]) >= CACHE_VERSION) continue;
    try {
      await fs.rm(path.join(parent, name), { recursive: true, force: true });
      result.removedVersionDirs++;
    } catch {
      // best-effort
    }
  }

  const nested = CACHE_SUBDIRS.map((sub) => path.join(currentDir, sub));
  const files = await Promise.all(
    [currentDir, ...nested].map(async (dir) =>
      (await fs.readdir(dir).catch(() => [])).map((name) => path.join(dir, name)),
    ),
  );
  await Promise.all(
    files.flat().map(async (file) => {
      const name = path.basename(file);
      // Entries (`<name>-<key>.json`) and tmp fragments left by a crashed or
      // raced writeShared (`<entry>.tmp-<tag>`) — both age out; nothing else
      // should live here, but anything that isn't one of those is left alone.
      const isFragment = name.includes(".tmp-");
      if (!name.endsWith(".json") && !isFragment) return;
      try {
        const stat = await fs.stat(file);
        if (now - stat.mtimeMs > maxAgeMs) {
          await fs.rm(file, { force: true });
          if (isFragment) result.removedFragments++;
          else result.removedEntries++;
        }
      } catch {
        // best-effort
      }
    }),
  );

  return result;
}

/**
 * Read a cached entry body, or null on miss / unreadable cache. On a hit we
 * bump the entry's mtime to now so `pruneSharedCache` evicts by LAST ACCESS,
 * not last write: a stable source file's key never changes, so without this its
 * entry — read every run — would still age out at maxAgeMs and be needlessly
 * regenerated. The touch is awaited (one cheap syscall) so callers and tests
 * observe the new mtime deterministically; a touch failure (e.g. read-only FS)
 * is swallowed since the body is already in hand.
 */
export async function readShared(dir: string, name: string, key: string): Promise<string | null> {
  const file = entryPath(dir, name, key);
  let body: string;
  try {
    body = await fs.readFile(file, "utf-8");
  } catch {
    return null;
  }
  const stamp = new Date();
  await fs.utimes(file, stamp, stamp).catch(() => {});
  return body;
}

/**
 * Write a cache entry atomically (tmp + rename). `tag` discriminates the tmp
 * file per worktree and the pid per process, so writers racing on the same key
 * don't clobber each other's partial write (final contents are identical
 * regardless of who lands last). Failures are swallowed: the cache is an optimisation, never required.
 */
export async function writeShared(
  dir: string,
  name: string,
  key: string,
  body: string,
  tag: string,
): Promise<void> {
  try {
    await fs.mkdir(dir, { recursive: true });
    const final = entryPath(dir, name, key);
    const safeTag = tag.replace(/[^A-Za-z0-9_.-]/g, "_");
    const tmp = `${final}.tmp-${safeTag}-${process.pid}`;
    await fs.writeFile(tmp, body);
    await fs.rename(tmp, final);
  } catch {
    // best-effort
  }
}
