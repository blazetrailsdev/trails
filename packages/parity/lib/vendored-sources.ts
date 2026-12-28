/**
 * The vendored-source engine: the shape of a repository's source list, and the
 * paths each vendored tree resolves to under `vendor/<source>/<versionDir>/`.
 * It holds no list of its own; `vendored.ts` binds it to the loaded config's.
 */
import { join, resolve } from "node:path";

import { versionDir } from "../eslint/version-dir.mjs";

export { versionDir };

export interface GitOrigin {
  type: "git";
  url: string;
  ref: string;
}

export interface PackageEntry {
  /** Logical package key; surfaces in api-compare's PACKAGES when compareApi !== false. */
  name: string;
  /**
   * The gem this entry is released as, where it is not the source's name
   * (`ruby-jwt` → `jwt`). Read by {@link gemOf}.
   */
  gem?: string;
  /** Path relative to the source's vendored root. */
  libPath: string;
  /**
   * The gem's top-level entry file (`activerecord/lib/arel.rb`), relative to
   * the source's vendored root. `libPath` names a DIRECTORY, so the entry file
   * that sits beside it — and defines the gem's own module functions — is
   * outside the extractor's recursive .rb glob and invisible without this. Set it
   * only where that file defines real methods a trails file ports:
   * `active_record.rb` defines the `ActiveRecord` module's `def self.` methods
   * and `singleton_class.attr_*` config seats, ported in
   * `packages/activerecord/lib/active-record.ts`. Without it the file is only
   * scanned for its class, module and constant declarations.
   */
  libEntryFile?: string;
  /**
   * Further lib directories, relative to the source's vendored root, whose
   * `.rb` files map onto the same TS `src/` as `libPath`'s. An engine gem keeps
   * its models under `app/models/<gem>/` beside `lib/<gem>/`, and
   * `app/models/solid_queue/job.rb` ports to `packages/solid-queue/lib/job.ts`.
   * A `/./` segment keeps the directories after it in the recorded path, as
   * rsync -R reads it: `lib/./active_job` records `active_job/batch_id.rb`,
   * which ports to `packages/solid-queue/lib/active-job/batch-id.ts`.
   */
  extraLibPaths?: string[];
  /**
   * The gem's railtie files, relative to the source's vendored root, with the
   * `/./` of `extraLibPaths`. trails ports each one in trailties
   * (`packages/trailties/lib/trailties/<framework>.ts`), because the gem's own
   * package cannot depend on it. So the Ruby extractor records the file under
   * `trailties` and leaves it out of this package, and trailties'
   * `parity.config.ts` names the TS file.
   */
  railtiePaths?: string[];
  /** Path relative to the source's vendored root; omitted = test-compare ignores. */
  testPath?: string;
  /**
   * Further test directories, relative to the source's vendored root, read as
   * more suite roots of the same package. Each must be a sibling of `testPath`:
   * its files are recorded relative to `testPath` (`../api/current_test.rb`)
   * and port to `packages/<pkg>/test/<dir>/` (`test/api/current.test.ts`).
   * A file here that defines RSpec `shared_examples` is read too, so its cases
   * are credited to the specs that call them.
   */
  extraTestPaths?: string[];
  /**
   * Default true. Set to false to vendor the source (so test-compare or other
   * tooling can read it) without including it in the api-compare PACKAGES
   * derivation. Reserved for cases where the extractor can't yet handle a
   * gem's idioms, or where no TS-side package dir exists yet to map onto.
   */
  compareApi?: boolean;
  /**
   * Why `compareApi` is false, in one sentence. Required whenever it is:
   * `validateSources` refuses an exclusion with no reason, and the package
   * summary appends it to the package's description, so `/packages/<name>`
   * says why its API tile is empty.
   */
  apiExcludedReason?: string;
  /**
   * The `packages/<dir>` that ports this entry, when it is not the entry's own
   * name (`rails-html-sanitizer` → `html-sanitizer`). Read only by the package
   * summary's counterpart lookup; api-compare keys on `name`.
   */
  portedBy?: string;
  /**
   * Default true. Mirror of `compareApi` for test-compare.
   */
  compareTests?: boolean;
  /**
   * Why `compareTests` is false, naming the story that enrolls it. Required
   * whenever it is, the way `apiExcludedReason` is for `compareApi`.
   */
  testsExcludedReason?: string;
}

export interface UpstreamSource {
  /** Source name; used as `vendor/<name>/` directory. */
  name: string;
  origin: GitOrigin;
  packages: PackageEntry[];
}

/** The gem `pkg` of `source` is released in: its `gem`, the gem directory of a monorepo, or the source's name. */
export function gemOf(source: UpstreamSource, pkg: PackageEntry): string {
  return pkg.gem ?? /^([\w-]+)\/lib\//.exec(pkg.libPath)?.[1] ?? source.name;
}

/**
 * Throws on a schema mistake in `sources`: a duplicate name, a missing field,
 * or an exclusion with no reason. `defineParityConfig` calls it, so a mistake
 * fails when the config is loaded.
 */
export function validateSources(sources: readonly UpstreamSource[]): void {
  const sourceNames = new Set<string>();
  const packageNames = new Set<string>();
  for (const source of sources) {
    if (sourceNames.has(source.name)) {
      throw new Error(`vendor/sources.ts: duplicate source name "${source.name}"`);
    }
    sourceNames.add(source.name);
    if (!source.origin.url || !source.origin.ref) {
      throw new Error(`vendor/sources.ts: source "${source.name}" missing origin url/ref`);
    }
    for (const pkg of source.packages) {
      if (packageNames.has(pkg.name)) {
        throw new Error(`vendor/sources.ts: duplicate package name "${pkg.name}" across sources`);
      }
      packageNames.add(pkg.name);
      if (!pkg.libPath) {
        throw new Error(`vendor/sources.ts: package "${pkg.name}" missing libPath`);
      }
      if (pkg.compareApi === false && !pkg.apiExcludedReason) {
        throw new Error(
          `vendor/sources.ts: package "${pkg.name}" sets compareApi: false without an apiExcludedReason`,
        );
      }
      if (pkg.compareTests === false && !pkg.testsExcludedReason) {
        throw new Error(
          `vendor/sources.ts: package "${pkg.name}" sets compareTests: false without a testsExcludedReason`,
        );
      }
    }
  }
}

/**
 * The active version directory of a source: `versionDir` of the ref the
 * lockfile pins (`sources.test.ts` holds `origin.ref` equal to the lockfile's
 * `ref`). Every resolver below reads the tree through it, and so does
 * `vendor:recite`, so a citation is rewritten to exactly the directory the
 * comparers read. A candidate fetched beside it with `vendor:fetch --ref` is
 * never active.
 */
export function activeVersion(source: UpstreamSource): string {
  return versionDir(source.origin.ref);
}

export type VendoredTree = ReturnType<typeof vendoredTree>;

/** The resolvers over `sources`, whose clones hang off the absolute `vendorDir`. */
export function vendoredTree(sources: readonly UpstreamSource[], vendorDir: string) {
  const sourceRoot = (source: UpstreamSource): string =>
    join(vendorDir, source.name, activeVersion(source));

  /** Each package `picks` answers a value for, by name. */
  const manifest = <T>(
    picks: (pkg: PackageEntry, root: string) => T | undefined,
  ): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const source of sources) {
      for (const pkg of source.packages) {
        const value = picks(pkg, sourceRoot(source));
        if (value !== undefined) out[pkg.name] = value;
      }
    }
    return out;
  };

  /**
   * Absolute path of `rel` inside a vendored source's clone root
   * (`resolveSourcePath("rails", "activerecord/test/schema")`), for the dirs no
   * package's `libPath` / `testPath` names. Throws on unknown name.
   */
  const resolveSourcePath = (sourceName: string, rel: string = ""): string => {
    const found = sources.find((s) => s.name === sourceName);
    if (!found) throw new Error(`vendor/sources.ts: no source named "${sourceName}"`);
    return join(sourceRoot(found), rel);
  };

  /**
   * Absolute path to a vendored package's `lib` (default) or `test` dir. Throws
   * if no source holds the package, or if `kind` is "test" but it has no `testPath`.
   */
  const resolvePath = (packageName: string, kind: "lib" | "test" = "lib"): string => {
    for (const source of sources) {
      const pkg = source.packages.find((p) => p.name === packageName);
      if (pkg === undefined) continue;
      const dir = kind === "test" ? pkg.testPath : pkg.libPath;
      if (!dir) throw new Error(`vendor/sources.ts: package "${packageName}" has no testPath`);
      return resolve(sourceRoot(source), dir);
    }
    throw new Error(`vendor/sources.ts: no package named "${packageName}"`);
  };

  /**
   * Each package's `extraLibPaths`, and every `railtiePaths` file under
   * `trailties`, read from the root `rootOf` gives its source.
   */
  const libExtraPathsUnder = (
    of: readonly UpstreamSource[],
    rootOf: (source: UpstreamSource) => string,
  ): Record<string, string[]> => {
    const out: Record<string, string[]> = {};
    for (const source of of) {
      const root = rootOf(source);
      const add = (pkg: string, paths: readonly string[]): void => {
        (out[pkg] ??= []).push(
          ...paths.map((p) => {
            const [dir, kept] = p.split("/./");
            return kept === undefined ? resolve(root, p) : `${resolve(root, dir)}/./${kept}`;
          }),
        );
      };
      for (const pkg of source.packages) {
        if (pkg.compareApi === false) continue;
        if (pkg.extraLibPaths) add(pkg.name, pkg.extraLibPaths);
        if (pkg.railtiePaths) add("trailties", pkg.railtiePaths);
      }
    }
    return out;
  };

  /**
   * The lib dirs, entry files and extra paths that extract `source` alone, read from
   * `cloneRoot`. A source that has railtie files, or is trailties' own, also
   * extracts trailties with every other source's railtie file, read from its
   * vendored root, so trailties is never compared with a part of itself.
   */
  const targetLibPaths = (
    source: UpstreamSource,
    cloneRoot: string,
  ): {
    libPaths: Record<string, string>;
    entryFiles: Record<string, string>;
    extraPaths: Record<string, string[]>;
  } => {
    const rootOf = (s: UpstreamSource): string =>
      s.name === source.name ? cloneRoot : sourceRoot(s);
    const libPaths: Record<string, string> = {};
    const entryFiles: Record<string, string> = {};
    const add = (pkg: PackageEntry, root: string): void => {
      if (pkg.compareApi === false) return;
      libPaths[pkg.name] = join(root, pkg.libPath);
      if (pkg.libEntryFile) entryFiles[pkg.name] = join(root, pkg.libEntryFile);
    };
    for (const pkg of source.packages) add(pkg, cloneRoot);
    const extraPaths = libExtraPathsUnder([source], rootOf);
    if (libPaths.trailties || extraPaths.trailties) {
      for (const s of sources) {
        for (const pkg of s.packages) if (pkg.name === "trailties") add(pkg, rootOf(s));
      }
      const hosted = libExtraPathsUnder(sources, rootOf).trailties;
      if (hosted) extraPaths.trailties = hosted;
    }
    return { libPaths, entryFiles, extraPaths };
  };

  return {
    sourceRoot,
    resolvePath,
    resolveSourcePath,
    targetLibPaths,
    /** Absolute path to a vendored source's clone root. Throws on unknown name. */
    vendoredRoot: (sourceName: string): string => resolveSourcePath(sourceName),
    /** Every package whose `compareApi` flag is not false. */
    apiComparePackages: (): string[] =>
      sources
        .flatMap((s) => s.packages)
        .filter((p) => p.compareApi !== false)
        .map((p) => p.name),
    /** Package → absolute lib directory: extract-ruby-api.rb's `LIB_PATHS_JSON`. */
    libPathsManifest: (): Record<string, string> =>
      manifest((pkg, root) => (pkg.compareApi === false ? undefined : resolve(root, pkg.libPath))),
    /** Package → absolute `libEntryFile`: extract-ruby-api.rb's `LIB_ENTRY_FILES_JSON`. */
    libEntryFilesManifest: (): Record<string, string> =>
      manifest((pkg, root) =>
        pkg.compareApi === false || !pkg.libEntryFile ? undefined : resolve(root, pkg.libEntryFile),
      ),
    /**
     * Package → absolute `extraLibPaths` directories and hosted `railtiePaths`
     * files: extract-ruby-api.rb's `LIB_EXTRA_PATHS_JSON`.
     */
    libExtraPathsManifest: (): Record<string, string[]> => libExtraPathsUnder(sources, sourceRoot),
    /** Package → absolute test directory: extract-ruby-tests.rb's `TEST_PATHS_JSON`. */
    testPathsManifest: (): Record<string, string> =>
      manifest((pkg, root) =>
        !pkg.testPath || pkg.compareTests === false ? undefined : resolve(root, pkg.testPath),
      ),
    /** Package → absolute `extraTestPaths`: extract-ruby-tests.rb's `TEST_EXTRA_PATHS_JSON`. */
    testExtraPathsManifest: (): Record<string, string[]> =>
      manifest((pkg, root) =>
        !pkg.testPath || pkg.compareTests === false
          ? undefined
          : pkg.extraTestPaths?.map((p) => resolve(root, p)),
      ),
  };
}
