/**
 * The framework constant table (RFC 0213 § "Framework constants"): one
 * checked-in module per package, `src/constants.generated.ts`, mapping each
 * exported TS class or module that `parity:api` pairs with a Ruby class or
 * module to its Ruby path. A `SEATED_PACKAGES` package has none either: its
 * rows are a generated block at the end of each class's module. ruby-compat
 * has none: each core class seats its own path in its module (`CORE_CLASSES`,
 * checked by `coreClassSeats`). ruby-compat's `rbModName` reads it after
 * the `classpaths` a `const_set` or a module-eval seat wrote, and before
 * `klass.name`.
 *
 *   pnpm parity:class-paths           # rewrite the tables and each package's
 *                                     # parity/constant-residue.json from the pairing
 *   pnpm parity:class-paths --walk    # place the tables' rows again, for the commit hook: only
 *                                     # for a change that pairs no class differently
 *   pnpm parity:class-paths --check   # red on a stale table or record, or on a
 *                                     # generated path that disagrees with a seated one
 *   ... --package <pkg>               # one package directory, or that of one api-compare unit;
 *                                     # repeat it for several
 *
 * Every run but `--walk` writes or checks the rows the pairing gives, whatever the
 * tables on disk say, then holds a `--walk` over the tables to the same rows. A
 * `--walk` reads each path from those tables, and derives one with `walkConstants`
 * for a class no table holds and no `constant-residue.json` excludes. The pairing reads
 * `rails-api.json` and `ts-api.json`, both required whole and
 * current: a class missing from either pairs with nothing, and the record would
 * exclude it. It is
 * compare.ts's own: `rubyFileToTs` for the file and
 * `resolveTsClassForRuby` for the class, so a class gets a path exactly where
 * the inheritance check finds its counterpart.
 */
import { existsSync, globSync } from "node:fs";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { execFile, fork, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import * as prettier from "prettier";
import ts from "typescript-5";
import { isGuardedExport } from "./guarded-assignment.js";
import { isExportedAsCallableClass } from "./callable-class.js";
import { TOKEN_RENAMES, TS_CLASS_RENAMES, isRubyOnlyClass, rubyFileToTs } from "../conventions.js";
import { isSourceUnported } from "@blazetrails/parity/unported-files";
import { railsManifestIsStale } from "./build-freshness.js";
import { loadLedgers, resolveRevisions } from "./bump-ledger.js";
import { resolveTsClassForRuby } from "./compare.js";
import { BRAND_RENAMES, walkConstants } from "./constant-table.js";
import {
  APP_PACKAGE_ROOTS,
  DIR_TO_PACKAGES,
  PACKAGES,
  PACKAGE_DIR_OVERRIDES,
  ROOT_DIR,
  ROOT_PACKAGE_NAME,
  TS_ONLY_PACKAGES,
  apiComparePackageRoots,
  packageDirPath,
  packageSrcDir,
  unitsWith,
  type PackageRoots,
} from "./config.js";
import { constantResidueFile } from "../config.js";
import { parityConfig } from "../root.js";
import type { ClassInfo } from "@blazetrails/parity/types";
import { CONSTANT_TABLE, manifestIsStale } from "./build-freshness.js";
import { libEntryFilesManifest } from "../vendored.js";
import { outputDir } from "../output-dir.js";
import {
  contentFingerprint,
  hashParts,
  lockfileKeys,
  readShared,
  sharedCacheDir,
  workspaceClosures,
  writeShared,
} from "../shared-cache.js";

export const description =
  "write the per-package framework constant tables (--check verifies them)";

const run = promisify(execFile);

const nodeSlots = { free: os.availableParallelism(), waiting: [] as (() => void)[] };

const distKeys = new Map<string, Promise<string>>();

function distKey(dir: string): Promise<string> {
  let key = distKeys.get(dir);
  if (key === undefined) {
    key = (async () => {
      const root = path.join(ROOT_DIR, "packages", dir);
      const files: string[] = [];
      const walk = async (sub: string, top: boolean): Promise<void> => {
        const entries = await fs.readdir(sub, { withFileTypes: true }).catch(() => []);
        for (const e of entries) {
          if (e.name === "node_modules") continue;
          if (top && (e.name === "lib" || e.name === "test")) continue;
          const full = path.join(sub, e.name);
          if (e.isDirectory()) await walk(full, false);
          else if (e.isFile()) files.push(full);
        }
      };
      await walk(root, true);
      return contentFingerprint(files, root);
    })();
    distKeys.set(dir, key);
  }
  return key;
}

const nodeCache = (async () => {
  const dir = await sharedCacheDir(ROOT_DIR, process.env.PARITY_CACHE_DIR);
  if (dir === null || process.env.API_COMPARE_FORCE === "1") return null;
  const lockfile = await lockfileKeys(ROOT_DIR);
  return {
    dir: path.join(dir, "class-paths"),
    closureOf: await workspaceClosures(path.join(ROOT_DIR, "packages")),
    base: lockfile.entryKey(process.version),
    importersKey: lockfile.importersKey,
  };
})();

async function nodeRunKey(args: string[], cwd: string): Promise<string | null> {
  const cache = await nodeCache;
  const rel = path.relative(path.join(ROOT_DIR, "packages"), cwd);
  if (cache === null || rel === "" || rel.startsWith("..") || rel.includes(path.sep)) return null;
  const closure = cache.closureOf(rel);
  const keys = await Promise.all(closure.map(distKey));
  return hashParts([
    cache.base,
    cache.importersKey(closure.map((dir) => `packages/${dir}/package.json`)),
    rel,
    ...args,
    ...closure.map((dir, i) => `${dir}\t${keys[i]}`),
  ]);
}

interface NodeResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

const spawned = new Map<number, (result: NodeResult) => void>();
let spawner: ChildProcess | undefined;
let nextSpawn = 0;

function startSpawner(): ChildProcess {
  const child = fork(path.join(import.meta.dirname, "node-spawner.mjs"), [], { execArgv: [] });
  child.on("message", ({ id, ...result }: NodeResult & { id: number }) => {
    spawned.get(id)?.(result);
    spawned.delete(id);
    if (spawned.size === 0) child.channel?.unref();
  });
  const fail = (why: string) => {
    if (spawner !== child) return;
    spawner = undefined;
    for (const settle of spawned.values()) settle({ ok: false, stdout: "", stderr: why });
    spawned.clear();
  };
  child.on("error", (error) => fail(String(error)));
  child.on("exit", (code, signal) => fail(`node-spawner exited: ${signal ?? code}`));
  child.unref();
  return child;
}

function spawnNode(args: string[], options: { cwd: string }): Promise<NodeResult> {
  return new Promise((resolve) => {
    const child = (spawner ??= startSpawner());
    const id = nextSpawn++;
    spawned.set(id, resolve);
    child.channel?.ref();
    child.send({ id, args, options });
  });
}

/**
 * A `node` child, at most `os.availableParallelism()` of them across every
 * concurrent check, replayed from the shared cache after a successful run
 * with the same arguments and the same built closure.
 */
export async function runNode(
  args: string[],
  options: { cwd: string },
): Promise<{ stdout: string; stderr: string }> {
  const key = await nodeRunKey(args, options.cwd);
  const cache = await nodeCache;
  if (key !== null && cache !== null) {
    const body = await readShared(cache.dir, "node", key);
    if (body !== null) {
      return JSON.parse(body) as { stdout: string; stderr: string };
    }
  }
  if (nodeSlots.free === 0) await new Promise<void>((resolve) => nodeSlots.waiting.push(resolve));
  else nodeSlots.free--;
  let result: NodeResult;
  try {
    result = await spawnNode(args, options);
  } finally {
    const next = nodeSlots.waiting.shift();
    if (next === undefined) nodeSlots.free++;
    else next();
  }
  if (!result.ok) {
    throw Object.assign(new globalThis.Error(result.stderr), {
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }
  const output = { stdout: result.stdout, stderr: result.stderr };
  if (key !== null && cache !== null) {
    await fs.mkdir(cache.dir, { recursive: true });
    await writeShared(cache.dir, "node", key, JSON.stringify(output), path.basename(ROOT_DIR));
  }
  return output;
}
const OUTPUT_DIR = outputDir("api-compare");
const GENERATED = "constants.generated.ts";
/** The table for the classes in files outside the package entry's graph, which those files import. */
const EXCLUDED_GENERATED = "constants.excluded.generated.ts";

/** The api-compare packages with no constant table: `activerecord-test-support`, whose classes are not loaded from the package entry. */
const SKIPPED = new Set(["activerecord-test-support", ...Object.keys(APP_PACKAGE_ROOTS)]);

/**
 * The packages whose entry-graph rows are seated beside each class, in a
 * generated block at the end of the class's own module, as ruby-compat's
 * `Init_*` seats are: any subpath that loads the class seats its path, with no
 * barrel table and no extra module.
 */
const SEATED_PACKAGES = new Set(
  unitsWith("classPathSeats", true).map((pkg) => PACKAGE_DIR_OVERRIDES[pkg] ?? pkg),
);
/**
 * A zero-import module (docs/porting/constant-resolution.md § "Call-time constant resolution") in a seated
 * package: it can take no seat block, so each module that imports it as a
 * namespace seats its rows. Imported alone, it answers no path.
 */
const ZERO_IMPORT_MODULES: Record<string, string[]> = {
  activesupport: ["dependencies/autoload.ts"],
};

/**
 * A seated package's rows, by the module whose seat block holds them: a
 * zero-import module's rows move to each module that imports it as
 * `import * as X`, read through `X`, with `from` naming the module itself.
 */
export async function seatedRows(
  srcRoot: string,
  entries: readonly ClassPathEntry[],
  zero: readonly string[],
) {
  const rows = entries.filter((e) => !e.excluded && !zero.includes(e.file));
  const moved = entries.filter((e) => !e.excluded && zero.includes(e.file));
  if (moved.length === 0) return rows;
  for (const file of await fs.readdir(srcRoot, { recursive: true })) {
    if (!file.endsWith(".ts") || /(^|\/)(index|constants\..*)\.ts$/.test(file)) continue;
    const source = await fs.readFile(path.join(srcRoot, file), "utf8");
    for (const e of moved) {
      const spec = path.relative(path.dirname(file), e.file).replace(/\.ts$/, ".js");
      const rel = spec.startsWith(".") ? spec : `./${spec}`;
      const ns = new RegExp(
        `^import\\s+\\*\\s+as\\s+(\\w+)\\s+from\\s+"${rel.replaceAll(".", "\\.")}"`,
        "m",
      ).exec(source)?.[1];
      if (ns !== undefined)
        rows.push({ file, tsName: `${ns}.${e.tsName}`, fqn: e.fqn, from: e.file });
    }
  }
  for (const e of moved) {
    if (!rows.some((r) => r.from === e.file && r.fqn === e.fqn)) {
      throw new globalThis.Error(`${e.file}: ${e.fqn} has no namespace importer to seat it`);
    }
  }
  return rows;
}
/**
 * The first line of a module's generated seat block, which runs to the end of
 * the file: hand-written code never imports `defineConstants`.
 */
const SEAT_MARKER = 'import { defineConstants } from "@blazetrails/ruby-compat/classpath";';

/** A subpath entry that must stay out of the package entry's graph, so its table is its own. */
const SUBPATH_ENTRIES: Record<string, string | string[]> = {
  actionmailer: "test-case.ts",
  actionpack: ["system-testing.ts", "testing.ts"],
  activejob: "test-case.ts",
  activerecord: "fixtures.ts",
  activesupport: "configuration-file.ts",
  activestorage: "transformers/image-processing-transformer.ts",
  "letter-opener": "letter-opener-web/index.ts",
};
/** A subpath entry that must not load another subpath's table, so its table is named for it. */
const SEPARATE_SUBPATH_ENTRIES: Record<string, string> = {};

/** A directory whose files carry their own table even though the package entry re-exports them, so the entry's table does not pin them. */
const REEXPORTED_LAZY_DIRS: Record<string, string[]> = { activerecord: ["tasks/"] };

/** A directory or file whose files load one at a time, so each carries its own table and loads no sibling. */
const LAZY_DIRS: Record<string, string[]> = {
  turbo: ["app/channels/turbo/streams-channel.ts", "app/jobs/turbo/streams/"],
  activerecord: [
    "connection-adapters/",
    "destroy-association-async-job.ts",
    "encryption/encrypted-fixtures.ts",
    "encryption/envelope-encryption-key-provider.ts",
    "encryption/extended-deterministic-queries.ts",
    "encryption/message-pack-message-serializer.ts",
    "encryption/read-only-null-encryptor.ts",
    "test-databases.ts",
    "testing/query-assertions.ts",
    "trailties/job-checkpoints.ts",
    "trailties/job-runtime.ts",
  ],
  actionpack: ["action-dispatch/middleware/debug-exceptions.ts"],
  actioncable: [
    "channel/test-case.ts",
    "connection/test-case.ts",
    "subscription-adapter/test.ts",
    "test-helper.ts",
  ],
  actionmailbox: [
    "app/models/action-mailbox/inbound-email.ts",
    "app/models/action-mailbox/inbound-email/",
    "generators/",
  ],
  actionmailer: ["test-case.ts", "test-helper.ts"],
  actionview: ["test-case.ts", "testing/resolvers.ts"],
  activejob: ["test-case.ts", "test-helper.ts"],
  activestorage: [
    "app/models/active-storage/blob.ts",
    "app/models/active-storage/blob/",
    "app/models/active-storage/variant-record.ts",
    "fixture-set.ts",
    "service/gcs-service.ts",
    "service/s3-service.ts",
    "transformers/image-magick.ts",
    "transformers/null-transformer.ts",
    "transformers/vips.ts",
  ],
  activesupport: ["executor/test-helper.ts", "ordered-hash.ts"],
  actiontext: ["encrypted-rich-text.ts", "generators/", "rich-text.ts"],
  devise: ["generators/"],
  "devise-i18n": ["generators/"],
  "devise-invitable": ["generators/", "invitation-delivery-job.ts", "invitation.ts"],
  "devise-passwordless": ["generators/"],
  "devise-security": ["generators/", "models/active-record/"],
  "devise-two-factor": ["generators/", "spec-helpers.ts", "spec-helpers/"],
  "devise-webauthn": ["generators/", "webauthn/test/"],
  inertia: [
    "app/",
    "engine.ts",
    "generators/",
    "minitest.ts",
    "puma/",
    "rspec.ts",
    "tasks/",
    "testing.ts",
    "testing/",
  ],
  kaminari: ["engine.ts", "generators/", "trailtie.ts"],
  flipper: [
    "adapters/",
    "cli.ts",
    "cloud/",
    "engine.ts",
    "generators/",
    "instrumentation/log-subscriber.ts",
    "model/active-record.ts",
    "test-help.ts",
  ],
  "ember-cli-trails": [
    "app/",
    "assets/",
    "ember-constraint.ts",
    "generators/",
    "trailing-slash-constraint.ts",
  ],
  "letter-opener": ["trailtie.ts"],
  "paper-trail": [
    "frameworks/trails/",
    "frameworks/trails.ts",
    "frameworks/vitest.ts",
    "frameworks/vitest/",
    "generators/",
  ],
  rotp: ["arguments.ts", "cli.ts"],
  pundit: ["generators/", "rspec.ts", "trailtie.ts"],
  responders: ["generators/"],
  "solid-cable": ["generators/"],
  "solid-cache": ["generators/"],
  "solid-queue": ["generators/"],
  stimulus: ["generators/"],
  "state-machines": ["test-helper.ts"],
  "strong-migrations": ["generators/", "tasks.ts", "trailtie.ts"],
  trailties: [
    "application-controller.ts",
    "commands/",
    "command.ts",
    "generators/",
    "info-controller.ts",
    "info.ts",
    "mailers-controller.ts",
    "pwa-controller.ts",
    "test-unit/runner.ts",
    "trailtie/configurable.ts",
    "welcome-controller.ts",
  ],
};

/** A module imported alone (a named subpath or a `./*` deep import) that must answer its classes' paths before its body runs, so it carries its own table even where the root also reaches it. */
const SUBPATH_EXPORT_TABLES: Record<string, string[]> = {
  actioncable: ["engine.ts"],
  actionmailbox: ["engine.ts"],
  actiontext: ["engine.ts"],
  activestorage: [
    "app/models/active-storage/blob.ts",
    "app/models/active-storage/blob/analyzable.ts",
    "app/models/active-storage/blob/identifiable.ts",
    "app/models/active-storage/blob/representable.ts",
    "app/models/active-storage/variant-record.ts",
    "engine.ts",
  ],
  activesupport: [
    "cache/file-store.ts",
    "cache/mem-cache-store.ts",
    "cache/redis-cache-store.ts",
    "gzip.ts",
  ],
  dalli: ["rack/session/dalli.ts"],
  trailties: [
    "autoloaders.ts",
    "autoloaders/inflector.ts",
    "engine.ts",
    "generators.ts",
    "health-controller.ts",
    "test-unit/trailtie.ts",
    "trailtie.ts",
    "trailtie/configuration.ts",
    "trailties/action-controller.ts",
    "trailties/action-dispatch.ts",
    "trailties/action-mailer.ts",
    "trailties/action-view.ts",
    "trailties/active-job.ts",
    "trailties/active-model.ts",
    "trailties/active-record.ts",
    "trailties/active-support.ts",
    "trailties/global-id.ts",
    "trailties/i18n.ts",
    "zeitwerk-checker.ts",
  ],
};

/** A directory whose files keep its segment in their table's name, where a basename alone collides with another table's. */
const KEPT_SEGMENTS: Record<string, string[]> = {
  flipper: ["model/"],
  trailties: ["test-unit/", "trailties/"],
};

/**
 * Of several Ruby classes one file pairs with the same TS class, the one the
 * file's namespace seat (`Owner.Name = Name`) names.
 */
function seatedFqn(source: string, tsName: string, fqns: string[]): string | undefined {
  const seats = [...source.matchAll(new RegExp(`^([\\w.]+)\\.${tsName} = ${tsName};$`, "gm"))];
  const owners = seats.map((m) => `${m[1].replaceAll(".", "::")}::${tsName}`);
  const hits = fqns.filter((fqn) => {
    const renamed = renameTokens(fqn);
    return owners.some((o) => renamed === o || renamed.endsWith(`::${o}`));
  });
  return hits.length === 1 ? hits[0] : undefined;
}

/**
 * Of several Ruby modules one file pairs with the same nested `export namespace`,
 * the rows whose path ends in the namespace's own. None where a path has no nested name.
 */
export function nestedRows(
  fqns: readonly string[],
  nested: readonly (string | null)[],
): { fqn: string; tsName: string }[] {
  if (!nested.every((p) => p !== null && p.includes("."))) return [];
  return fqns
    .map((fqn, i) => ({ fqn, tsName: nested[i]! }))
    .filter(({ fqn, tsName }) => fqn.endsWith(`::${tsName.replaceAll(".", "::")}`));
}

/**
 * A lazy file's table, named from its path under the prefix so same-named files do not collide.
 * A file under `testing/` keeps that segment, so its table is a testing export (RFC 0223).
 */
function lazyTable(dir: string, file: string): string {
  const prefix = [...(LAZY_DIRS[dir] ?? []), ...(REEXPORTED_LAZY_DIRS[dir] ?? [])].find(
    (p) => p.endsWith("/") && file.startsWith(p),
  );
  const rel = prefix
    ? file.slice(prefix.length)
    : file.startsWith("testing/") || (KEPT_SEGMENTS[dir] ?? []).some((p) => file.startsWith(p))
      ? file
      : path.basename(file);
  return `constants.${rel.replace(/\.ts$/, "").replaceAll("/", "-")}.generated.ts`;
}

function separateTable(subpath: string): string {
  return `constants.${path.basename(subpath, ".ts")}.generated.ts`;
}

interface Manifest {
  packages: Record<
    string,
    {
      classes: Record<string, ClassInfo & { fqn?: string }>;
      modules: Record<string, ClassInfo & { fqn?: string }>;
      fileConstants?: Record<string, Record<string, unknown>>;
    }
  >;
  depPackages?: Manifest["packages"];
}

export interface ClassPathEntry {
  /** The TS file, relative to the package's `src/`. */
  file: string;
  tsName: string;
  fqn: string;
  /** The entry sits outside the entry graph (`src/test-case.ts`), so its own table holds it. */
  excluded?: boolean;
  /** The entry sits in a `SEPARATE_SUBPATH_ENTRIES` graph, so that subpath's table holds it. */
  table?: string;
  /** The module is the file's own namespace object, which the file `include`s (`DateAndTime::Calculations`). */
  namespace?: boolean;
  /** The zero-import module the row's class lives in, which `file` imports as `tsName`'s head. */
  from?: string;
}

const jsonCache = new Map<string, Promise<unknown>>();

async function readJson<T>(name: string): Promise<T> {
  let parsed = jsonCache.get(name);
  if (parsed === undefined) {
    parsed = fs.readFile(path.join(OUTPUT_DIR, name), "utf8").then((raw) => JSON.parse(raw));
    jsonCache.set(name, parsed);
  }
  return parsed as Promise<T>;
}

/** A file the package build leaves out (`src/test-case.ts`) is not in its entry graph. */
async function tsconfigExcludes(dir: string): Promise<string[]> {
  const raw = await fs.readFile(path.join(packageDirPath(dir), "tsconfig.json"), "utf8");
  return (JSON.parse(raw) as { exclude?: string[] }).exclude ?? [];
}

/** Files and directories the package's test project lists by name: test-only, so in no table. */
async function testProjectFiles(dir: string): Promise<string[]> {
  const raw = await fs
    .readFile(path.join(packageDirPath(dir), "tsconfig.test.json"), "utf8")
    .catch(() => "{}");
  return ((JSON.parse(raw) as { include?: string[] }).include ?? []).filter(
    (f) => !f.includes("*"),
  );
}

/** oauth2 loads auth-sanitizer isolated (`oauth2/auth_sanitizer.rb`), so its constants answer there only. */
const ISOLATED_NAMESPACE = [/^Auth::Sanitizer\b/, "OAuth2::AUTH_SANITIZER"] as const;

/**
 * trails spells a renamed token its own way in a constant too: `Handlers::ERB`
 * is `Handlers::TSE`, and a `TS_CLASS_RENAMES` segment is renamed as
 * `parity:api` matches it, so `Rails::Railtie` is `Rails::Trailtie`, and
 * `Erb::Generators` is `Tse::Generators`, so `Base.namespace` answers `tse:`.
 */
const renamed = new Map<string, string>();

function renameTokens(fqn: string): string {
  const hit = renamed.get(fqn);
  if (hit !== undefined) return hit;
  let out = fqn
    .split("::")
    .map((seg) => (BRAND_RENAMES.includes(seg) ? TS_CLASS_RENAMES[seg] : seg))
    .join("::");
  for (const [tok, to] of Object.entries(TOKEN_RENAMES)) {
    const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
    out = out
      .replace(new RegExp(`(?<![A-Za-z])${tok.toUpperCase()}(?![a-z])`, "g"), to.toUpperCase())
      .replace(new RegExp(`(?<![A-Za-z])${cap(tok)}(?![a-z])`, "g"), cap(to));
  }
  renamed.set(fqn, out);
  return out;
}

/**
 * The `src/` files the package entry already loads, by its static relative
 * imports. A table names only these, so importing it never changes what the
 * entry loads (`active_support/message_pack` is an awaited step of its own).
 */
async function entryGraph(dir: string, subpath?: string): Promise<Set<string>> {
  const cwd = packageDirPath(dir);
  const srcRoot = path.join(cwd, "lib");
  const entry =
    subpath ?? (await entryFile(cwd)).replace(/^\.\/dist\//, "").replace(/\.js$/, ".ts");
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file) || file === GENERATED) continue;
    seen.add(file);
    const source = await fs.readFile(path.join(srcRoot, file), "utf8").catch(() => "");
    const specifiers = source.matchAll(
      /^\s*(?:import|export)\b(?!\s+type\b)[^;]*?from\s+"(\.[^"]+)"|^\s*import\s+"(\.[^"]+)"/gm,
    );
    for (const [, from, bare] of specifiers) {
      const spec = from ?? bare;
      queue.push(path.normalize(path.join(path.dirname(file), spec.replace(/\.js$/, ".ts"))));
    }
  }
  return seen;
}

const callableSources = new Map<string, ts.SourceFile>();

function callableSource(source: string): ts.SourceFile | undefined {
  if (!source.includes("new Proxy(")) return undefined;
  let parsed = callableSources.get(source);
  if (parsed === undefined) {
    parsed = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest);
    callableSources.set(source, parsed);
  }
  return parsed;
}

function isExported(source: string, name: string): boolean {
  const parsed = callableSource(source);
  const callable = parsed?.statements.find(
    (stmt): stmt is ts.ClassDeclaration => ts.isClassDeclaration(stmt) && stmt.name?.text === name,
  );
  return (
    (callable !== undefined && isExportedAsCallableClass(callable, parsed!)) ||
    new RegExp(`^export\\s+(?:default\\s+)?(?:abstract\\s+)?class\\s+${name}\\b`, "m").test(
      source,
    ) ||
    new RegExp(`^export\\s+(?:const|let|namespace)\\s+${name}\\b`, "m").test(source) ||
    new RegExp(
      `^export\\s*\\{[^}]*(?<!\\bas\\s+)\\b${name}\\b(?!\\s+as\\b)[^}]*\\}\\s*;`,
      "m",
    ).test(source)
  );
}

/** The constant a kebab-case file basename names (`html-safe-translation` → `HtmlSafeTranslation`). */
function fileConstant(base: string): string {
  return base.replace(/(?:^|-)(\w)/g, (_, c: string) => c.toUpperCase());
}

/** A file that imports its own namespace (`import * as X from "./calculations.js"`) to `include` it. */
function isSelfNamespace(source: string, file: string, tsName: string): boolean {
  const base = path.basename(file, ".ts");
  if (fileConstant(base) !== tsName) return false;
  const self = `${base}.js`;
  return new RegExp(
    `^import\\s+\\*\\s+as\\s+\\w+\\s+from\\s+"\\./${self.replace(".", "\\.")}"`,
    "m",
  ).test(source);
}

/** The `export namespace` blocks enclosing `index`, outermost first, by indentation (`HttpAuthentication.Basic.ControllerMethods`). */
function enclosingNamespaces(source: string, index: number): string | undefined {
  const depth = index - (source.lastIndexOf("\n", index - 1) + 1);
  const stack: { depth: number; name: string }[] = [];
  for (const m of source.slice(0, index).matchAll(/^([ \t]*)export\s+namespace\s+(\w+)\s*\{/gm)) {
    while (stack.length > 0 && stack.at(-1)!.depth >= m[1].length) stack.pop();
    stack.push({ depth: m[1].length, name: m[2] });
  }
  const names = stack.filter((n) => n.depth < depth).map((n) => n.name);
  return names.length > 0 ? names.join(".") : undefined;
}

/** Paired classes a table cannot import, which `--check` reports. */
const unexported: string[] = [];
/** Walked exports paired with several Ruby classes, none seated; reported, not gated. */
const ambiguousUnseated = new Set<string>();
/** Paired Ruby modules with no exported binding, which `--check` reports. */
const unexportedModules: string[] = [];

/**
 * Which table holds a row in `file`, or null where no table may: the file is
 * built out of the package, or sits outside every entry graph. `lazyOk` is
 * false for a module the pairing fell back to, which a lazy file never seats.
 */
async function placement(dir: string) {
  const srcRoot = path.join(packageDirPath(dir), "lib");
  const excluded = await tsconfigExcludes(dir);
  const testOnly = await testProjectFiles(dir);
  const reachable = await entryGraph(dir);
  const subpath = SUBPATH_ENTRIES[dir];
  const subpathGraph = new Set<string>();
  for (const entry of Array.isArray(subpath) ? subpath : subpath ? [subpath] : []) {
    for (const file of await entryGraph(dir, entry)) subpathGraph.add(file);
  }
  const separate = SEPARATE_SUBPATH_ENTRIES[dir];
  const separateGraph = separate ? await entryGraph(dir, separate) : new Set<string>();
  const sources = new Map<string, string>();
  const read = async (file: string) =>
    sources.get(file) ??
    sources.set(file, await fs.readFile(path.join(srcRoot, file), "utf8")).get(file)!;
  const at = (file: string, lazyOk = true): Pick<ClassPathEntry, "excluded" | "table"> | null => {
    const rel = path.join("lib", file);
    if (testOnly.some((f) => rel === f || rel.startsWith(`${f}/`))) return null;
    if (
      !excluded.includes(rel) &&
      excluded.some((glob) => rel.startsWith(`${glob}/`)) &&
      !reachable.has(file)
    ) {
      return null;
    }
    const separated = !reachable.has(file) && separateGraph.has(file);
    const lazy =
      lazyOk &&
      (((LAZY_DIRS[dir] ?? []).some((prefix) => file.startsWith(prefix)) && !reachable.has(file)) ||
        (REEXPORTED_LAZY_DIRS[dir] ?? []).some((prefix) => file.startsWith(prefix)) ||
        (SUBPATH_EXPORT_TABLES[dir] ?? []).includes(file));
    const ownTable =
      excluded.includes(rel) ||
      separated ||
      lazy ||
      (!reachable.has(file) && subpathGraph.has(file));
    if (
      !ownTable &&
      excluded.some((glob) => path.matchesGlob(rel, glob) || rel.startsWith(`${glob}/`))
    ) {
      return null;
    }
    if (!ownTable && !reachable.has(file)) return null;
    return {
      excluded: ownTable,
      ...(separated ? { table: separateTable(separate) } : {}),
      ...(lazy ? { table: lazyTable(dir, file) } : {}),
    };
  };
  return { read, at };
}

/**
 * The tables' rows as the walk writes them (RFC 0213 § "Framework
 * constants"): each class `tabled` holds, at its path there, and each other
 * exported class `walkConstants` derives, less the `excluded` ones no Ruby
 * constant answers.
 */
export function splitKey(key: string): [string, string] {
  const at = key.lastIndexOf("::");
  if (at === -1) throw new globalThis.Error(`${key} is not a file::name key`);
  return [key.slice(0, at), key.slice(at + 2)];
}

export async function walkedClassPaths(
  dir: string,
  record: ConstantResidue,
  tabled: ReadonlyMap<string, string>,
): Promise<ClassPathEntry[]> {
  const rows = await walkConstants(dir);
  const answered = await rubyAnswered(dir);
  for (const [key, fqn] of rows) if (answered(key, fqn)) rows.delete(key);
  for (const [key, fqn] of tabled) rows.set(key, fqn);
  for (const key of record.excluded) rows.delete(key);
  for (const [key, fqn] of Object.entries(record.kept ?? {})) rows.set(key, fqn);
  return placeRows(dir, rows);
}

async function placeRows(
  dir: string,
  rows: ReadonlyMap<string, string>,
): Promise<ClassPathEntry[]> {
  const place = await placement(dir);
  const entries: ClassPathEntry[] = [];
  for (const [key, fqn] of rows) {
    const [file, tsName] = splitKey(key);
    const placed = place.at(file);
    if (placed === null || !existsSync(path.join(packageDirPath(dir), "lib", file))) continue;
    const source = await place.read(file);
    if (isExported(source, tsName.split(".")[0])) entries.push({ file, tsName, fqn, ...placed });
    else if (isSelfNamespace(source, file, tsName)) {
      entries.push({ file, tsName, fqn, namespace: true, ...(placed.table ? placed : {}) });
    }
  }
  return entries;
}

/**
 * The rows `sources` seat, a package's tables and seat blocks: the Ruby path of
 * each `<file>::<name>` key. A row that names no member of a namespace import is
 * that file's own namespace object, under the constant the file names.
 */
export function tableRows(sources: readonly { file: string; text: string }[]): Map<string, string> {
  const rows = new Map<string, string>();
  for (const { file: self, text } of sources) {
    const modules = new Map<string, string>();
    for (const m of text.matchAll(/^import \* as (\w+) from "(\.{1,2}\/[^"]+)\.js";/gm)) {
      modules.set(m[1], path.join(path.dirname(self), `${m[2]}.ts`));
    }
    for (const [, binding, member, fqn] of text.matchAll(
      /\[\s*\(\) => (\w+),\s*(?:"([\w.]+)"|null),\s*"([^"]+)",?\s*\]/g,
    )) {
      const module = modules.get(binding);
      const tsName =
        module === undefined
          ? [binding, member].filter(Boolean).join(".")
          : (member ?? fileConstant(path.basename(module, ".ts")));
      rows.set(`${module ?? self}::${tsName}`, fqn);
    }
  }
  return rows;
}

async function tabledRows(dir: string): Promise<Map<string, string>> {
  const lib = path.join(packageDirPath(dir), "lib");
  const seated = SEATED_PACKAGES.has(dir);
  const sources: { file: string; text: string }[] = [];
  for (const file of await fs.readdir(lib, { recursive: seated })) {
    if (!CONSTANT_TABLE.test(file) && !(seated && file.endsWith(".ts"))) continue;
    const text = await fs.readFile(path.join(lib, file), "utf8");
    if (text.includes(SEAT_MARKER)) sources.push({ file, text });
  }
  return tableRows(sources);
}

/**
 * The classes and modules a workspace dependency of `dir` defines: one this
 * package's Ruby reopens (`class FormBuilder` in actiontext's
 * `tag_helper.rb:92`) is seated by the package that defines it, not here.
 */
async function dependencyDefinitions(dir: string, ruby: Manifest): Promise<Set<string>> {
  const deps = await workspaceDependencies(dir);
  const out = new Set<string>();
  for (const [pkg, rubyPkg] of Object.entries(ruby.packages)) {
    if (!deps.has(PACKAGE_DIR_OVERRIDES[pkg] ?? pkg)) continue;
    for (const kind of ["classes", "modules"] as const) {
      for (const fqn of Object.keys(rubyPkg[kind] ?? {})) out.add(fqn);
    }
  }
  const held = new Set(Object.keys(ruby.packages).map((pkg) => PACKAGE_DIR_OVERRIDES[pkg] ?? pkg));
  for (const dep of deps) {
    if (held.has(dep)) continue;
    for (const fqn of await tabledPaths(path.join(packageDirPath(dep), "lib"))) out.add(fqn);
  }
  return out;
}

async function workspaceDependencies(dir: string): Promise<Set<string>> {
  const manifest = JSON.parse(
    await fs.readFile(path.join(packageDirPath(dir), "package.json"), "utf8"),
  ) as { dependencies?: Record<string, string> };
  return new Set(
    Object.keys(manifest.dependencies ?? {})
      .filter((name) => name.startsWith("@blazetrails/"))
      .map((name) => name.slice("@blazetrails/".length)),
  );
}

/** True when a workspace dependency of `dir` seats `fqn` from the same `file`, so `dir`'s copy shadows it. */
async function shadowsDependency(dir: string, file: string, fqn: string): Promise<boolean> {
  for (const dep of await workspaceDependencies(dir)) {
    for (const [key, seated] of await tabledRows(dep)) {
      if (seated === fqn && splitKey(key)[0] === file) return true;
    }
  }
  return false;
}

/**
 * Every path a package's committed constant tables name, and each module
 * enclosing one. A scoped run extracts only the package's own Ruby, so this is
 * how it learns what a dependency defines.
 */
export async function tabledPaths(lib: string): Promise<Set<string>> {
  const out = new Set<string>();
  for (const file of await fs.readdir(lib).catch(() => [] as string[])) {
    if (!/^constants\..*generated\.ts$/.test(file)) continue;
    const source = await fs.readFile(path.join(lib, file), "utf8");
    for (const [, fqn] of source.matchAll(/"([A-Z]\w*(?:::\w+)+)"/g)) {
      const parts = fqn.split("::");
      for (let i = 1; i <= parts.length; i++) out.add(parts.slice(0, i).join("::"));
    }
  }
  return out;
}

async function skeletonFile(
  srcRoot: string,
  subDir: string,
  pkg: string,
  rubyFile: string,
  name: string,
): Promise<string> {
  const tsFile = rubyFileToTs(rubyFile, pkg);
  const entry = libEntryFilesManifest()[pkg];
  if (entry === undefined || path.basename(entry) !== rubyFile) return tsFile;
  const source = await fs
    .readFile(path.join(srcRoot, subDir, "namespaces.ts"), "utf8")
    .catch(() => null);
  return source !== null && isExported(source, name) ? "namespaces.ts" : tsFile;
}

export async function collectClassPaths(only?: string): Promise<Map<string, ClassPathEntry[]>> {
  const onlyDir = only === undefined ? undefined : (PACKAGE_DIR_OVERRIDES[only] ?? only);
  const ruby = await readJson<Manifest>("rails-api.json");
  const ts = await readJson<Manifest>("ts-api.json");
  const byDir = new Map<string, ClassPathEntry[]>();
  unexported.length = 0;
  unexportedModules.length = 0;

  for (const [pkg, rubyPkg] of Object.entries(ruby.packages)) {
    const dir = PACKAGE_DIR_OVERRIDES[pkg] ?? pkg;
    const tsPkg = ts.packages[pkg] ?? (onlyDir === undefined ? undefined : ts.depPackages?.[pkg]);
    if (!tsPkg || SKIPPED.has(pkg) || (onlyDir !== undefined && dir !== onlyDir)) continue;
    const srcRoot = path.join(packageDirPath(dir), "lib");
    const subDir = path.relative(srcRoot, packageSrcDir(pkg));
    const reopenedFrom = await dependencyDefinitions(dir, ruby);

    const paired = new Map<string, ClassPathEntry>();
    const modules = new Set<string>();
    const fallbackModules = new Set<string>();
    const ambiguous = new Map<string, string[]>();
    for (const kind of ["classes", "modules"] as const) {
      const tsByFileName = new Map<string, ClassInfo>();
      const tsByLowerFileName = new Map<string, ClassInfo>();
      const tsKinds = kind === "modules" ? (["modules", "classes"] as const) : ([kind] as const);
      for (const cls of tsKinds.flatMap((k) => Object.values(tsPkg[k] ?? {}))) {
        if (cls.conditionalSeat) continue;
        if (cls.file) tsByFileName.set(`${cls.file}::${cls.name}`, cls);
        if (cls.file) tsByLowerFileName.set(`${cls.file}::${cls.name}`.toLowerCase(), cls);
      }
      for (const [fqn, info] of Object.entries(rubyPkg[kind] ?? {})) {
        if (!info.file || isRubyOnlyClass(fqn)) continue;
        if (reopenedFrom.has(fqn)) continue;
        const short = fqn.split("::").at(-1)!;
        const tsFile = rubyFileToTs(info.file, pkg);
        if (isSourceUnported(info.file, pkg) && !tsByFileName.has(`${tsFile}::${short}`)) continue;
        const rubyPath = renameTokens(fqn);
        const rubyShort = rubyPath.split("::").at(-1)!;
        const prefixed = `${tsFile}::${fqn.split("::").at(-2)}${short}`.toLowerCase();
        let tsCls: { file?: string; name: string } | undefined =
          (kind === "modules" ? tsByFileName.get(`${tsFile}::${short}`) : undefined) ??
          (kind === "classes" ? tsByLowerFileName.get(prefixed) : undefined) ??
          resolveTsClassForRuby(short, tsFile, tsByFileName);
        const barrel = `${path.dirname(tsFile)}.ts`;
        if (
          tsCls === undefined &&
          kind === "modules" &&
          fileConstant(path.basename(barrel, ".ts")) === rubyShort &&
          tsByFileName.get(`${barrel}::${rubyShort}`)?.name === rubyShort
        ) {
          tsCls = { file: barrel, name: rubyShort };
        }
        const fallback = tsCls === undefined && kind === "modules";
        if (fallback)
          tsCls = {
            file: await skeletonFile(srcRoot, subDir, pkg, info.file, rubyShort),
            name: rubyShort,
          };
        if (!tsCls?.file || rubyPath === tsCls.name) continue;
        if (kind === "modules" && tsCls.name !== rubyShort) continue;
        const file = path.join(subDir, tsCls.file);
        const key = `${file}::${tsCls.name}`;
        if (fallback) fallbackModules.add(key);
        if (paired.has(key) && paired.get(key)!.fqn !== rubyPath) {
          ambiguous.set(key, [...(ambiguous.get(key) ?? [paired.get(key)!.fqn]), rubyPath]);
        }
        paired.set(key, { file, tsName: tsCls.name, fqn: rubyPath });
        if (kind === "modules") modules.add(key);
      }
    }

    for (const [extDir, key, fqn] of [...GEM_EXT_CLASSES, ...HOSTED_CLASSES]) {
      if (extDir !== dir) continue;
      const [file, tsName] = splitKey(key);
      paired.set(key, { file, tsName, fqn });
    }
    const place = await placement(dir);
    const entries = byDir.get(dir) ?? [];
    const byFqn = new Map([...paired.values()].map((e) => [`${e.file}::${e.fqn}`, e]));
    const read = place.read;
    const tsPath = async (entry: ClassPathEntry): Promise<string | null> => {
      const source = await read(entry.file);
      if (isExported(source, entry.tsName)) return entry.tsName;
      if (entry.tsName === "ClassMethods") {
        const owner = byFqn.get(`${entry.file}::${entry.fqn.split("::").slice(0, -1).join("::")}`);
        const ownerPath = owner ? await tsPath(owner) : null;
        const host = ownerPath?.split(".").at(-1);
        if (host && new RegExp(`^${host}\\.classMethods\\(`, "m").test(source)) {
          return `${ownerPath}.ClassMethods`;
        }
      }
      const member = new RegExp(
        `^\\s*(?:public\\s+)?static\\s+(?:override\\s+)?(?:readonly\\s+)?${entry.tsName}\\b|^\\s+export\\s+(?:class|namespace)\\s+${entry.tsName}\\b`,
        "m",
      ).exec(source);
      if (!member) return null;
      const owner = byFqn.get(`${entry.file}::${entry.fqn.split("::").slice(0, -1).join("::")}`);
      const enclosing = [
        ...source.slice(0, member.index).matchAll(/^export\s+(?:abstract\s+)?class\s+(\w+)/gm),
      ].at(-1)?.[1];
      const ownerPath = owner
        ? await tsPath(owner)
        : (enclosingNamespaces(source, member.index + member[0].search(/\S/)) ?? enclosing ?? null);
      return ownerPath === null ? null : `${ownerPath}.${entry.tsName}`;
    };
    for (const [key, candidate] of paired) {
      let entry = candidate;
      const placed = place.at(entry.file, !fallbackModules.has(key));
      if (placed === null) continue;
      if (ambiguous.has(key)) {
        const seated = seatedFqn(await read(entry.file), entry.tsName, ambiguous.get(key)!);
        if (seated === undefined) {
          const nested = await Promise.all(
            ambiguous.get(key)!.map((fqn) => tsPath({ ...entry, fqn })),
          );
          const namespaced = new RegExp(`^\\s+export\\s+namespace\\s+${entry.tsName}\\b`, "m");
          if (namespaced.test(await read(entry.file))) {
            const rows = nestedRows(ambiguous.get(key)!, nested);
            if (rows.length > 0) {
              entries.push(...rows.map((row) => ({ ...entry, ...row, ...placed })));
              continue;
            }
          }
          ambiguousUnseated.add(`${dir}/${entry.file}::${entry.tsName}`);
          continue;
        }
        entry = { ...entry, fqn: seated };
      }
      const source = await read(entry.file);
      const reached = await tsPath(entry);
      if (reached !== null) {
        entries.push({ ...entry, tsName: reached, ...placed });
      } else if (modules.has(key) && isSelfNamespace(source, entry.file, entry.tsName)) {
        entries.push({ ...entry, namespace: true, ...(placed.table ? placed : {}) });
      } else if (fallbackModules.has(key)) continue;
      else if (modules.has(key)) {
        unexportedModules.push(`${dir}/lib/${entry.file}: ${entry.tsName} (${entry.fqn})`);
      } else unexported.push(`${dir}/lib/${entry.file}: ${entry.tsName} (${entry.fqn})`);
    }
    for (const entry of entries) entry.fqn = entry.fqn.replace(...ISOLATED_NAMESPACE);
    byDir.set(dir, entries);
  }
  return byDir;
}

/** A table imported by a module besides the entry (thor's `command.ts`) must not load the entry itself. */
const ENTRY_FIRST = new Set(["i18n", "solid-queue"]);

/**
 * `entry` is the package entry an `ENTRY_FIRST` table imports first: entered at
 * the table, the entry's own order still runs, so no `extends` meets a class in TDZ.
 */
export function renderClassPaths(entries: readonly ClassPathEntry[], entry?: string): string {
  const sorted = [...entries].sort((a, b) => a.fqn.localeCompare(b.fqn));
  const files = [...new Set(sorted.map((e) => e.file))].sort();
  const alias = new Map<string, string>();
  const imports = files.map((file, i) => {
    const ns = `m${i}`;
    alias.set(file, ns);
    return `import * as ${ns} from "./${file.replace(/\.ts$/, ".js")}";`;
  });
  return [
    'import { defineConstants } from "@blazetrails/ruby-compat/classpath";',
    ...(entry === undefined ? [] : [`import "./${entry}";`]),
    ...imports,
    "",
    "defineConstants([",
    ...sorted.map(
      (e) =>
        `  [() => ${alias.get(e.file)}, ${e.namespace ? "null" : JSON.stringify(e.tsName)}, ${JSON.stringify(e.fqn)}],`,
    ),
    "]);",
    "",
  ].join("\n");
}

/** The seat block `file` ends with: its rows, read from its own bindings. */
export function renderSeatBlock(
  entries: readonly ClassPathEntry[],
  source: string,
  file: string,
): string {
  const self = new RegExp(
    `^import\\s+\\*\\s+as\\s+(\\w+)\\s+from\\s+"\\./${path.basename(file, ".ts")}\\.js"`,
    "m",
  ).exec(source)?.[1];
  const rows = [...entries]
    .sort((a, b) => a.fqn.localeCompare(b.fqn))
    .map((e) => {
      const [head, ...rest] = e.tsName.split(".");
      if (e.namespace && self === undefined) {
        throw new globalThis.Error(`${file}: ${e.fqn} is a namespace row with no self-import`);
      }
      const binding = e.namespace ? self : head;
      const name = e.namespace || rest.length === 0 ? "null" : JSON.stringify(rest.join("."));
      return `  [() => ${binding}, ${name}, ${JSON.stringify(e.fqn)}],`;
    });
  return [SEAT_MARKER, "defineConstants([", ...rows, "]);", ""].join("\n");
}

/** `source` with its seat block replaced by `block`, or removed where `block` is empty. */
export function withSeatBlock(source: string, block: string): string {
  const at = source.indexOf(SEAT_MARKER);
  const body = (at === -1 ? source : source.slice(0, at)).trimEnd();
  return block === "" ? `${body}\n` : `${body}\n\n${block}`;
}

/** Writes (or, under `check`, verifies) each seated package's per-module seat blocks. */
export async function writeSeatBlocks(
  srcRoot: string,
  entries: readonly ClassPathEntry[],
  check: boolean,
  stale: string[],
): Promise<boolean> {
  let wrote = false;
  const byFile = new Map<string, ClassPathEntry[]>();
  for (const e of entries) byFile.set(e.file, [...(byFile.get(e.file) ?? []), e]);
  const files = new Set(byFile.keys());
  for (const file of await fs.readdir(srcRoot, { recursive: true })) {
    if (!file.endsWith(".ts") || CONSTANT_TABLE.test(file) || files.has(file)) {
      continue;
    }
    const source = await fs.readFile(path.join(srcRoot, file), "utf8");
    if (source.includes(SEAT_MARKER)) files.add(file);
  }
  for (const file of [...files].sort()) {
    const target = path.join(srcRoot, file);
    const current = await fs.readFile(target, "utf8");
    const rows = byFile.get(file) ?? [];
    const block = rows.length === 0 ? "" : renderSeatBlock(rows, current, file);
    const next = await prettier.format(withSeatBlock(current, block), {
      ...(await prettier.resolveConfig(target)),
      filepath: target,
    });
    if (current === next) continue;
    if (check) stale.push(path.relative(ROOT_DIR, target));
    else {
      await fs.writeFile(target, next);
      wrote = true;
    }
  }
  return wrote;
}

/**
 * Imports the package's built entry in a fresh `node`, as the entry-import TDZ
 * tests do, and reds on a generated path that disagrees with the one a
 * `const_set` or seat wrote.
 */
async function entryFile(cwd: string): Promise<string> {
  const pkg = JSON.parse(await fs.readFile(path.join(cwd, "package.json"), "utf8")) as {
    main?: string;
    exports?: Record<string, unknown>;
  };
  const dot = pkg.exports?.["."];
  const entry =
    typeof dot === "string"
      ? dot
      : ((dot as { default?: string } | undefined)?.default ?? pkg.main!);
  return `./${entry.replace(/^\.\//, "")}`;
}

async function checkSeatedPaths(
  dir: string,
  paths: readonly (string | readonly [string, string, string])[],
  requires: readonly string[] = [],
): Promise<string[]> {
  const errors: string[] = [];
  const cwd = packageDirPath(dir);
  const distDir = path.dirname(await entryFile(cwd));
  const loaderRoot = parityConfig.packages.find((p) => p.name === dir)?.loaderRoot;
  const rows = await Promise.all(
    paths.map(async (p) => {
      if (typeof p === "string") return [p, null, null];
      const binding = p[2].split(".")[0];
      const source = await fs.readFile(path.join(cwd, "lib", p[1]), "utf8");
      return isGuardedExport(source, binding)
        ? [p[0], `${distDir}/${p[1].replace(/\.ts$/, ".js")}`, binding]
        : [p[0], null, null];
    }),
  );
  const script = [
    `await import(${JSON.stringify(await entryFile(cwd))});`,
    ...requires.map((file) => `await import(${JSON.stringify(file)});`),
    'const { classPathMismatches, constGet } = await import("@blazetrails/ruby-compat");',
    ...(loaderRoot !== undefined
      ? [
          'const { Loader } = await import("@blazetrails/zeitwerk");',
          "const loader = new Loader();",
          `await loader.pushDir(${JSON.stringify(path.join(cwd, distDir, loaderRoot))});`,
          "await loader.setup();",
          "await loader.eagerLoad();",
        ]
      : []),
    `for (const [p, file, binding] of ${JSON.stringify(rows)}) {`,
    "  try { constGet(Object, p); } catch (e) {",
    "    if (file !== null && binding !== null && (await import(file))[binding] === undefined) continue;",
    '    const at = p.lastIndexOf("::"), owner = at > 0 ? constGet(Object, p.slice(0, at)) : {};',
    "    if (Object.hasOwn(owner, p.slice(at + 2)) && owner[p.slice(at + 2)] === undefined) continue;",
    "    console.error(`${p}: constGet raised ${e}`); process.exitCode = 1;",
    "  }",
    "}",
    "console.log(JSON.stringify(classPathMismatches()));",
  ].join("\n");
  const { stdout } = await runNode(["--input-type=module", "-e", script], { cwd }).catch(
    (e: { stdout: string; stderr: string }) => {
      errors.push(`${dir}: ${e.stderr.trim()}`);
      return e;
    },
  );
  const entry = await entryFile(cwd);
  const table = `${path.dirname(entry)}/constants.generated.js`;
  const hasTable = await fs.access(path.join(cwd, table)).then(
    () => true,
    () => false,
  );
  if (hasTable) {
    await runNode(["--input-type=module", "-e", `await import(${JSON.stringify(table)});`], {
      cwd,
    }).catch((e: { stderr: string }) => errors.push(`${dir}: ${e.stderr.trim()}`));
  }
  for (const [seated, generated] of JSON.parse(stdout || "[]") as [string, string][]) {
    errors.push(`${dir}: seated ${seated}, generated ${generated}`);
  }
  return errors;
}

/** `work` over `items`, at most `os.availableParallelism()` at once, answered in `items`' order. */
async function inPool<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: Promise<R>[] = [];
  const running = new Set<Promise<unknown>>();
  for (const item of items) {
    if (running.size >= os.availableParallelism()) await Promise.race(running);
    const done = work(item);
    results.push(done);
    const slot: Promise<unknown> = done.then(
      () => running.delete(slot),
      () => running.delete(slot),
    );
    running.add(slot);
  }
  return Promise.all(results);
}

/**
 * ruby-compat's core classes, which have no Rails counterpart in
 * `rails-api.json`: each row is `[path, file, binding, MRI site]`, the site
 * the `Init_*` `rb_define_class` (or `boot_defclass`) call that names the
 * class, relative to `vendor/ruby/<version>/`. `file` is null for a JS
 * global standing in for the class.
 */
export const CORE_CLASSES: readonly [string, string | null, string, string][] = [
  ["ArgumentError", "argument-error.ts", "ArgumentError", "error.c:3323"],
  ["Array", null, "Array", "array.c:8605"],
  ["Data", "struct.ts", "Data", "struct.c:2215"],
  ["EOFError", "eof-error.ts", "EOFError", "io.c:15343"],
  ["EncodingError", "encoding-error.ts", "EncodingError", "error.c:3371"],
  ["Errno", "errno.ts", "Errno", "error.c:3385"],
  ["Exception", "exception.ts", "Exception", "error.c:3294"],
  ["FiberError", "fiber-error.ts", "FiberError", "cont.c:3532"],
  ["FloatDomainError", "float-domain-error.ts", "FloatDomainError", "numeric.c:6155"],
  ["FrozenError", "frozen-error.ts", "FrozenError", "error.c:3366"],
  ["Hash", "hash.ts", "Hash", "hash.c:7182"],
  ["IO", "io.ts", "IO", "io.c:15371"],
  ["IOError", "io-error.ts", "IOError", "io.c:15342"],
  ["IndexError", "index-error.ts", "IndexError", "error.c:3324"],
  ["Interrupt", "signal-exception.ts", "Interrupt", "error.c:3319"],
  ["KeyError", "key-error.ts", "KeyError", "error.c:3325"],
  ["LoadError", "load-error.ts", "LoadError", "error.c:3342"],
  ["LocalJumpError", "local-jump-error.ts", "LocalJumpError", "proc.c:4326"],
  ["NameError", "name-error.ts", "NameError", "error.c:3348"],
  ["NoMethodError", "no-method-error.ts", "NoMethodError", "error.c:3360"],
  ["NotImplementedError", "not-implemented-error.ts", "NotImplementedError", "error.c:3346"],
  ["Object", null, "Object", "class.c:894"],
  ["Racc::ParseError", "racc/parser.ts", "ParseError", "racc/v1.8.1/lib/racc/parser.rb:16"],
  ["Racc::Parser", "racc/parser.ts", "Parser", "racc/v1.8.1/lib/racc/parser.rb:184"],
  ["Range", "range.ts", "Range", "range.c:2636"],
  ["RangeError", "range-error.ts", "RangeError", "error.c:3329"],
  ["Rational", "rational.ts", "Rational", "rational.c:2759"],
  ["Regexp", null, "RegExp", "re.c:4752"],
  ["RuntimeError", "runtime-error.ts", "RuntimeError", "error.c:3365"],
  ["SignalException", "signal-exception.ts", "SignalException", "error.c:3318"],
  ["StandardError", "standard-error.ts", "StandardError", "error.c:3321"],
  ["StopIteration", "stop-iteration.ts", "StopIteration", "enumerator.c:4578"],
  ["Struct", "struct.ts", "Struct", "struct.c:2176"],
  ["SystemCallError", "errno.ts", "SystemCallError", "error.c:3380"],
  ["ThreadError", "thread-error.ts", "ThreadError", "thread.c:5451"],
  ["TypeError", "type-error.ts", "TypeError", "error.c:3322"],
  ["ZeroDivisionError", "rational.ts", "ZeroDivisionError", "numeric.c:6154"],
];

/**
 * MRI core classes another package ports, credited as `CORE_CLASSES` credits
 * ruby-compat's: each row is `[package dir, key, MRI site]`, the key the
 * walk's `file::tsName`.
 */
export const PACKAGE_CORE_CLASSES: readonly [string, string, string][] = [
  ["activesupport", "core-ext/object/json.ts::Symbol", "string.c:12290"],
  ["date", "time.ts::Time", "time.c:5832"],
];

/**
 * Gem classes and modules defined in a C extension, which `rails-api.json`
 * (read from the gem's `.rb` files) cannot name: each row is
 * `[package dir, key, Ruby path, vendored site]`, the key the walk's
 * `file::tsName` and the site relative to `vendor/`.
 */
export const GEM_EXT_CLASSES: readonly [string, string, string, string][] = [
  [
    "libxml",
    "parser/context.ts::Context",
    "LibXML::XML::Parser::Context",
    "libxml-ruby/6.0.0/ext/libxml/ruby_xml_parser_context.c:965",
  ],
  ["sqlite3", "backup.ts::Backup", "SQLite3::Backup", "sqlite3/v2.9.4/ext/sqlite3/backup.c:180"],
  ["sqlite3", "statement.ts::Blob", "SQLite3::Blob", "sqlite3/v2.9.4/ext/sqlite3/sqlite3.c:187"],
  [
    "msgpack",
    "extension-value.ts::ExtensionValue",
    "MessagePack::ExtensionValue",
    "msgpack/v1.8.0/ext/msgpack/extension_value_class.c:33",
  ],
  [
    "msgpack",
    "unpacker.ts::TypeError",
    "MessagePack::TypeError",
    "msgpack/v1.8.0/ext/msgpack/unpacker_class.c:404",
  ],
  [
    "msgpack",
    "unpacker.ts::UnpackError",
    "MessagePack::UnpackError",
    "msgpack/v1.8.0/ext/msgpack/unpacker_class.c:408",
  ],
  [
    "msgpack",
    "unpacker.ts::MalformedFormatError",
    "MessagePack::MalformedFormatError",
    "msgpack/v1.8.0/ext/msgpack/unpacker_class.c:410",
  ],
  [
    "msgpack",
    "unpacker.ts::StackError",
    "MessagePack::StackError",
    "msgpack/v1.8.0/ext/msgpack/unpacker_class.c:412",
  ],
  [
    "msgpack",
    "unpacker.ts::UnexpectedTypeError",
    "MessagePack::UnexpectedTypeError",
    "msgpack/v1.8.0/ext/msgpack/unpacker_class.c:414",
  ],
  [
    "msgpack",
    "unpacker.ts::UnknownExtTypeError",
    "MessagePack::UnknownExtTypeError",
    "msgpack/v1.8.0/ext/msgpack/unpacker_class.c:417",
  ],
];

/**
 * Classes another gem defines that a package hosts, which the per-package
 * pairing cannot reach: each row is `[package dir, key, Ruby path, vendored
 * site]`, the key the walk's `file::tsName` and the site relative to
 * `vendor/`. trailties hosts each framework's `railtie.rb`.
 */
export const HOSTED_CLASSES: readonly [string, string, string, string][] = [
  [
    "trailties",
    "trailties/action-controller.ts::Trailtie",
    "ActionController::Railtie",
    "rails/v8.1.4.1/actionpack/lib/action_controller/railtie.rb:13",
  ],
  [
    "trailties",
    "trailties/action-dispatch.ts::Trailtie",
    "ActionDispatch::Railtie",
    "rails/v8.1.4.1/actionpack/lib/action_dispatch/railtie.rb:12",
  ],
  [
    "trailties",
    "trailties/action-mailer.ts::Trailtie",
    "ActionMailer::Railtie",
    "rails/v8.1.4.1/actionmailer/lib/action_mailer/railtie.rb:9",
  ],
  [
    "trailties",
    "trailties/action-view.ts::Trailtie",
    "ActionView::Railtie",
    "rails/v8.1.4.1/actionview/lib/action_view/railtie.rb:8",
  ],
  [
    "trailties",
    "trailties/active-job.ts::Trailtie",
    "ActiveJob::Railtie",
    "rails/v8.1.4.1/activejob/lib/active_job/railtie.rb:9",
  ],
  [
    "trailties",
    "trailties/active-model.ts::Trailtie",
    "ActiveModel::Railtie",
    "rails/v8.1.4.1/activemodel/lib/active_model/railtie.rb:7",
  ],
  [
    "trailties",
    "trailties/active-record.ts::Trailtie",
    "ActiveRecord::Railtie",
    "rails/v8.1.4.1/activerecord/lib/active_record/railtie.rb:16",
  ],
  [
    "trailties",
    "trailties/active-support.ts::Trailtie",
    "ActiveSupport::Railtie",
    "rails/v8.1.4.1/activesupport/lib/active_support/railtie.rb:7",
  ],
  [
    "trailties",
    "trailties/global-id.ts::Trailtie",
    "GlobalID::Railtie",
    "globalid/v1.3.0/lib/global_id/railtie.rb:12",
  ],
  [
    "trailties",
    "trailties/i18n.ts::Trailtie",
    "I18n::Railtie",
    "rails/v8.1.4.1/activesupport/lib/active_support/i18n_railtie.rb:10",
  ],
];

/** Reds a `HOSTED_CLASSES` row whose vendored site does not define its class in its module. */
async function checkHostedSites(): Promise<string[]> {
  const bad: string[] = [];
  for (const [, , fqn, site] of HOSTED_CLASSES) {
    const [file, line] = site.split(":");
    const source = await fs.readFile(path.join(ROOT_DIR, "vendor", file), "utf8").catch(() => null);
    const [owner, short] = fqn.split("::");
    const lines = source?.split("\n") ?? [];
    if (
      !lines[Number(line) - 1]?.includes(`class ${short} `) ||
      !lines
        .slice(0, Number(line) - 1)
        .some((l) => l === `module ${owner}` || l === `class ${owner}`)
    ) {
      bad.push(`${fqn} ${site}`);
    }
  }
  return bad;
}

/** Reds a `GEM_EXT_CLASSES` row whose vendored site does not name its constant. */
async function checkGemExtSites(): Promise<string[]> {
  const bad: string[] = [];
  for (const [, , fqn, site] of GEM_EXT_CLASSES) {
    const [file, line] = site.split(":");
    const source = await fs.readFile(path.join(ROOT_DIR, "vendor", file), "utf8").catch(() => null);
    const short = fqn.split("::").at(-1)!;
    if (!source?.split("\n")[Number(line) - 1]?.includes(`"${short}"`)) bad.push(`${fqn} ${site}`);
  }
  return bad;
}

/** Reds a `CORE_CLASSES` or `PACKAGE_CORE_CLASSES` row whose MRI site does not name its class. */
async function checkCoreSites(): Promise<string[]> {
  const ruby = path.join(ROOT_DIR, "vendor/ruby/v3.3.11");
  const bad: string[] = [];
  const rows = [
    ...CORE_CLASSES.map(([fqn, , , site]) => [fqn, site]),
    ...PACKAGE_CORE_CLASSES.map(([, key, site]) => [key.split("::").at(-1)!, site]),
  ];
  for (const [fqn, site] of rows) {
    const [file, line] = site.split(":");
    const gem = file.endsWith(".rb");
    const root = gem ? path.join(ROOT_DIR, "vendor") : ruby;
    const source = await fs.readFile(path.join(root, file), "utf8").catch(() => null);
    if (source === null) {
      bad.push(`${fqn} ${site} (unreadable)`);
      continue;
    }
    const needle = gem ? `class ${fqn.split("::").at(-1)}` : `"${fqn}"`;
    if (!source.split("\n")[Number(line) - 1]?.includes(needle)) bad.push(`${fqn} ${site}`);
  }
  return bad;
}

/**
 * Each `CORE_CLASSES` row's seat, `classpaths.set(binding, { path, permanent })`,
 * the `Init_*` `rb_define_class` the module mirrors: written in the class's own
 * module, or `classpath.ts` for a JS global, so any entry point that loads the
 * class seats its path.
 */
export function coreClassSeats(): Map<string, string[]> {
  const seats = new Map<string, string[]>();
  for (const [fqn, file, binding] of CORE_CLASSES) {
    const target = file ?? "classpath.ts";
    seats.set(target, [
      ...(seats.get(target) ?? []),
      `classpaths.set(${binding}, { path: ${JSON.stringify(fqn)}, permanent: true });`,
    ]);
  }
  return seats;
}

/**
 * `set_syserr` (`vendor/ruby/v3.3.11/error.c:2706-2711`) classes, which
 * `errno.ts` seats in one loop, so no `CORE_CLASSES` seat line names them:
 * `[path, file, binding]`, checked by {@link checkCoreSeatsAlone}.
 */
const SYSERR_SAMPLES: readonly [string, string, string][] = [
  ["Errno::ENOENT", "errno.ts", "Errno.ENOENT"],
];

/**
 * Imports each core class's module alone, in a fresh `node` with no barrel,
 * and reds a class whose `rbModName` is not its path: a seat reachable only
 * through the package entry.
 */
async function checkCoreSeatsAlone(): Promise<string[]> {
  const cwd = path.join(ROOT_DIR, "packages/ruby-compat");
  const rows = [...CORE_CLASSES, ...SYSERR_SAMPLES].flatMap(([fqn, file, binding]) =>
    file ? [[fqn, file, binding] as const] : [],
  );
  const checked = rows.map(async ([fqn, file, binding]) => {
    const script = [
      `const m = await import(${JSON.stringify(`./dist/${file.replace(/\.ts$/, ".js")}`)});`,
      'const { rbModName } = await import("./dist/object.js");',
      `console.log(rbModName(m.${binding}));`,
    ].join("\n");
    const { stdout } = await runNode(["--input-type=module", "-e", script], { cwd }).catch(
      (e: { stdout: string; stderr: string }) => ({ stdout: e.stderr }),
    );
    return stdout.trim() === fqn ? [] : [`${fqn} (${file}): ${stdout.trim()}`];
  });
  return (await Promise.all(checked)).flat();
}

/**
 * Imports each seat-block module of a `SEATED_PACKAGES` package alone, in a
 * fresh `node` with no barrel, and reds a row whose `rbModName` is not its
 * path, as {@link checkCoreSeatsAlone} does for ruby-compat.
 */
async function checkSeatsAlone(dir: string, entries: readonly ClassPathEntry[]): Promise<string[]> {
  const cwd = packageDirPath(dir);
  const byFile = new Map<string, ClassPathEntry[]>();
  for (const e of entries) byFile.set(e.file, [...(byFile.get(e.file) ?? []), e]);
  const bad: string[] = [];
  const queue = [...byFile];
  const worker = async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      const [file, rows] = next;
      const dist = (f: string) => `./dist/${f.replace(/\.ts$/, ".js")}`;
      const reads = rows.map((e) => [
        e.fqn,
        e.from === undefined ? null : dist(e.from),
        e.namespace ? [] : e.tsName.split(".").slice(e.from === undefined ? 0 : 1),
      ]);
      const script = [
        `const m = await import(${JSON.stringify(dist(file))});`,
        'const { rbModName } = await import("@blazetrails/ruby-compat");',
        `for (const [fqn, from, segs] of ${JSON.stringify(reads)}) {`,
        "  const o0 = from === null ? m : await import(from);",
        "  const name = rbModName(segs.reduce((o, s) => o[s], o0));",
        "  if (name !== fqn) console.log(`${fqn}: ${name}`);",
        "}",
      ].join("\n");
      const { stdout } = await runNode(["--input-type=module", "-e", script], { cwd }).catch(
        (e: { stdout: string; stderr: string }) => ({ stdout: e.stderr }),
      );
      for (const line of stdout.trim().split("\n").filter(Boolean)) bad.push(`${file}: ${line}`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return bad;
}

/** The per-file tables on disk, so one left with no paired classes is still visited. */
async function lazyTablesOnDisk(dir: string): Promise<string[]> {
  const files = await fs.readdir(path.join(packageDirPath(dir), "lib"));
  return files.filter(
    (file) =>
      /^constants\..+\.generated\.ts$/.test(file) &&
      file !== EXCLUDED_GENERATED &&
      file !== separateTable(SEPARATE_SUBPATH_ENTRIES[dir] ?? ""),
  );
}

/** A lazy file is outside the entry graph, so only its own import loads its table. */
async function lazyFilesMissingTable(dir: string, entries: ClassPathEntry[]): Promise<string[]> {
  const prefixes = [
    ...(LAZY_DIRS[dir] ?? []),
    ...(REEXPORTED_LAZY_DIRS[dir] ?? []),
    ...(SUBPATH_EXPORT_TABLES[dir] ?? []),
  ];
  if (prefixes.length === 0) return [];
  const missing = new Set<string>();
  for (const { file, table } of entries) {
    if (!table || !prefixes.some((prefix) => file.startsWith(prefix))) continue;
    const source = await fs.readFile(path.join(packageDirPath(dir), "lib", file), "utf8");
    if (!source.includes(`/${table.replace(/\.ts$/, ".js")}"`)) missing.add(file);
  }
  return [...missing];
}

/**
 * One package's record, `constant-residue.json` in its register directory:
 * the walked exports a table could seat but no Ruby constant answers, so no
 * table names them and `rbModName` gives them no path. A package with none has no file.
 */
export interface ConstantResidue {
  excluded: string[];
  /** Receipted `excluded` keys whose Ruby counterpart a bump removed: still seated at their derived path. */
  kept?: Record<string, string>;
}

export async function constantResidue(
  dir: string,
  entries: readonly ClassPathEntry[],
): Promise<ConstantResidue> {
  const walked = await walkConstants(dir);
  const paired = new Set(entries.map((e) => `${e.file}::${e.tsName}`));
  const place = await placement(dir);
  const answered = await rubyAnswered(dir);
  const excluded = [...walked.entries()]
    .filter(([key, fqn]) => !paired.has(key) && !answered(key, fqn))
    .filter(([key]) => place.at(splitKey(key)[0]) !== null)
    .map(([key]) => key)
    .sort();
  return { excluded };
}

const recordFile = (dir: string): string => constantResidueFile(dir, parityConfig.packages);

async function readRecordText(file: string): Promise<string | null> {
  return fs.readFile(path.join(ROOT_DIR, file), "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
}

async function readRecord(dir: string): Promise<ConstantResidue> {
  const text = await readRecordText(recordFile(dir));
  return text === null ? { excluded: [] } : (JSON.parse(text) as ConstantResidue);
}

function recordsOnDisk(): string[] {
  const homes = "{,packages/*/,examples/*/,examples/*/packages/*/}parity/constant-residue.json";
  const configured = Object.keys(DIR_TO_PACKAGES).map(recordFile);
  return [...new Set(globSync([homes, ...configured], { cwd: ROOT_DIR }))];
}

async function git(args: string[]): Promise<string | null> {
  return run("git", args, { cwd: ROOT_DIR }).then(
    ({ stdout }) => stdout,
    () => null,
  );
}

/**
 * The record at the fork point `resolveRevisions` names (the merge base with
 * `origin/main`, or `HEAD^1`/`HEAD^2`'s on a GitHub merge checkout, which
 * carries no `origin/main` ref), against which `excluded` only shrinks.
 */
let originRevs: ReturnType<typeof resolveRevisions> | undefined;

async function originRevisions(): Promise<{ fork: string }> {
  originRevs ??= resolveRevisions(git, "origin/main");
  const revs = await originRevs;
  if ("error" in revs) throw new Error(revs.error);
  return revs;
}

const CENTRAL_RECORD = "packages/parity/lib/api-compare/constant-residue.json";

/**
 * The record of each of `dirs` at `fork`: its own file, else its key in
 * the central record an older fork point has. A package with neither excluded nothing there.
 */
export async function baseRecords(
  fork: string,
  dirs: readonly string[],
  cwd: string = ROOT_DIR,
): Promise<Map<string, ConstantResidue>> {
  const { stdout } = await run(
    "git",
    ["ls-tree", "-z", fork, "--", CENTRAL_RECORD, ...dirs.map(recordFile)],
    { cwd, maxBuffer: 1 << 26 },
  );
  const rows = [...stdout.matchAll(/([0-9a-f]+)\t([^\0]+)\0/g)];
  const objects = rows.map(([, object]) => object);
  const texts = await readBlobs(objects, cwd);
  const byFile = new Map(rows.map(([, , file], i) => [file, JSON.parse(texts[i])]));
  const central = (byFile.get(CENTRAL_RECORD) ?? {}) as Record<string, ConstantResidue>;
  const records = new Map<string, ConstantResidue>();
  for (const dir of dirs) {
    const record = (byFile.get(recordFile(dir)) as ConstantResidue | undefined) ?? central[dir];
    if (record !== undefined) records.set(dir, record);
  }
  return records;
}

/**
 * A class excluded by its receipt: the JSDoc directly above its declaration
 * carries `@noRailsEquivalent PERMANENT` or `@noRailsEquivalent CONVERGEABLE <story-id>`.
 * An `excluded` key is a walked top-level class, so `tsName` is never dotted.
 */
export function isReceipted(source: string, tsName: string): boolean {
  const decl = new RegExp(
    `^export\\s+(?:(?:default\\s+)?(?:abstract\\s+)?class|const)\\s+${tsName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
    "m",
  ).exec(source);
  if (decl === null) return false;
  const jsdoc = /\/\*\*((?:(?!\*\/)[^])*)\*\/\s*$/.exec(source.slice(0, decl.index));
  return /@noRailsEquivalent\s+(?:PERMANENT\b|CONVERGEABLE\s+[a-z0-9][a-z0-9-]*)/.test(
    jsdoc?.[1] ?? "",
  );
}

async function readBlobs(objects: readonly string[], cwd: string = ROOT_DIR): Promise<string[]> {
  if (objects.length === 0) return [];
  const batch = run("git", ["cat-file", "--batch"], {
    cwd,
    encoding: "buffer",
    maxBuffer: 1 << 28,
  });
  batch.child.stdin!.end(`${objects.join("\n")}\n`);
  const { stdout } = await batch;
  const texts: string[] = [];
  for (let at = 0; at < stdout.length;) {
    const start = stdout.indexOf("\n", at) + 1;
    const end = start + Number(stdout.toString("utf8", at, start).trim().split(" ").at(-1));
    texts.push(stdout.toString("utf8", start, end));
    at = end + 1;
  }
  return texts;
}

let baseTables: Promise<Map<string, { file: string; text: string }[]>> | undefined;

function baseTableSources(): Promise<Map<string, { file: string; text: string }[]>> {
  baseTables ??= (async () => {
    const revs = await originRevisions();
    const libs = ["packages/*/lib/*.ts", "lib/*.ts"];
    const grep = ["grep", "-l", "defineConstants(", revs.fork, "--", ...libs];
    const { stdout: listing } = await run("git", grep, {
      cwd: ROOT_DIR,
      maxBuffer: 1 << 26,
    }).catch((e) => {
      if ((e as { code?: number }).code === 1) return { stdout: "" };
      throw e;
    });
    const objects = listing.split("\n").filter(Boolean);
    const byDir = new Map<string, { file: string; text: string }[]>();
    for (const [i, text] of (await readBlobs(objects)).entries()) {
      const at = /^(?:packages\/([^/]+)\/)?lib\/(.+)$/.exec(objects[i].slice(revs.fork.length + 1));
      const dir = at?.[1] ?? ROOT_PACKAGE_NAME;
      if (at === null || dir === undefined) continue;
      const files = byDir.get(dir) ?? [];
      files.push({ file: at[2], text });
      byDir.set(dir, files);
    }
    return byDir;
  })();
  return baseTables;
}

/**
 * A walked export no Ruby constant answers, kept in its table at its derived path because its
 * receipt says trails keeps the class: `rbModName` still answers its Ruby name.
 */
async function baseTablePaths(dir: string): Promise<Map<string, string>> {
  return tableRows((await baseTableSources()).get(dir) ?? []);
}

async function isReceiptedKey(dir: string, key: string): Promise<boolean> {
  const [file, tsName] = splitKey(key);
  const source = await fs
    .readFile(path.join(packageDirPath(dir), "lib", file), "utf8")
    .catch(() => "");
  return isReceipted(source, tsName);
}

function renamedKey(key: string): string {
  const [file, tsName] = splitKey(key);
  const renamed = file
    .split("/")
    .map((segment) => {
      const [stem, ...ext] = segment.split(".");
      return [Object.hasOwn(TOKEN_RENAMES, stem) ? TOKEN_RENAMES[stem] : stem, ...ext].join(".");
    })
    .join("/");
  return `${renamed}::${tsName}`;
}

/**
 * The Ruby classes defined at top level (`class DummyConfig`,
 * `railties/lib/rails/application/dummy_config.rb:3`). A TS class of the same
 * name needs no table row, since its JS name is already its Ruby path, so its
 * exclusion is not new surface.
 */
async function topLevelRubyConstants(dir: string): Promise<Set<string>> {
  const ruby = await readJson<Manifest>("rails-api.json").catch(() => null);
  const out = new Set<string>();
  for (const [pkg, rubyPkg] of Object.entries(ruby?.packages ?? {})) {
    if ((PACKAGE_DIR_OVERRIDES[pkg] ?? pkg) !== dir) continue;
    const srcRoot = path.join(packageDirPath(dir), "lib");
    const subDir = path.relative(srcRoot, packageSrcDir(pkg));
    for (const [fqn, info] of Object.entries(rubyPkg.classes ?? {})) {
      if (fqn.includes("::") || !info.file) continue;
      out.add(`${path.join(subDir, rubyFileToTs(info.file, pkg))}::${renameTokens(fqn)}`);
    }
  }
  return out;
}

/**
 * The walked exports Ruby answers that no table row seats: one named for a
 * top-level Ruby module, whose JS name is already its path (`Mime`; every
 * gem's, so `ActionView` reopened by `rails-html-sanitizer.rb:14`); one the
 * layout places at a module Ruby defines in another file and reopens here
 * (`module HelperMethods` in every `validations/*.rb`), or at a class a
 * workspace dependency defines and this package reopens (`class FormBuilder`,
 * `actiontext/app/helpers/action_text/tag_helper.rb:92`) or replaces at its own
 * path (devise-webauthn's `strategies/database_authenticatable.rb`, which shadows
 * devise's on the load path); and one the layout
 * misplaces in the file that defines or assigns it (`DidYouMean::Correctable`,
 * `did_you_mean/core_ext/name_error.rb:1-2`; `Thor::Correctable`, `thor/error.rb:2`).
 */
let constantNames: Promise<{ topLevel: Set<string>; known: Set<string> }> | undefined;

/** Every Ruby class and module `rails-api.json` names, and its top-level modules, renamed. */
function rubyConstantNames(): Promise<{ topLevel: Set<string>; known: Set<string> }> {
  constantNames ??= (async () => {
    const ruby = await readJson<Manifest>("rails-api.json").catch(() => null);
    const topLevel = new Set<string>();
    const known = new Set<string>();
    for (const rubyPkg of Object.values(ruby?.packages ?? {})) {
      for (const kind of ["classes", "modules"] as const) {
        for (const fqn of Object.keys(rubyPkg[kind] ?? {})) {
          known.add(renameTokens(fqn));
          if (kind === "modules" && !fqn.includes("::")) topLevel.add(renameTokens(fqn));
        }
      }
    }
    return { topLevel, known };
  })();
  return constantNames;
}

export async function rubyAnswered(dir: string): Promise<(key: string, fqn: string) => boolean> {
  const ruby = await readJson<Manifest>("rails-api.json").catch(() => null);
  const { topLevel, known } = await rubyConstantNames();
  const reopened = new Map<string, string>();
  const defined = new Set<string>();
  const assigned = new Set<string>();
  const redefined = new Set<string>();
  for (const [pkg, rubyPkg] of Object.entries(ruby?.packages ?? {})) {
    if ((PACKAGE_DIR_OVERRIDES[pkg] ?? pkg) !== dir) continue;
    const subDir = path.relative(path.join(packageDirPath(dir), "lib"), packageSrcDir(pkg));
    const tsFile = (rubyFile: string) => path.join(subDir, rubyFileToTs(rubyFile, pkg));
    const srcRoot = path.join(packageDirPath(dir), "lib");
    for (const [fqn, info] of Object.entries(rubyPkg.modules ?? {})) {
      if (!info.file) continue;
      const short = renameTokens(fqn).split("::").at(-1)!;
      const home = path.join(subDir, await skeletonFile(srcRoot, subDir, pkg, info.file, short));
      reopened.set(renameTokens(fqn), home);
      defined.add(`${home}::${short}`);
    }
    const reopenedFrom = await dependencyDefinitions(dir, ruby!);
    for (const [fqn, info] of Object.entries(rubyPkg.classes ?? {})) {
      if (!info.file || !fqn.includes("::") || !reopenedFrom.has(fqn)) continue;
      defined.add(`${tsFile(info.file)}::${renameTokens(fqn).split("::").at(-1)}`);
      const file = tsFile(info.file);
      if (await shadowsDependency(dir, file, renameTokens(fqn))) {
        redefined.add(`${file}::${renameTokens(fqn)}`);
      }
    }
    for (const [file, constants] of Object.entries(rubyPkg.fileConstants ?? {})) {
      for (const name of Object.keys(constants)) assigned.add(`${tsFile(file)}::${name}`);
    }
  }
  return (key, walkedFqn) => {
    const [file, tsName] = splitKey(key);
    const fqn = renameTokens(walkedFqn);
    if (fqn === tsName && topLevel.has(tsName)) return true;
    if (known.has(fqn)) {
      if (redefined.has(`${file}::${fqn}`)) return true;
      const home = reopened.get(fqn);
      return home !== undefined && home !== file;
    }
    return topLevel.has(tsName) || defined.has(key) || assigned.has(key);
  };
}

/**
 * The keys `record` adds to `excluded` over `base` with no receipt. A
 * package new to the record starts from an empty list.
 */
export async function unreceiptedExclusions(
  dir: string,
  record: ConstantResidue,
  base: ConstantResidue | undefined,
  warn: (line: string) => void = console.warn,
): Promise<string[]> {
  const before = new Set((base?.excluded ?? []).map(renamedKey));
  const topLevel = await topLevelRubyConstants(dir);
  const out: string[] = [];
  for (const key of record.excluded) {
    if (before.has(key)) continue;
    const [file, tsName] = splitKey(key);
    if (topLevel.has(key)) continue;
    if (PACKAGE_CORE_CLASSES.some(([d, k]) => d === dir && k === key)) continue;
    if (ambiguousUnseated.has(`${dir}/${key}`)) {
      warn(`${dir}: ${key} pairs with several Ruby classes and none is seated`);
      continue;
    }
    const source = await fs.readFile(path.join(packageDirPath(dir), "lib", file), "utf8");
    if (!isReceipted(source, tsName)) out.push(key);
  }
  return out;
}

/** The tables the walk writes, of each package that has one on disk. */
async function walkedTables(only?: string): Promise<Map<string, ClassPathEntry[]>> {
  const dir = only === undefined ? undefined : (PACKAGE_DIR_OVERRIDES[only] ?? only);
  const tables = new Map<string, ClassPathEntry[]>();
  for (const [name, units] of Object.entries(DIR_TO_PACKAGES)) {
    if (dir !== undefined && name !== dir) continue;
    if (!units.some((unit) => PACKAGES.includes(unit) && !SKIPPED.has(unit))) continue;
    const tabled = await tabledRows(name);
    if (tabled.size > 0) {
      tables.set(name, await walkedClassPaths(name, await readRecord(name), tabled));
    }
  }
  return tables;
}

const entryKey = (e: ClassPathEntry) =>
  JSON.stringify([e.file, e.tsName, e.fqn, !!e.excluded, e.table ?? null, !!e.namespace]);

/**
 * Adds the committed rows of the classes a bump-ledger `constant` row names.
 * The bump removed the Ruby class, so the manifest pairs its port with
 * nothing; the row holds the path the table at the fork point gives it, else the
 * one on disk (RFC 0191 § 3, rule 3), until the burn-down drops or receipts the class.
 */
async function holdLedgeredClasses(tables: Map<string, ClassPathEntry[]>): Promise<void> {
  const rows = [...(await loadLedgers()).values()].flat().filter((r) => r.kind === "constant");
  if (rows.length === 0) return;
  for (const [dir, entries] of tables) {
    const held = new Set(
      rows
        .filter((r) => (PACKAGE_DIR_OVERRIDES[r.package] ?? r.package) === dir)
        .map((r) => {
          const srcRoot = path.join(packageDirPath(dir), "lib");
          const subDir = path.relative(srcRoot, packageSrcDir(r.package));
          return `${path.join(subDir, rubyFileToTs(r.rubyFile, r.package))}::${r.rubyName}`;
        }),
    );
    if (held.size === 0) continue;
    const tabled = new Map([...(await tabledRows(dir)), ...(await baseTablePaths(dir))]);
    const walked = await walkedClassPaths(dir, await readRecord(dir), tabled);
    entries.push(...ledgeredClassEntries(held, entries, walked));
  }
}

/**
 * The walked entries a `constant` ledger row holds: `held` names each as
 * `<ts file>::<class>`, and one the manifest already pairs is left alone.
 */
export function ledgeredClassEntries(
  held: ReadonlySet<string>,
  paired: readonly ClassPathEntry[],
  walked: readonly ClassPathEntry[],
): ClassPathEntry[] {
  const seen = new Set(paired.map(entryKey));
  return walked.filter(
    (e) => held.has(`${e.from ?? e.file}::${e.tsName.split(".").at(-1)}`) && !seen.has(entryKey(e)),
  );
}

/**
 * The `kept` rows of a record: a row already recorded survives, but for a key
 * the base record excludes only when the base record keeps the same value; a
 * new one is taken from the base tables only when the base record did not
 * exclude it and the class is receipted.
 */
export async function keptResidue(
  excluded: readonly string[],
  prior: Readonly<Record<string, string>>,
  basePaths: ReadonlyMap<string, string>,
  baseExcluded: ReadonlySet<string>,
  baseKept: Readonly<Record<string, string>>,
  receipted: (key: string) => Promise<boolean>,
): Promise<Record<string, string>> {
  const kept: Record<string, string> = {};
  for (const key of excluded) {
    if (Object.hasOwn(prior, key)) {
      if (!baseExcluded.has(key) || baseKept[key] === prior[key]) kept[key] = prior[key];
    } else {
      const fqn = basePaths.get(key);
      if (fqn !== undefined && !baseExcluded.has(key) && (await receipted(key))) kept[key] = fqn;
    }
  }
  return kept;
}

/**
 * Writes (or, under `check`, verifies) the record of each package in `tables`,
 * the pairing's rows, and adds each `kept` class to those rows. A package with
 * nothing to record loses its file, and on an unscoped run so does one gone from `tables`.
 */
async function writeRecords(
  tables: Map<string, ClassPathEntry[]>,
  check: boolean,
  stale: string[],
  only?: string,
): Promise<Map<string, ConstantResidue>> {
  const work = [...tables].filter(([, entries]) => entries.length > 0);
  const { fork } = await originRevisions();
  const bases = await baseRecords(fork, [...tables.keys()]);
  const records = new Map<string, ConstantResidue>();
  const held = new Set<string>();
  await inPool(work, async ([dir, entries]) => {
    const file = recordFile(dir);
    try {
      const base = bases.get(dir);
      const prior = (await readRecord(dir)).kept ?? {};
      const record = await constantResidue(dir, entries);
      const kept = await keptResidue(
        record.excluded,
        prior,
        await baseTablePaths(dir),
        new Set(base?.excluded ?? []),
        base?.kept ?? {},
        (key) => isReceiptedKey(dir, key),
      );
      if (Object.keys(kept).length > 0) record.kept = kept;
      entries.push(...(await placeRows(dir, new Map(Object.entries(kept)))));
      records.set(dir, record);
      if (record.excluded.length > 0) {
        held.add(file);
        await writeRecord(file, record, check, stale);
      }
      for (const key of await unreceiptedExclusions(dir, record, base)) {
        console.error(
          `${dir}: ${key} is a new walked export with no Ruby counterpart: receipt it with @noRailsEquivalent, or remove it`,
        );
        process.exitCode = 1;
      }
    } catch (error) {
      held.add(file);
      console.error(`${dir}: ${error instanceof globalThis.Error ? error.message : error}`);
      process.exitCode = 1;
    }
  });
  const scope = new Set([...tables.keys()].map(recordFile));
  for (const file of recordsOnDisk()) {
    if (held.has(file) || (only !== undefined && !scope.has(file))) continue;
    if (check) stale.push(`${file} (nothing left to record)`);
    else await fs.rm(path.join(ROOT_DIR, file));
  }
  return records;
}

async function writeRecord(
  file: string,
  record: ConstantResidue,
  check: boolean,
  stale: string[],
): Promise<void> {
  const target = path.join(ROOT_DIR, file);
  const next = await prettier.format(JSON.stringify(record), {
    ...(await prettier.resolveConfig(target)),
    filepath: target,
  });
  if ((await readRecordText(file)) === next) return;
  if (check) return void stale.push(file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, next);
}

/**
 * The rows a `--walk` over the tables on disk would write differently from
 * `paired`: a stale table's, or one the walk places elsewhere or invents.
 */
export function walkDifferences(
  dir: string,
  paired: readonly ClassPathEntry[],
  walked: readonly ClassPathEntry[],
): string[] {
  const [want, got] = [paired, walked].map((entries) => new Set(entries.map(entryKey)));
  return [
    ...[...want].filter((row) => !got.has(row)).map((row) => `${dir}: walk misses ${row}`),
    ...[...got].filter((row) => !want.has(row)).map((row) => `${dir}: walk invents ${row}`),
  ];
}

async function requireRailsManifest(): Promise<void> {
  const file = path.join(OUTPUT_DIR, "rails-api.json");
  const present = await fs.access(file).then(
    () => true,
    () => false,
  );
  if (present && !(await railsManifestIsStale(file))) return;
  throw new globalThis.Error(
    `${path.relative(ROOT_DIR, file)} is ${present ? "stale" : "missing"}: run \`pnpm parity:api\` before \`pnpm parity:class-paths\``,
  );
}

/** Throws unless the `ts-api.json` at `file` was extracted from the sources of `roots`. */
export async function requireTsManifest(
  file: string,
  roots: readonly PackageRoots[] = apiComparePackageRoots(),
): Promise<void> {
  if (!(await manifestIsStale(file, roots))) return;
  throw new globalThis.Error(
    `${path.relative(ROOT_DIR, file)} is stale: run \`pnpm parity:api\` before \`pnpm parity:class-paths\``,
  );
}

/** The compare units a run over `only` reads: every one in the directory it is or sits in. */
export function neededUnits(only?: string): readonly string[] {
  if (only === undefined) return PACKAGES;
  const units = DIR_TO_PACKAGES[PACKAGE_DIR_OVERRIDES[only] ?? only] ?? [];
  return units.filter((unit) => PACKAGES.includes(unit));
}

function portsCore(only?: string): boolean {
  return (only ?? "ruby-compat") === "ruby-compat" && TS_ONLY_PACKAGES.includes("ruby-compat");
}

async function requireHeld(name: string, only?: string): Promise<void> {
  const manifest = await readJson<Manifest>(name);
  const held = { ...manifest.depPackages, ...manifest.packages };
  const missing = neededUnits(only).filter((pkg) => held[pkg] === undefined);
  if (missing.length === 0) return;
  throw new globalThis.Error(
    `${name} was written by a scoped run and does not hold ${missing.join(", ")}: run \`pnpm parity:api\` before \`pnpm parity:class-paths\``,
  );
}

async function checkSeats(tables: Map<string, ClassPathEntry[]>, only?: string): Promise<string[]> {
  const checked = await inPool([...tables], async ([dir, entries]) => {
    const errors: string[] = [];
    if (SEATED_PACKAGES.has(dir)) {
      const seated = await seatedRows(
        path.join(packageDirPath(dir), "lib"),
        entries,
        ZERO_IMPORT_MODULES[dir] ?? [],
      );
      for (const row of await checkSeatsAlone(dir, seated)) {
        errors.push(`${dir}: class not seated by its own module: ${row}`);
      }
    }
    for (const file of await lazyFilesMissingTable(dir, entries)) {
      errors.push(`${dir}/lib/${file} does not import its constant table`);
    }
    if (entries.length > 0) {
      const lazyOwners = entries.filter((e) => e.table).map((e) => `${e.fqn}::`);
      errors.push(
        ...(await checkSeatedPaths(
          dir,
          entries
            .filter((e) => !e.excluded && !e.table)
            .filter((e) => !lazyOwners.some((owner) => e.fqn.startsWith(owner)))
            .map((e) => [e.fqn, e.file, e.tsName] as const),
        )),
      );
    }
    return errors;
  });
  if (portsCore(only)) {
    checked.push(
      await checkSeatedPaths(
        "ruby-compat",
        CORE_CLASSES.map(([p]) => p),
        ["./dist/racc/parser.js"],
      ),
    );
  }
  return checked.flat();
}

/** The value of each `--package` in `argv`, or one `undefined` for every package. */
export function packageArgs(argv: readonly string[]): (string | undefined)[] {
  const named = argv.filter((_, i) => argv[i - 1] === "--package");
  return named.length > 0 ? named : [undefined];
}

/**
 * The manifests are checked once, before the first package: writing one
 * package's seats makes `ts-api.json` older than the sources, and pairs no
 * class of the next one differently.
 */
export async function main(argv: string[]): Promise<void> {
  const tsManifest = path.join(OUTPUT_DIR, "ts-api.json");
  const check = argv.includes("--check");
  const pairs = check || !argv.includes("--walk");
  await Promise.all([requireRailsManifest(), pairs ? requireTsManifest(tsManifest) : undefined]);
  for (const only of packageArgs(argv)) await regenerate(only, check, pairs);
}

async function regenerate(only: string | undefined, check: boolean, pairs: boolean): Promise<void> {
  const stale: string[] = [];
  let wrote = false;
  let wroteSeats = false;
  await requireHeld("rails-api.json", only);
  let records = new Map<string, ConstantResidue>();
  const pair = async () => {
    await requireHeld("ts-api.json", only);
    const paired = await collectClassPaths(only);
    await holdLedgeredClasses(paired);
    records = await writeRecords(paired, check, stale, only);
    return paired;
  };
  const tables = await (pairs ? pair() : walkedTables(only));
  const [seats, coreSeats] = await Promise.all([
    check ? checkSeats(tables, only) : [],
    check && portsCore(only) ? checkCoreSeatsAlone() : [],
  ]);
  const targets = (
    await Promise.all(
      [...tables]
        .filter(([dir]) => dir !== "ruby-compat")
        .map(async ([dir, entries]) => [
          [
            dir,
            GENERATED,
            SEATED_PACKAGES.has(dir) ? [] : entries.filter((e) => !e.excluded),
          ] as const,
          [dir, EXCLUDED_GENERATED, entries.filter((e) => e.excluded && !e.table)] as const,
          ...[
            ...new Set([
              ...(SEPARATE_SUBPATH_ENTRIES[dir]
                ? [separateTable(SEPARATE_SUBPATH_ENTRIES[dir])]
                : []),
              ...entries.flatMap((e) => (e.table ? [e.table] : [])),
              ...(LAZY_DIRS[dir] ? await lazyTablesOnDisk(dir) : []),
            ]),
          ].map((table) => [dir, table, entries.filter((e) => e.table === table)] as const),
        ]),
    )
  ).flat();
  if (portsCore(only)) {
    for (const [file, seats] of coreClassSeats()) {
      const source = await fs.readFile(
        path.join(ROOT_DIR, "packages/ruby-compat/lib", file),
        "utf8",
      );
      for (const seat of seats.filter((line) => !source.includes(line))) {
        console.error(`packages/ruby-compat/lib/${file} does not seat its core class: ${seat}`);
        process.exitCode = 1;
      }
    }
    for (const row of coreSeats) {
      console.error(`core class not seated by its own module: ${row}`);
      process.exitCode = 1;
    }
    for (const row of await checkCoreSites()) {
      console.error(`CORE_CLASSES row's MRI site does not define the class: ${row}`);
      process.exitCode = 1;
    }
    for (const row of await checkGemExtSites()) {
      console.error(`GEM_EXT_CLASSES row's vendored site does not define the constant: ${row}`);
      process.exitCode = 1;
    }
    for (const row of await checkHostedSites()) {
      console.error(`HOSTED_CLASSES row's vendored site does not define the class: ${row}`);
      process.exitCode = 1;
    }
  }
  for (const [dir, entries] of tables) {
    if (!SEATED_PACKAGES.has(dir)) continue;
    const seated = await writeSeatBlocks(
      path.join(packageDirPath(dir), "lib"),
      await seatedRows(
        path.join(packageDirPath(dir), "lib"),
        entries,
        ZERO_IMPORT_MODULES[dir] ?? [],
      ),
      check,
      stale,
    );
    if (seated) wroteSeats = true;
  }
  for (const [dir, table, entries] of targets) {
    const target = path.join(packageDirPath(dir), "lib", table);
    if (entries.length === 0) {
      const exists = await fs.access(target).then(
        () => true,
        () => false,
      );
      if (!exists) continue;
      if (check) stale.push(`${path.relative(ROOT_DIR, target)} (no paired classes left)`);
      else {
        await fs.rm(target);
        wrote = true;
        console.error(
          `Removed ${path.relative(ROOT_DIR, target)}: drop its import from the entry.`,
        );
      }
      continue;
    }
    const entry =
      table === GENERATED && ENTRY_FIRST.has(dir)
        ? (await entryFile(packageDirPath(dir))).replace(/^\.\/dist\//, "")
        : undefined;
    const next = await prettier.format(renderClassPaths(entries, entry), {
      ...(await prettier.resolveConfig(target)),
      filepath: target,
    });
    const current = await fs.readFile(target, "utf8").catch(() => null);
    if (current === next) continue;
    if (check) stale.push(path.relative(ROOT_DIR, target));
    else {
      await fs.writeFile(target, next);
      wrote = true;
    }
  }
  const differences = await inPool([...records], async ([dir, record]) =>
    walkDifferences(
      dir,
      tables.get(dir)!,
      await walkedClassPaths(dir, record, await tabledRows(dir)),
    ),
  );
  for (const line of differences.flat()) {
    console.error(line);
    process.exitCode = 1;
  }
  if (!check) {
    if (wroteSeats) {
      console.log(
        "Run `pnpm build` and `pnpm parity:api` before `pnpm parity:class-paths --check`.",
      );
    } else if (wrote) console.log("Run `pnpm build` before `pnpm parity:class-paths --check`.");
  }
  if (check && unexportedModules.length > 0) {
    console.error(
      `Modules paired with a Ruby module but with no exported binding, so no table can name them:\n  ${unexportedModules.join("\n  ")}`,
    );
    process.exitCode = 1;
  }
  if (check && unexported.length > 0) {
    console.error(
      `Classes paired with a Ruby class but not exported, so no table can name them:\n  ${unexported.join("\n  ")}`,
    );
    process.exitCode = 1;
  }
  for (const line of seats) {
    console.error(line);
    process.exitCode = 1;
  }
  if (stale.length > 0) {
    console.error(
      `Stale constant tables — run \`pnpm parity:class-paths\`:\n  ${stale.join("\n  ")}`,
    );
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof globalThis.Error ? error.message : error);
    process.exitCode = 1;
  });
}
