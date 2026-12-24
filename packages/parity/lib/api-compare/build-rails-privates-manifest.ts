/**
 * Builds packages/parity/eslint/rails-private-methods.json from
 * packages/parity/lib/api-compare/output/rails-api.json.
 *
 * The manifest maps each TS source path (relative to repo root) to the
 * set of method/function names whose Rails counterpart is *exclusively*
 * private/protected on every Rails entity that contributes the name to
 * that TS file.
 *
 * Resolution model: for each Rails class/module C, the "effective" method
 * set is C's own methods plus the methods of every entity C includes
 * (transitively via `include` / `extend`). Each method's effective
 * visibility is the visibility on the entity that defines it. The
 * effective methods are projected onto C's source file — so a thin
 * TS wrapper like `Base.computeType` (where Rails Base inherits the
 * private `compute_type` from `Inheritance::ClassMethods` via
 * `extend`) lands in the manifest entry for `base.ts`.
 *
 * Then for each (TS file, name), we tag iff the name is private on
 * every entity that contributes it to that file. Names that are public
 * anywhere on the file's contributors stay out of the manifest. This
 * removes the need for a separate `packageGlobals` set and avoids
 * spurious matches against unrelated Rails-private accessors that
 * happen to share a name.
 *
 * That all-private decision is made per RUBY name while the manifest is keyed
 * by TS name, and the two are not one-to-one; `privates-projection.ts` carries
 * the resulting guard and its one exemption.
 *
 * Alongside `files`, the manifest carries `entities` — for each TS file, the
 * names of the Ruby entities that project onto it (every segment of each
 * contributing FQN, since a Ruby `KeyValue::Implementation` is a TS class
 * `KeyValue`). `files` stays the file-wide name union; `entities` lets
 * `rails-private-jsdoc` tell a Rails-mirroring declaration from a local helper
 * type that merely shares the file, so one entity's private name no longer
 * gates an unrelated type's same-named member (RFC 0121).
 *
 * `instanceFiles` is the third half: the same all-private projection run over
 * the INSTANCE halves alone. One `.rb` can declare the SAME name at two
 * visibilities on the two halves of one Concern — `attribute` is public on
 * `ActiveModel::Attributes::ClassMethods`
 * (activemodel/lib/active_model/attributes.rb:59) and private on the instance
 * half (attributes.rb:161) — and the file-wide fold then publishes the private
 * one. The port keeps the two apart (an instance member of `class Attributes`
 * vs. the `ClassMethods` object), so a rule looking at a non-static member reads
 * `files` ∪ `instanceFiles`, which recovers exactly the names the class-method
 * half folded away.
 *
 * It is folded per FILE, not per entity, on purpose: two entities' instance
 * halves in one `.rb` are routinely one TS class (`Rack::Request` and
 * `Rack::Request::Helpers`), so a per-entity list would start demanding
 * `@internal` on members a sibling entity publishes — the #7057 over-tagging
 * regression, in the other direction.
 *
 * `entityInstanceFiles` is the fourth: the same instance fold run per ENTITY,
 * keyed TS file → entity → names, where the entity is the LAST segment of the
 * host FQN — the name the port gives a nested Ruby entity its own TS class.
 * The file-wide fold cannot express a nested entity's privacy at all when a
 * sibling in the same `.rb` publishes the name:
 * `Preloader::Association::LoaderRecords#load_records` is private
 * (activerecord/lib/active_record/associations/preloader/association.rb:91,
 * under the `private` at :75) while `Association#load_records` is public at
 * :197. Both rules read it as an ADDITIONAL private source, never a subtractive
 * one, so a member the file-wide union already backs stays backed and #7057's
 * over-tagging stays fixed. An entity that folds a sibling in through `include`
 * carries the sibling's public spelling through `ancestorsFor`, so
 * `Rack::Request` still publishes what `Rack::Request::Helpers` publishes.
 *
 * `ivarFiles` is the fifth: for each TS file, the `_name` spellings of the
 * `@name` ivars its Ruby entities and their ancestors set (`rails-api.json`'s
 * per-class `ivars`), less any a Ruby `_name` method claims, since Rails' own
 * name outranks the ivar reading (RFC 0208 § "The `shape` label"). A Ruby ivar
 * is unreachable from outside, so `rails-private-jsdoc` puts `@internal` on a
 * public member with one of these names.
 *
 * `ledgered` is the bump ledger's hold (RFC 0191 § 3, rule 3): for each TS
 * file, the names a ledgered pair may be declared under. A bump that removes a
 * Rails-private method, or moves a drifted one's visibility, leaves the port's
 * tag unverified until the burn-down re-reads it, so `rails-private-jsdoc` and
 * `unbacked-internal-needs-receipt` report nothing on these names. The
 * deprecation manifest leaves a ledgered pair's name out the same way.
 *
 * `scope` is the source directory a build from a scoped extraction covers, the
 * one package it was run for; a whole build has none. The other packages'
 * private methods are not in it, so `unbacked-internal-needs-receipt` reports
 * nothing outside it.
 *
 * `--check-runtime` writes nothing: it fails when the committed
 * `rails-private-methods.generated.ts` differs from what this builds.
 *
 * Run after `pnpm parity:api` (or `ruby packages/parity/lib/api-compare/extract-ruby-api.rb`):
 *   pnpm rails-privates:manifest
 */
import * as fs from "fs";
import * as path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { rubyMethodToTs, rubyFileToTs, snakeToCamel } from "@blazetrails/parity/conventions";
import {
  writeJsonManifest,
  beginManifestBatch,
  flushManifestBatch,
} from "@blazetrails/parity/write-json-manifest";
import { APP_PACKAGE_ROOTS, MANIFEST_ROOT, manifestUnits, type ManifestRoot } from "./config.js";
import { readRailsApi } from "./require-rails-api.js";
import { scopeOf } from "./scope.js";
import { entitiesByTsFile } from "./privates-entities.js";
import { projectPrivateNames } from "./privates-projection.js";
import { diffDeprecatedManifest } from "./deprecated-manifest-diff.js";
import {
  type LedgerRow,
  definedMethods,
  heldPairs,
  ledgerDir,
  ledgeredTsNames,
  mixinHosts,
  type MixinManifest,
} from "./bump-ledger.js";
import { keyOf, loadManifestSync } from "./body-pins.js";
import { SOURCES } from "../vendored.js";
import { isTrails } from "../config.js";
import { ROOT_DIR as ROOT } from "../root.js";

export const description =
  "build the Rails-private manifests (--check-runtime verifies the committed runtime copy)";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The `files` half of `rails-private-methods.json`, re-emitted as a committed TS module so a runtime
// package can read the Ruby-side private set. `packages/parity/eslint/rails-private-methods.json`
// is gitignored and only exists in the one CI job that has Ruby, and a runtime
// package may not reach it: `node:*` imports and `process.*` are banned under
// `packages/`, and fs there must be async. Emitted ONLY when rails-api.json is
// present — a `--allow-missing` prelint run must not clobber the committed
// bytes with an empty map. `packages/parity/lib/write-json-manifest.ts` stages its
// temp with a `.json` extension so prettier picks the JSON parser, which is
// wrong for a `.ts` target; hence the direct spawn below.
const RUNTIME_MODULE_FILE =
  "packages/activesupport/test/support/rails-private-methods.generated.ts";

const RUNTIME_MODULE_PATH = path.join(ROOT, RUNTIME_MODULE_FILE);

export function renderRuntimePrivateMethods(files: Record<string, string[]>): string {
  const source =
    `const DATA =\n  ${JSON.stringify(JSON.stringify(files))};\n\n` +
    `let parsed: Record<string, readonly string[]> | undefined;\n\n` +
    `export function railsPrivateMethods(): Readonly<Record<string, readonly string[]>> {\n` +
    `  parsed ??= JSON.parse(DATA) as Record<string, readonly string[]>;\n` +
    `  return parsed;\n` +
    `}\n`;
  return execFileSync(
    path.join(ROOT, "node_modules/.bin/prettier"),
    ["--stdin-filepath", RUNTIME_MODULE_PATH],
    { input: source, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
}

/** The source files whose private names in `files` the runtime module `current` does not hold. */
export function unheldFiles(files: Record<string, string[]>, current: string): string[] {
  return Object.entries(files)
    .filter(
      ([file, names]) => !current.includes(`${JSON.stringify(file)}:${JSON.stringify(names)}`),
    )
    .map(([file]) => file);
}

function checkRuntimePrivateMethods(files: Record<string, string[]>): number {
  const current = fs.existsSync(RUNTIME_MODULE_PATH)
    ? fs.readFileSync(RUNTIME_MODULE_PATH, "utf8")
    : "";
  if (current === renderRuntimePrivateMethods(files)) {
    console.log(`${RUNTIME_MODULE_FILE} is up to date.`);
    return 0;
  }
  console.error(`${RUNTIME_MODULE_FILE} is out of date.`);
  for (const file of unheldFiles(files, current)) console.error(`  ~ ${file}`);
  console.error("Regenerate with `pnpm rails-privates:manifest` and commit the result.");
  return 1;
}

function emitRuntimePrivateMethods(files: Record<string, string[]>): void {
  const formatted = renderRuntimePrivateMethods(files);
  // Unchanged bytes must not be rewritten, and no temp may be staged beside the
  // target: the file lives under packages/*/src, where `manifestIsStale`
  // (api-compare/build-freshness.ts) compares output/ts-api.json's mtime
  // against the newest source AND directory mtime. A `pnpm parity:api` run
  // regenerates this manifest AFTER writing ts-api.json, so either write would
  // leave every subsequent `parity:api:extra` measuring a "stale" checkout.
  const current = fs.existsSync(RUNTIME_MODULE_PATH)
    ? fs.readFileSync(RUNTIME_MODULE_PATH, "utf8")
    : null;
  if (formatted === current) return;
  fs.mkdirSync(path.dirname(RUNTIME_MODULE_PATH), { recursive: true });
  fs.writeFileSync(RUNTIME_MODULE_PATH, formatted);
}

/** Every committed bump-ledger row under `root`; none where no ledger file exists. */
function ledgerRows(root: string): LedgerRow[] {
  return SOURCES.flatMap((s) => {
    const dir = ledgerDir(s.name, path.join(root, "vendor"));
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as LedgerRow[]);
  });
}

/**
 * The manifest's `ledgered` map: config-relative TS file → every name a
 * committed bump-ledger row under `loaded.root` holds there, its committed
 * body pins' cross-file `tsFiles` included.
 */
export function ledgeredManifest(
  loaded: Pick<ManifestRoot, "root" | "packageDirs">,
  railsApi: MixinManifest,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const k of ledgeredTsNames(
    ledgerRows(loaded.root),
    mixinHosts(railsApi),
    definedMethods(railsApi),
    loadManifestSync(loaded.root),
  )) {
    const pkgDir = loaded.packageDirs[k.package];
    if (!pkgDir) continue;
    const tsRel = path.posix.join(pkgDir, k.tsFile.split(path.sep).join("/"));
    out[tsRel] = [...new Set([...(out[tsRel] ?? []), k.tsName])].sort();
  }
  return out;
}

export function main(argv: string[], loaded: ManifestRoot = MANIFEST_ROOT): number {
  const OUT = path.join(loaded.generatedManifestDir, "rails-private-methods.json");
  // `--check-deprecated` (CI): recompute the deprecation-parity manifest from the
  // vendored Ruby and fail if the committed file has drifted — in particular if
  // it has LOST entries. Runs before anything else because it must not depend on
  // rails-api.json, and it never writes.
  if (argv.includes("--check-deprecated")) {
    return checkDeprecatedManifest(loaded);
  }

  const scope = scopeOf(argv);
  const checkRuntime = argv.includes("--check-runtime");

  // Resolved before any manifest is written: without `--allow-missing` this
  // throws, and we would rather abort than half-write the batch below.
  const railsApi = readRailsApi<{ packages: Record<string, RubyPackage> }>({
    scriptName: "build-rails-privates-manifest",
    railsApiPath: loaded.railsApiPath,
    manifestName: "packages/parity/eslint/rails-private-methods.json",
    ruleName: "rails-private-jsdoc",
    argv,
    packages: scope === null ? manifestUnits(loaded) : [scope],
  });

  // This script emits three manifests per run. Collect their writes and format
  // them all in one prettier spawn (~330ms of startup, once instead of thrice).
  beginManifestBatch();

  // The deprecation-parity manifest scans the vendored Ruby source directly and
  // does NOT depend on rails-api.json, so emit it up front — before the early
  // exit below that fires when rails-api.json is missing.
  if (scope === null && !checkRuntime) emitDeprecatedManifest(loaded);

  // The callback-invocation manifest likewise scans the vendored Ruby source
  // directly (the run_callbacks event symbol is not carried in MethodInfo.calls),
  // so emit it here too — before the rails-api.json early exit.
  if (scope === null && !checkRuntime && isTrails(loaded.root))
    emitCallbackInvocationsManifest(loaded);

  if (railsApi === null) {
    writeJsonManifest(OUT, {
      files: {},
      entities: {},
      instanceFiles: {},
      entityInstanceFiles: {},
      ivarFiles: {},
      ledgered: {},
    });
    flushManifestBatch();
    return 0;
  }

  interface RubyMethod {
    name: string;
    visibility: "public" | "private" | "protected";
    included?: boolean;
    file?: string;
  }
  interface RubyEntity {
    fqn: string;
    file: string;
    includes?: string[];
    extends?: string[];
    instanceMethods?: RubyMethod[];
    classMethods?: RubyMethod[];
    ivars?: string[];
    __pkg?: string;
  }

  interface RubyPackage {
    classes?: Record<string, RubyEntity>;
    modules?: Record<string, RubyEntity>;
  }

  // Build a global entity index keyed by FQN. We need cross-package
  // lookup so includes like `ActiveModel::API` resolve from activerecord
  // into activemodel.
  const entityByFqn = new Map<string, RubyEntity>();
  for (const [pkg, rubyPkg] of Object.entries<RubyPackage>(railsApi.packages)) {
    for (const e of [
      ...Object.values<RubyEntity>(rubyPkg.classes ?? {}),
      ...Object.values<RubyEntity>(rubyPkg.modules ?? {}),
    ]) {
      e.__pkg = pkg;
      entityByFqn.set(e.fqn, e);
    }
  }

  // Resolve a possibly-unqualified include reference to a full FQN.
  // Walks parent namespaces of the host entity, then falls back to a
  // global lookup. Returns null if no entity matches.
  function resolveInclude(host: RubyEntity, ref: string): RubyEntity | null {
    const parts = host.fqn.split("::");
    for (let i = parts.length - 1; i >= 0; i--) {
      const found = entityByFqn.get([...parts.slice(0, i), ref].join("::"));
      if (found === undefined) continue;
      if (Object.hasOwn(APP_PACKAGE_ROOTS, found.__pkg!) && found.__pkg !== host.__pkg) continue;
      return found;
    }
    return null;
  }

  // Walk the include / extend graph of `host` and return every entity
  // that contributes methods to host's effective surface (host included).
  // `kind` controls which graph edge to follow: "instance" walks
  // `includes` (Module included into a class — adds instance methods),
  // "class" walks `extends` (Module extended onto a class — adds class
  // methods, plus the convention of `include FooModule` mixing in any
  // nested `ClassMethods` module via `extended` hook).
  function ancestorsFor(host: RubyEntity): { instance: RubyEntity[]; klass: RubyEntity[] } {
    const seenI = new Set<string>([host.fqn]);
    const seenC = new Set<string>([host.fqn]);
    const instance: RubyEntity[] = [host];
    const klass: RubyEntity[] = [host];

    const queue: RubyEntity[] = [host];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const ref of cur.includes ?? []) {
        const target = resolveInclude(host, ref);
        if (!target || seenI.has(target.fqn)) continue;
        seenI.add(target.fqn);
        instance.push(target);
        queue.push(target);
        // The Rails convention: `include Foo` triggers `extend Foo::ClassMethods`
        // automatically via the included hook. Mirror that.
        const cmFqn = `${target.fqn}::ClassMethods`;
        const cm = entityByFqn.get(cmFqn);
        if (cm && !seenC.has(cm.fqn)) {
          seenC.add(cm.fqn);
          klass.push(cm);
        }
      }
      for (const ref of cur.extends ?? []) {
        const target = resolveInclude(host, ref);
        if (!target || seenC.has(target.fqn)) continue;
        seenC.add(target.fqn);
        klass.push(target);
      }
    }
    return { instance, klass };
  }

  interface Manifest {
    files: Record<string, string[]>;
    entities: Record<string, string[]>;
    instanceFiles: Record<string, string[]>;
    entityInstanceFiles: Record<string, Record<string, string[]>>;
    ivarFiles: Record<string, string[]>;
    ledgered: Record<string, string[]>;
    scope?: string;
  }
  const manifest: Manifest = {
    files: {},
    entities: {},
    instanceFiles: {},
    entityInstanceFiles: {},
    ivarFiles: {},
    ledgered: {},
  };

  manifest.ledgered = ledgeredManifest(loaded, railsApi);

  for (const [pkg, rubyPkg] of Object.entries<RubyPackage>(railsApi.packages)) {
    const pkgDir = loaded.packageDirs[pkg];
    if (!pkgDir) continue;

    // For each entity in this package, project its own + ancestor methods
    // onto its source file. Track per-file per-name visibility: a name is
    // marked all-private if every contributor declares it private/protected.
    // rubyFile → name → "all-private" | "mixed"
    const fileVis = new Map<string, Map<string, "all-private" | "mixed">>();
    // The same over the instance halves alone. rubyFile → name → status
    const instanceVis = new Map<string, Map<string, "all-private" | "mixed">>();
    // The TS entity names a Ruby file contributes — every segment of every
    // contributing FQN, because the port folds a nested Ruby module onto the
    // outer name (`I18n::Backend::KeyValue::Implementation` is class `KeyValue`).
    // A TS class or interface outside this set is a local helper type Rails does
    // not have, and `rails-private-jsdoc` leaves its members alone (RFC 0121).
    const fileEntities = new Map<string, Set<string>>();
    // rubyFile → entity → name → status; see `entityInstanceFiles` above.
    const entityInstanceVis = new Map<string, Map<string, Map<string, "all-private" | "mixed">>>();
    const record = (m: Map<string, "all-private" | "mixed">, name: string, isPriv: boolean) => {
      const prev = m.get(name);
      if (prev === undefined) m.set(name, isPriv ? "all-private" : "mixed");
      else if (prev === "all-private" && !isPriv) m.set(name, "mixed");
    };
    const note = (file: string, name: string, vis: string) => {
      let m = fileVis.get(file);
      if (!m) {
        m = new Map();
        fileVis.set(file, m);
      }
      record(m, name, vis !== "public");
    };
    const noteInstance = (file: string, name: string, vis: string) => {
      let m = instanceVis.get(file);
      if (!m) {
        m = new Map();
        instanceVis.set(file, m);
      }
      record(m, name, vis !== "public");
    };
    const noteEntityInstance = (file: string, entity: string, name: string, vis: string) => {
      let byEntity = entityInstanceVis.get(file);
      if (!byEntity) {
        byEntity = new Map();
        entityInstanceVis.set(file, byEntity);
      }
      let m = byEntity.get(entity);
      if (!m) {
        m = new Map();
        byEntity.set(entity, m);
      }
      record(m, name, vis !== "public");
    };
    // rubyFile → ivar names set by its entities and their ancestors
    const fileIvars = new Map<string, Set<string>>();
    const noteEntity = (file: string, fqn: string) => {
      let s = fileEntities.get(file);
      if (!s) {
        s = new Set();
        fileEntities.set(file, s);
      }
      for (const seg of fqn.split("::")) s.add(seg);
    };

    const visit = (entities: Record<string, RubyEntity>) => {
      for (const host of Object.values(entities)) {
        if (!host.file) continue;
        const { instance, klass } = ancestorsFor(host);
        noteEntity(host.file, host.fqn);
        for (const ent of [...instance, ...klass]) {
          if (!ent.ivars?.length) continue;
          let ivars = fileIvars.get(host.file);
          if (!ivars) fileIvars.set(host.file, (ivars = new Set()));
          for (const ivar of ent.ivars) ivars.add(ivar);
        }
        // A Concern's `ClassMethods` module is the class-method half: its
        // *instance* methods become class methods on whoever includes the
        // concern, so they contribute to the file-wide union but never to the
        // instance fold.
        const hostName = host.fqn.split("::").at(-1)!;
        const isClassMethodsHalf = hostName === "ClassMethods";
        for (const ent of instance) {
          for (const m of ent.instanceMethods ?? []) {
            note(host.file, m.name, m.visibility);
            if (!isClassMethodsHalf) {
              noteInstance(host.file, m.name, m.visibility);
              noteEntityInstance(host.file, hostName, m.name, m.visibility);
            }
          }
          if (ent !== host) {
            for (const m of ent.classMethods ?? []) {
              if (m.included) note(host.file, m.name, m.visibility);
            }
          }
        }
        // Extend / extended-via-Concern: a module's *instance* methods
        // become class methods on the host. Plus the host's own class
        // methods.
        for (const ent of klass) {
          if (ent === host) {
            for (const m of ent.classMethods ?? []) {
              note(host.file, m.name, m.visibility);
              if (m.file && m.file !== host.file) {
                if (m.visibility !== "public") noteEntity(m.file, host.fqn);
                note(m.file, m.name, m.visibility);
              }
            }
          } else {
            for (const m of ent.instanceMethods ?? []) note(host.file, m.name, m.visibility);
            for (const m of ent.classMethods ?? []) note(host.file, m.name, m.visibility);
          }
        }
      }
    };
    visit(rubyPkg.classes ?? {});
    visit(rubyPkg.modules ?? {});

    const tsRelFor = (rubyFile: string) =>
      path.posix.join(pkgDir, rubyFileToTs(rubyFile, pkg).split(path.sep).join("/"));

    for (const [rubyFile, names] of fileVis) {
      const tsNames = projectPrivateNames(names);
      if (tsNames.size === 0) continue;
      const tsRel = tsRelFor(rubyFile);
      const existing = manifest.files[tsRel] ?? [];
      manifest.files[tsRel] = [...new Set([...existing, ...tsNames])].sort();
    }

    for (const [rubyFile, names] of instanceVis) {
      const tsNames = projectPrivateNames(names);
      if (tsNames.size === 0) continue;
      const tsRel = tsRelFor(rubyFile);
      const existing = manifest.instanceFiles[tsRel] ?? [];
      manifest.instanceFiles[tsRel] = [...new Set([...existing, ...tsNames])].sort();
    }

    for (const [rubyFile, byEntity] of entityInstanceVis) {
      const tsRel = tsRelFor(rubyFile);
      for (const [entity, names] of byEntity) {
        const tsNames = projectPrivateNames(names);
        if (tsNames.size === 0) continue;
        const perFile = (manifest.entityInstanceFiles[tsRel] ??= {});
        perFile[entity] = [...new Set([...(perFile[entity] ?? []), ...tsNames])].sort();
      }
    }

    for (const [rubyFile, ivars] of fileIvars) {
      const railsUnderscore = new Set(
        [...(fileVis.get(rubyFile)?.keys() ?? [])]
          .filter((n) => n.startsWith("_"))
          .flatMap((n) => rubyMethodToTs(n) ?? []),
      );
      const tsNames = [...ivars]
        .map((ivar) => `_${snakeToCamel(ivar)}`)
        .filter((n) => /^_[A-Za-z][A-Za-z0-9]*$/.test(n) && !railsUnderscore.has(n));
      if (tsNames.length === 0) continue;
      const tsRel = tsRelFor(rubyFile);
      manifest.ivarFiles[tsRel] = [
        ...new Set([...(manifest.ivarFiles[tsRel] ?? []), ...tsNames]),
      ].sort();
    }

    entitiesByTsFile(fileEntities, tsRelFor, manifest.entities);
  }

  const sortedFiles: Record<string, string[]> = {};
  for (const k of Object.keys(manifest.files).sort()) sortedFiles[k] = manifest.files[k];
  const sortedEntities: Record<string, string[]> = {};
  for (const k of Object.keys(manifest.entities).sort()) sortedEntities[k] = manifest.entities[k];
  const sortedInstanceFiles: Record<string, string[]> = {};
  for (const k of Object.keys(manifest.instanceFiles).sort())
    sortedInstanceFiles[k] = manifest.instanceFiles[k];
  const sortedEntityInstanceFiles: Record<string, Record<string, string[]>> = {};
  for (const k of Object.keys(manifest.entityInstanceFiles).sort()) {
    const byEntity = manifest.entityInstanceFiles[k];
    const inner: Record<string, string[]> = {};
    for (const e of Object.keys(byEntity).sort()) inner[e] = byEntity[e];
    sortedEntityInstanceFiles[k] = inner;
  }
  const sortedIvarFiles: Record<string, string[]> = {};
  for (const k of Object.keys(manifest.ivarFiles).sort())
    sortedIvarFiles[k] = manifest.ivarFiles[k];
  const final: Manifest = {
    files: sortedFiles,
    entities: sortedEntities,
    instanceFiles: sortedInstanceFiles,
    entityInstanceFiles: sortedEntityInstanceFiles,
    ivarFiles: sortedIvarFiles,
    ledgered: Object.fromEntries(
      Object.entries(manifest.ledgered).sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
  };

  if (checkRuntime) return checkRuntimePrivateMethods(final.files);
  if (manifestUnits(loaded).some((pkg) => !Object.hasOwn(railsApi.packages, pkg)))
    final.scope = loaded.packageDirs[scope!] ?? "";

  writeJsonManifest(OUT, final);
  flushManifestBatch();
  if (scope === null && isTrails(loaded.root)) emitRuntimePrivateMethods(final.files);
  const fileCount = Object.keys(final.files).length;
  const fileNames = Object.values(final.files).reduce((n, a) => n + a.length, 0);
  console.log(`Wrote ${OUT} — ${fileCount} files (${fileNames} names)`);
  return 0;
}

// --- Deprecation-parity pass ---
//
// Independently of the private-method projection above, scan the vendored
// Ruby source for methods Rails marks deprecated and emit a sibling manifest
// keyed the same way (TS rel path → TS method names). The
// `rails-deprecated-jsdoc` ESLint rule consumes it to require `@deprecated`
// JSDoc on the matching TS declarations.
//
// Two Rails idioms mark a method deprecated:
//   - a class-body `deprecate :foo, :bar, deprecator: …` / `deprecate foo: "msg"`
//     macro naming already-defined methods, and
//   - a method body emitting `<Const>.deprecator.warn(…)` (e.g.
//     `ActiveRecord.deprecator.warn`). The `@deprecator.warn` form inside the
//     Deprecation proxy infrastructure itself is deliberately NOT matched —
//     it's the warning machinery, not a deprecated public method.
function indentLen(line: string): number {
  return line.match(/^[ \t]*/)?.[0].length ?? 0;
}

// Strip a trailing `# comment` (heredoc/string edge cases are rare in the
// lines we inspect and tolerated — a false negative just misses a tag).
function stripComment(line: string): string {
  const hash = line.indexOf("#");
  return hash === -1 ? line : line.slice(0, hash);
}

// Collect symbol / keyword targets from a `deprecate …` argument list,
// ignoring the `deprecator:` option.
function collectDeprecateTargets(argText: string, out: Set<string>): void {
  for (const partRaw of argText.split(",")) {
    const part = partRaw.trim();
    const sym = part.match(/^:([a-zA-Z_]\w*[?!=]?)/);
    if (sym) {
      out.add(sym[1]);
      continue;
    }
    const kw = part.match(/^([a-zA-Z_]\w*[?!=]?):/);
    if (kw && kw[1] !== "deprecator") out.add(kw[1]);
  }
}

// Nearest preceding `def` whose indentation is shallower than the warn line —
// method bodies are always indented deeper than their `def`.
function enclosingMethod(lines: string[], idx: number): string | null {
  const warnIndent = indentLen(lines[idx]);
  for (let j = idx - 1; j >= 0; j--) {
    const dm = lines[j].match(/^([ \t]*)def\s+(?:self\.)?([a-zA-Z_]\w*[?!=]?)/);
    if (dm && dm[1].length < warnIndent) return dm[2];
  }
  return null;
}

// Decide whether a `deprecator.warn` marks the *enclosing method itself*
// deprecated, versus merely warning about a deprecated argument or behavior
// from inside a still-live method. The two read very differently:
//
//   method:   "Called deprecated `…connection` method."
//             "`Benchmark.ms` is deprecated and will be removed …"
//   behavior: "Mapping a route with multiple paths is deprecated …"
//             "Passing an instance of … to …#since is deprecated"
//
// The grammatical subject of "… is deprecated" is the method name (in
// backticks) for a method deprecation, and some action/argument otherwise.
// We bias toward dropping when unsure — a missed tag is harmless (no false
// lint error), a spurious tag would demand `@deprecated` on live API.
function warnDeprecatesMethod(messageBlob: string, method: string): boolean {
  if (/called\s+deprecated[\s\S]*?\bmethod\b/i.test(messageBlob)) return true;
  // A backticked token ending in the method name, as the subject of
  // "is/are/will be … deprecated": e.g. `Benchmark.ms` is deprecated.
  const esc = method.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp("`[^`]*\\b" + esc + "`\\s+(?:is|are|will be)\\b[^`]*?deprecated", "i");
  return re.test(messageBlob);
}

function deprecatedMethodsInRuby(src: string): Set<string> {
  const names = new Set<string>();
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const code = stripComment(lines[i]);
    const dep = code.match(/^\s*deprecate\s+(.+)$/);
    if (dep) {
      // `deprecate :foo` macro — unambiguously a method deprecation.
      collectDeprecateTargets(dep[1], names);
      continue;
    }
    if (/\b[A-Z][\w:]*\.deprecator\.warn\b/.test(code)) {
      const m = enclosingMethod(lines, i);
      // Join a small window so heredoc / multi-line message bodies are
      // visible to the classifier.
      const blob = lines.slice(i, i + 8).join("\n");
      if (m && warnDeprecatesMethod(blob, m)) names.add(m);
    }
  }
  return names;
}

function walkRubyFiles(dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkRubyFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith(".rb")) out.push(full);
  }
}

// Returns null when the vendored Ruby is incomplete: every package this
// manifest covers must be scannable, because a missing lib dir silently drops
// EVERY entry sourced from it. A truncated manifest is indistinguishable from
// "Rails deprecates nothing here" and would quietly retire the
// `rails-deprecated-jsdoc` coverage for those methods, so callers write
// nothing rather than replace the committed file with a partial one.
function buildDeprecatedManifest(loaded: ManifestRoot): { files: Record<string, string[]> } | null {
  const libPaths = loaded.libPaths;
  const files: Record<string, string[]> = {};
  const ledgered = heldPairs(ledgerRows(loaded.root));
  for (const [pkg, pkgDir] of Object.entries(loaded.packageDirs)) {
    const libDir = libPaths[pkg];
    if (!libDir || !fs.existsSync(libDir)) return null;
    const rubyFiles: string[] = [];
    walkRubyFiles(libDir, rubyFiles);
    for (const rubyAbs of rubyFiles) {
      const rubyNames = deprecatedMethodsInRuby(fs.readFileSync(rubyAbs, "utf8"));
      if (rubyNames.size === 0) continue;
      const rubyRel = path.relative(libDir, rubyAbs).split(path.sep).join("/");
      const tsRel = path.posix.join(pkgDir, rubyFileToTs(rubyRel, pkg).split(path.sep).join("/"));
      const tsNames = new Set<string>(files[tsRel] ?? []);
      for (const ruby of rubyNames) {
        if (ledgered.has(keyOf({ package: pkg, rubyFile: rubyRel, rubyName: ruby }))) continue;
        for (const c of rubyMethodToTs(ruby) ?? []) tsNames.add(c);
      }
      if (tsNames.size > 0) files[tsRel] = [...tsNames].sort();
    }
  }

  const sorted: Record<string, string[]> = {};
  for (const k of Object.keys(files).sort()) sorted[k] = files[k];
  return { files: sorted };
}

function deprecatedOut(loaded: ManifestRoot): string {
  return path.join(loaded.manifestDir, "rails-deprecated-methods.json");
}

function emitDeprecatedManifest(loaded: ManifestRoot): void {
  const DEPRECATED_OUT = deprecatedOut(loaded);
  const manifest = buildDeprecatedManifest(loaded);
  if (!manifest) {
    console.log(`Skipped ${DEPRECATED_OUT} — vendored Ruby incomplete (\`pnpm vendor:fetch\`)`);
    return;
  }
  writeJsonManifest(DEPRECATED_OUT, manifest);
  const fc = Object.keys(manifest.files).length;
  const nc = Object.values(manifest.files).reduce((n, a) => n + a.length, 0);
  console.log(`Wrote ${DEPRECATED_OUT} — ${fc} files (${nc} names)`);
}

// Compares the committed manifest against a full recompute (see
// packages/parity/lib/api-compare/deprecated-manifest-diff.ts for the comparison itself).
function checkDeprecatedManifest(loaded: ManifestRoot): number {
  const DEPRECATED_OUT = deprecatedOut(loaded);
  const rel = path.relative(loaded.root, DEPRECATED_OUT);
  const expected = buildDeprecatedManifest(loaded);
  if (!expected) {
    console.error(`Cannot verify ${rel}: vendored Ruby is incomplete. Run \`pnpm vendor:fetch\`.`);
    return 1;
  }
  const actual = fs.existsSync(DEPRECATED_OUT)
    ? JSON.parse(fs.readFileSync(DEPRECATED_OUT, "utf8"))
    : { files: {} };
  const { lost, extra, drifted } = diffDeprecatedManifest(expected, actual);
  if (!drifted) {
    console.log(`${rel} is up to date.`);
    return 0;
  }
  console.error(`${rel} is out of date.`);
  if (lost.length > 0) console.error(`Missing entries:\n  ${lost.join("\n  ")}`);
  if (extra.length > 0) console.error(`Stale entries:\n  ${extra.join("\n  ")}`);
  console.error("Regenerate with `pnpm rails-privates:manifest` and commit the result.");
  return 1;
}

// --- Callback-invocation parity pass ---
//
// Rails fires lifecycle callbacks from a handful of ported ActiveRecord
// methods via `_run_<event>_callbacks` (the private form generated by
// ActiveSupport::Callbacks.define_callbacks) or the public `run_callbacks(:event)`.
// The TS port mirrors this with `runCallbacks("<event>")` / `runAllCallbacks`.
// This manifest maps each such Rails method (converted to its TS candidate
// names) to the set of callback events its body invokes, so the
// `rails-callback-invocations` ESLint rule can require the ported method to
// keep firing them.
//
// Only the *own* (implicit-receiver) invocation is captured: an explicit
// receiver (`conn._run_checkin_callbacks`, `scope.each(&:_run_destroy_callbacks)`)
// fires another object's callbacks and does not constrain the enclosing method.
//
// Run after `pnpm parity:api` (or standalone: `pnpm rails-privates:manifest`).
function callbackEventsInRuby(src: string): Map<string, Set<string>> {
  const byMethod = new Map<string, Set<string>>();
  const lines = src.split("\n");
  const add = (method: string, event: string) => {
    let s = byMethod.get(method);
    if (!s) byMethod.set(method, (s = new Set()));
    s.add(event);
  };
  // Implicit-receiver `_run_<event>_callbacks` / `run_callbacks(:event)`.
  // The negative-lookbehind excludes explicit receivers (`.`), symbol-proc
  // (`&:`) and word chars so only self-directed invocations match.
  const underscore = /(?<![.&:\w])_run_([a-z_]+)_callbacks\b/g;
  const explicit = /(?<![.&:\w])run_callbacks\s*[( ]\s*:([a-z_]+)/g;
  for (let i = 0; i < lines.length; i++) {
    const code = stripComment(lines[i]);
    const events: string[] = [];
    for (const m of code.matchAll(underscore)) events.push(m[1]);
    for (const m of code.matchAll(explicit)) events.push(m[1]);
    if (events.length === 0) continue;
    const method = enclosingMethod(lines, i);
    if (!method) continue;
    for (const ev of events) add(method, ev);
  }
  return byMethod;
}

interface CallbackManifest {
  methods: Record<string, string[]>;
}

// Ruby → TS name resolution for the callback pass. This deliberately does NOT
// reuse only `rubyMethodToTs`: that function's general-purpose `SKIP` set
// (conventions.ts) drops Ruby object/value-protocol methods parity:api doesn't
// track — including `initialize_dup`/`initialize_clone`/`initialize_copy`. Those
// are irrelevant to parity but ARE real callback-firing sites here
// (core.rb#initialize_dup fires `_run_initialize_callbacks`), so the callback
// manifest must keep them. When rubyMethodToTs discards a name, fall back to a
// plain snake→camel of these known callback-relevant methods.
function callbackTsNames(rubyMethod: string): string[] {
  const mapped = rubyMethodToTs(rubyMethod);
  if (mapped && mapped.length > 0) return mapped;
  // Function-local (not a module const) so it's available when
  // emitCallbackInvocationsManifest runs at module top, ahead of later consts.
  const skipFallback = new Set(["initialize_dup", "initialize_clone", "initialize_copy"]);
  if (skipFallback.has(rubyMethod)) {
    return [rubyMethod.replace(/_([a-z])/g, (_, c) => c.toUpperCase())];
  }
  return [];
}

function emitCallbackInvocationsManifest(loaded: ManifestRoot): void {
  const CALLBACK_OUT = path.join(loaded.manifestDir, "rails-callback-invocations.json");
  const libPaths = loaded.libPaths;
  // Scoped to ActiveRecord (the ESLint rule scopes to packages/activerecord/lib).
  const libDir = libPaths.activerecord;
  const pkgDir = loaded.packageDirs.activerecord;
  // Keys are file-qualified `<repo-rel-ts-path>#<tsName>` so a requirement
  // sourced from one Rails class only lands on the ported method whose Rails
  // source fires `_run_<event>_callbacks`, not on same-named methods elsewhere.
  // Map (not plain object) so a TS name like `constructor` can't collide with
  // Object.prototype and short-circuit the lookup.
  const methods = new Map<string, Set<string>>();
  if (libDir && fs.existsSync(libDir)) {
    const rubyFiles: string[] = [];
    walkRubyFiles(libDir, rubyFiles);
    for (const rubyAbs of rubyFiles) {
      const rubyRel = path.relative(libDir, rubyAbs).split(path.sep).join("/");
      const tsRel = path.posix.join(pkgDir, rubyFileToTs(rubyRel).split(path.sep).join("/"));
      const perMethod = callbackEventsInRuby(fs.readFileSync(rubyAbs, "utf8"));
      for (const [rubyMethod, events] of perMethod) {
        for (const tsName of callbackTsNames(rubyMethod)) {
          // `constructor` (from Ruby `initialize`) is not a discrete named
          // method — nearly every AR class has one, so requiring
          // runCallbacks("initialize") on all of them is pure noise. The
          // init-callback contract is checked on the specific named ports
          // (initWithAttributes, initializeDup) instead.
          if (tsName === "constructor") continue;
          const key = `${tsRel}#${tsName}`;
          let set = methods.get(key);
          if (!set) methods.set(key, (set = new Set()));
          for (const ev of events) set.add(ev);
        }
      }
    }
  }

  const sorted: Record<string, string[]> = {};
  for (const k of [...methods.keys()].sort()) sorted[k] = [...methods.get(k)!].sort();
  const manifest: CallbackManifest = { methods: sorted };
  writeJsonManifest(CALLBACK_OUT, manifest);
  const mc = Object.keys(sorted).length;
  const ec = Object.values(sorted).reduce((n, a) => n + a.length, 0);
  console.log(`Wrote ${CALLBACK_OUT} — ${mc} methods (${ec} events)`);
}

function runAsScript(): void {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
  if (path.resolve(self) !== invoked) return;
  process.exit(main(process.argv.slice(2)));
}

runAsScript();
