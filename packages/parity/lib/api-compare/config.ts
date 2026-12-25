import * as path from "path";

import { ROOT_DIR, parityConfig } from "../root.js";
import {
  enrolledUnits,
  libPathsFromConfig,
  packageDir,
  packageRegisterDir,
  type ParityConfig,
  type ParityGate,
  type ParityPackage,
} from "../config.js";
import { generatedManifestDir, outputDir } from "../output-dir.js";

export const SCRIPT_DIR = import.meta.dirname;
export { ROOT_DIR };
export const OUTPUT_DIR = outputDir("api-compare");

/**
 * Every package `parity.config.ts` compares: each `sources` package whose
 * `compareApi` is not `false`, then each package naming its own `rubyRoot`.
 */
export const PACKAGES: readonly string[] = Object.keys(libPathsFromConfig(parityConfig, ROOT_DIR));

/**
 * Packages the TS extractor reads but the Rails comparison never scores: they
 * have no gem on the other side, so coverage, arity and call parity over them
 * are meaningless questions.
 *
 * `ruby-compat` is a port of Ruby, not of Rails (RFC 0129), and its README
 * states plainly that `parity:api` never enrolls it — permanently. It is here
 * only so `parity:api:extra` can COUNT it: every TS file in it lands in the
 * `rubyFile === null` slice, so every public name scores novel, which makes the
 * extra-surface mark an exact measure of how much MRI surface has been ported.
 * That count is what enforces the package's "only what trails actually calls"
 * rule mechanically instead of by review.
 *
 * Deliberately NOT folded into {@link PACKAGES}: that list is the Rails-parity
 * population, and adding a Ruby port to it would put a package with no gem into
 * every coverage denominator in the repo.
 */
export const TS_ONLY_PACKAGES: readonly string[] = parityConfig.packages
  .filter((pkg) => !PACKAGES.includes(pkg.name))
  .map((pkg) => pkg.name);

/** Every package `extract-ts-api.ts` walks: the Rails population plus the Ruby ports. */
export const TS_EXTRACT_PACKAGES: readonly string[] = [...PACKAGES, ...TS_ONLY_PACKAGES];

/** The package → directory mapping where the two differ, read off each `tsRoot`. */
export const PACKAGE_DIR_OVERRIDES: Record<string, string> = Object.fromEntries(
  parityConfig.packages
    .filter((pkg) => packageDir(pkg) !== ".")
    .map((pkg) => [pkg.name, path.posix.basename(packageDir(pkg))] as const)
    .filter(([name, dir]) => name !== dir),
);

/**
 * Inverse of PACKAGE_DIR_OVERRIDES: directory name → api-compare package keys.
 * Derived automatically so the two maps can't drift.
 * Used when resolving an npm dep name (e.g. `@blazetrails/actionpack`) to the
 * logical package keys used in the TS manifest.
 */
export const DIR_TO_PACKAGES: Record<string, string[]> = Object.entries(
  PACKAGE_DIR_OVERRIDES,
).reduce<Record<string, string[]>>(
  (acc, [pkg, dir]) => {
    (acc[dir] ??= []).push(pkg);
    return acc;
  },
  // A dir can host both a package of its own name and overriding pseudo-packages
  // (`activerecord` + `activerecord-test-support`); seed the self-mapping so
  // resolving the npm dep `@blazetrails/activerecord` doesn't lose `activerecord`.
  Object.fromEntries(
    TS_EXTRACT_PACKAGES.filter((pkg) => !PACKAGE_DIR_OVERRIDES[pkg]).map((pkg) => [pkg, [pkg]]),
  ),
);

/** The other units compared out of the directory `pkg` is compared out of. */
export function siblingUnits(pkg: string): string[] {
  const units = DIR_TO_PACKAGES[PACKAGE_DIR_OVERRIDES[pkg] ?? pkg] ?? [];
  return units.filter((unit) => unit !== pkg);
}

/**
 * Packages that pair against a framework's *test* helpers rather than its lib.
 * They live inside another package's src dir and are not part of anyone's
 * dependency surface, so `blazetrailsDepKeys` filters them out of sibling
 * packages' entity index — a Rails lib method must never satisfy its
 * inheritance/arity lookup against a test helper.
 */
export const TEST_SUPPORT_PACKAGES = new Set(["activerecord-test-support"]);

/**
 * A `packages/<pkg>/src/test-helpers/**` file — test support with no Rails
 * counterpart, the way `src/support/**` sits outside both compare populations
 * (see {@link TEST_SUPPORT_PACKAGES}).
 *
 * The call-set and call-argument gates resolve a Ruby callee name by asking
 * whether that name is a ported method taking arguments anywhere in the package
 * (compare.ts#resolvePortedWithArgsSigs), so a helper standing in for a Ruby
 * core method puts its name into that population and makes UNRELATED source
 * files flag. Observed in PR #7015: adding `arel/test/support/uniq.ts` — the
 * sibling of `must-be-like.ts` — surfaced a new `uniq` row on
 * `nodes/bound-sql-literal.ts`, a file nothing had changed, whose port spells
 * `bound_sql_literal.rb:20-21`'s dedupe as `[...new Set(...)]`.
 *
 * Matched on the FIRST path segment only — the extractor's file keys are
 * relative to the package src dir, and `test-helpers` at depth is a Rails
 * directory the port mirrors (`action_dispatch/system_testing/test_helpers/`),
 * not trails test support.
 */
export function isTestHelperFile(file: string): boolean {
  return file.split(/[/\\]/)[0] === "test-helpers";
}

/** The package → src subdirectory, under `lib/`, where a package shares its dir. */
export const PACKAGE_SRC_SUBDIR: Record<string, string> = Object.fromEntries(
  parityConfig.packages.flatMap((pkg) => {
    const [, dir, root, ...sub] = pkg.tsRoot.split("/");
    return root === "lib" && sub.length > 0 && dir !== pkg.name ? [[pkg.name, sub.join("/")]] : [];
  }),
);

/**
 * Src dirs of the packages nested inside `pkg`'s own src dir. The container's
 * extraction walk skips them so each file lands in exactly one package manifest
 * (`activerecord` must not also extract a nested dir that belongs to
 * `activerecord-test-support`).
 *
 * Actionpack's four packages are siblings under `src/`, with no package rooted
 * at `src/` itself, so nothing is excluded there.
 */
export function overlappingSubDirs(pkg: string): string[] {
  const own = packageSrcDir(pkg);
  return [
    ...PACKAGES.filter((other) => other !== pkg)
      .map(packageSrcDir)
      .filter((dir) => dir.startsWith(own + path.sep)),
    ...(UNSCORED_SUBDIRS[pkg] ?? []).map((sub) => path.join(own, sub)),
  ];
}

/**
 * Dirs inside a package's src that no package scores: a gem port's files
 * still awaiting their move into the gem's own package (RFC 0254's
 * `mysql2-client-result-statement-move-to-the-package` empties
 * `activerecord/lib/mysql2`).
 */
export const UNSCORED_SUBDIRS: Record<string, string[]> = {
  activerecord: ["mysql2"],
};

/** A package's extraction roots, as the freshness guards need them. */
export interface PackageRoots {
  /** Directory name under `packages/` — several packages can share one. */
  dir: string;
  /** Exactly the tree the extractor compiles (`packageSrcDir`). */
  srcDir: string;
  /** The declarations siblings resolve this package's imports through. */
  distDir: string;
  /** The project `tsc --build` compiles — the freshness guard's oracle. */
  configPath: string;
}

/**
 * The extraction roots of every package `parity:api` actually extracts.
 *
 * Derived from `TS_EXTRACT_PACKAGES` rather than a `packages/` listing so the
 * freshness guards see the same tree the extractor does: workspaces that are not
 * api-compared (`activerecord-cli`, `trails-tsc`, `website`, …)
 * cannot affect the TS manifest and so must not be able to block a run.
 */
export function apiComparePackageRoots(): PackageRoots[] {
  return TS_EXTRACT_PACKAGES.map((pkg) => {
    const dir = PACKAGE_DIR_OVERRIDES[pkg] ?? pkg;
    return {
      dir,
      srcDir: packageSrcDir(pkg),
      distDir: path.join(packageDirPath(dir), "dist"),
      configPath: path.join(packageDirPath(dir), "tsconfig.json"),
    };
  });
}

/**
 * A Rails application ported as an example app: its TS tree sits under
 * `examples/<app>`, mirroring the vendored app's `app/` directory.
 */
export const APP_PACKAGE_ROOTS: Record<string, string> = {
  chat: "examples/chat",
};

/** A gem an example app ships beside it, under `examples/<app>/packages/<dir>`. */
export const APP_GEM_ROOTS: Record<string, string> = {
  "platform-agent": "examples/chat/packages/platform-agent",
  surfguard: "examples/chat/packages/surfguard",
};

const ROOT_PACKAGE = parityConfig.packages.find((pkg) => packageDir(pkg) === ".");

/** A one-gem repository's package, whose directory is the root; `undefined` with a `packages/`. */
export const ROOT_PACKAGE_NAME: string | undefined = ROOT_PACKAGE?.name;

/** How a message names the register `file`, which `packageRegisterDir` places. */
export function registerLabel(file: string): string {
  return `${ROOT_PACKAGE ? packageRegisterDir(ROOT_PACKAGE) : "packages/<pkg>/parity"}/${file}`;
}

/** How a message names the body pins of `dir`, which no `registerDir` moves. */
export function bodyPinsLabel(dir: string): string {
  return `${ROOT_PACKAGE ? "" : `packages/${dir}/`}parity/body-pins.json`;
}

/** The compared packages `gate` holds: every one no package config exempts from it. */
export function gatedPackages(gate: ParityGate): readonly string[] {
  return enrolledUnits(parityConfig, gate).filter((name) => PACKAGES.includes(name));
}

/** The units whose package config sets `key` to `value`. */
export function unitsWith<K extends keyof ParityPackage>(
  key: K,
  value: ParityPackage[K],
): readonly string[] {
  return parityConfig.packages.filter((unit) => unit[key] === value).map((unit) => unit.name);
}

/** The root-relative source and test directories of {@link ROOT_PACKAGE_NAME}, else none. */
export const ROOT_PACKAGE_DIRS: readonly string[] = [ROOT_PACKAGE?.tsRoot, ROOT_PACKAGE?.testRoot]
  .filter((dir) => dir !== undefined)
  .map((dir) => dir.replace(/\/$/, ""));

/** The root-relative directories every package's files sit under. */
export const PACKAGE_TREES: readonly string[] = ROOT_PACKAGE ? ROOT_PACKAGE_DIRS : ["packages"];

/** The absolute directory of the package checked out as `dir`. */
export function packageDirPath(dir: string): string {
  if (dir === ROOT_PACKAGE_NAME) return ROOT_DIR;
  const gem = APP_GEM_ROOTS[dir];
  return gem ? path.join(ROOT_DIR, gem) : path.join(ROOT_DIR, "packages", dir);
}

export function packageRootDir(pkg: string): string {
  const app = APP_PACKAGE_ROOTS[pkg];
  if (app) return path.join(ROOT_DIR, app);
  return packageDirPath(PACKAGE_DIR_OVERRIDES[pkg] ?? pkg);
}

export function packageSrcDir(pkg: string): string {
  const tsRoot = parityConfig.packages.find((p) => p.name === pkg)?.tsRoot;
  return path.join(ROOT_DIR, tsRoot ?? path.join("packages", pkg, "lib"));
}

/**
 * The api-compare packages `packages/parity/lib/api-compare/build-rails-privates-manifest.ts`
 * projects Rails visibility onto: those `parity.config.ts` marks `privates`.
 * The ports with no Ruby side at all are listed in `PACKAGES_OUTSIDE_MANIFEST`.
 */
export const MANIFEST_PACKAGES: readonly string[] = parityConfig.packages
  .filter((pkg) => pkg.privates === true)
  .map((pkg) => pkg.name);

/**
 * Ports permanently outside `packages/parity/eslint/rails-private-methods.json`, because there
 * is no Ruby source the privates projection can run over:
 *
 * - `date` — api-compared, but its Ruby `Date`/`DateTime` surface lives in C
 *   (`ext/date/date_core.c`), so the extractor sees almost no method
 *   visibilities to project.
 * - `html-sanitizer`, `activerecord-cli` — not vendored sources at all; they
 *   have no gem counterpart in `vendor/`.
 *
 * A rule that demands a `@noRailsEquivalent` receipt for an `@internal` tag
 * with no manifest backing MUST subtract these: for them "no Rails counterpart"
 * and "not covered by the manifest" are the same state, so it has no basis to
 * ask.
 */
export const PACKAGES_OUTSIDE_MANIFEST = ["date", "html-sanitizer", "activerecord-cli"] as const;

/**
 * Manifest package → repo-relative POSIX src dir, derived from `packageSrcDir`
 * rather than hand-copied in the manifest builder. It lives here so the two can
 * never drift: the builder's own copy spelled `actiondispatch` /
 * `actioncontroller` against the real `action-dispatch` / `action-controller`,
 * which voided every actionpack key in `packages/parity/eslint/rails-private-methods.json` and
 * with it the `rails-private-jsdoc` rule for the whole package.
 *
 * Forward slashes because the ESLint rule looks entries up by
 * `path.relative(...).split(path.sep).join("/")`.
 */
export const PACKAGE_DIRS: Record<string, string> = Object.fromEntries(
  MANIFEST_PACKAGES.map((pkg) => [
    pkg,
    path.relative(ROOT_DIR, packageSrcDir(pkg)).split(path.sep).join("/"),
  ]),
);

/** What the Rails manifest builders read and where they write, for one loaded config. */
export interface ManifestRoot {
  /** The directory the config sits in. */
  root: string;
  /** Package name → absolute Ruby source root (`libPathsFromConfig`). */
  libPaths: Record<string, string>;
  /** Manifest package → config-relative POSIX TS source dir. */
  packageDirs: Record<string, string>;
  railsApiPath: string;
  /** Absolute directory the committed ESLint manifests are written to. */
  manifestDir: string;
  /** Absolute directory the gitignored ones are written to. */
  generatedManifestDir: string;
}

/**
 * The {@link ManifestRoot} of a config loaded from `root` whose extract is in
 * `outputDir`: every package it lists is a manifest package.
 */
export function manifestRootOf(
  config: ParityConfig,
  root: string,
  outputDir: string,
): ManifestRoot {
  const manifestDir = path.resolve(root, config.eslintManifestDir);
  return {
    root,
    libPaths: libPathsFromConfig(config, root),
    packageDirs: Object.fromEntries(config.packages.map((pkg) => [pkg.name, pkg.tsRoot])),
    railsApiPath: path.join(outputDir, "rails-api.json"),
    manifestDir,
    generatedManifestDir: manifestDir,
  };
}

/** The packages a manifest build over all of `loaded` reads from `rails-api.json`. */
export function manifestUnits(
  loaded: Pick<ManifestRoot, "libPaths" | "packageDirs">,
): readonly string[] {
  return Object.keys(loaded.packageDirs).filter((pkg) => Object.hasOwn(loaded.libPaths, pkg));
}

/** This checkout's {@link ManifestRoot}, over {@link PACKAGE_DIRS}. */
export const MANIFEST_ROOT: ManifestRoot = {
  ...manifestRootOf(parityConfig, ROOT_DIR, OUTPUT_DIR),
  packageDirs: PACKAGE_DIRS,
  generatedManifestDir: generatedManifestDir(
    path.resolve(ROOT_DIR, parityConfig.eslintManifestDir),
  ),
};

/**
 * Classes whose readers a class-body `Klass.attribute("name")` call generates,
 * keyed `<file relative to the package source dir>:<class>`. The extractor
 * credits each literal name as a bodied member, the TS twin of the gem's
 * `attribute` macro (`vendor/mini_magick/v5.3.1/lib/mini_magick/image.rb:118`).
 * An explicit list, so no other class's `attribute` call can move a credit.
 */
export const ATTRIBUTE_MACRO_CLASSES: ReadonlySet<string> = new Set(["image.ts:Image"]);
