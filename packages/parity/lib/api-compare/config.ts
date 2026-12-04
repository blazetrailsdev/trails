import * as path from "path";

import { apiComparePackages } from "../../../../vendor/sources.js";

export const SCRIPT_DIR = import.meta.dirname;
export const ROOT_DIR = path.resolve(SCRIPT_DIR, "../../../..");
export const OUTPUT_DIR = path.join(SCRIPT_DIR, "output");

/**
 * Derived from vendor/sources.ts (single source of truth). Package entries
 * with `compareApi: false` are filtered out — vendored for test-compare
 * but excluded from api-compare. The flag exists for cases where the
 * extractor can't yet handle a gem's idioms; today no source sets it.
 */
export const PACKAGES = apiComparePackages();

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
export const TS_ONLY_PACKAGES = ["ruby-compat"] as const;

/** Every package `extract-ts-api.ts` walks: the Rails population plus the Ruby ports. */
export const TS_EXTRACT_PACKAGES: readonly string[] = [...PACKAGES, ...TS_ONLY_PACKAGES];

/** Override package → directory mapping when they differ */
export const PACKAGE_DIR_OVERRIDES: Record<string, string> = {
  actiondispatch: "actionpack",
  actioncontroller: "actionpack",
  abstractcontroller: "actionpack",
  actionpackversion: "actionpack",
  "activerecord-test-support": "activerecord",
  "rails-dom-testing": "actionview",
  racc: "ruby-compat",
  "rails-html-sanitizer": "html-sanitizer",
  loofah: "html-sanitizer",
  crass: "html-sanitizer",
  erubi: "tse-compiler",
  "turbo-rails": "turbo",
  "stimulus-rails": "stimulus",
};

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

/** Override package → src subdirectory when package shares a dir */
export const PACKAGE_SRC_SUBDIR: Record<string, string> = {
  actiondispatch: "action-dispatch",
  actioncontroller: "action-controller",
  abstractcontroller: "abstract-controller",
  actionpackversion: "action-pack",
  "rails-dom-testing": "rails-dom-testing",
  racc: "racc",
  loofah: "loofah",
  crass: "crass",
};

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
      distDir: path.join(packageRootDir(pkg), "dist"),
      configPath: path.join(packageRootDir(pkg), "tsconfig.json"),
    };
  });
}

/** A package whose sources sit outside its directory's library root (RFC 0223). */
export const PACKAGE_SRC_ROOT_OVERRIDES: Record<string, string> = {
  "activerecord-test-support": "test/support",
};

/**
 * A Rails application ported as an example app: its TS tree sits under
 * `examples/<app>`, mirroring the vendored app's `app/` directory.
 */
export const APP_PACKAGE_ROOTS: Record<string, string> = {
  campfire: "examples/campfire",
};

export function packageRootDir(pkg: string): string {
  const app = APP_PACKAGE_ROOTS[pkg];
  if (app) return path.join(ROOT_DIR, app);
  return path.join(ROOT_DIR, "packages", PACKAGE_DIR_OVERRIDES[pkg] ?? pkg);
}

export function packageSrcDir(pkg: string): string {
  if (APP_PACKAGE_ROOTS[pkg]) return path.join(packageRootDir(pkg), "app");
  const dirName = PACKAGE_DIR_OVERRIDES[pkg] ?? pkg;
  const root = PACKAGE_SRC_ROOT_OVERRIDES[pkg];
  if (root) return path.join(ROOT_DIR, "packages", dirName, root);
  const subDir = PACKAGE_SRC_SUBDIR[pkg];
  return subDir
    ? path.join(ROOT_DIR, "packages", dirName, "lib", subDir)
    : path.join(ROOT_DIR, "packages", dirName, "lib");
}

/**
 * The api-compare packages `packages/parity/lib/api-compare/build-rails-privates-manifest.ts` projects
 * Rails visibility onto — every api-compared package of a Rails framework,
 * actionpack's four included, plus the four gem ports whose gem source is
 * vendored and extracted (`rack`, `rack-session`, `globalid`, `i18n`,
 * `did-you-mean`).
 *
 * This is `PACKAGES` in full: a package is projectable exactly when the Ruby
 * extractor runs over its vendored source, which is what `compareApi !== false`
 * already means. The ports with no Ruby side at all are listed in
 * `PACKAGES_OUTSIDE_MANIFEST`.
 */
export const MANIFEST_PACKAGES = [
  "arel",
  "activemodel",
  "activerecord",
  "activesupport",
  "actiondispatch",
  "actioncontroller",
  "abstractcontroller",
  "actionpackversion",
  "actionview",
  "actioncable",
  "activejob",
  "actionmailer",
  "actionmailbox",
  "actiontext",
  "activestorage",
  "trailties",
  "rack",
  "rack-cors",
  "rack-proxy",
  "rack-session",
  "rack-cache",
  "rack-test",
  "warden",
  "rackup",
  "globalid",
  "i18n",
  "did-you-mean",
  "bcrypt",
  "msgpack",
  "mysql2",
  "pg",
  "sqlite3",
  "thor",
  "mail",
  "libxml-ruby",
  "listen",
  "mini-mime",
  "net-smtp",
  "rake",
  "zeitwerk",
  "vite-assets",
  "vite-trails",
] as const;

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

/**
 * Classes whose readers a class-body `Klass.attribute("name")` call generates,
 * keyed `<file relative to the package source dir>:<class>`. The extractor
 * credits each literal name as a bodied member, the TS twin of the gem's
 * `attribute` macro (`vendor/mini_magick/v5.3.1/lib/mini_magick/image.rb:118`).
 * An explicit list, so no other class's `attribute` call can move a credit.
 */
export const ATTRIBUTE_MACRO_CLASSES: ReadonlySet<string> = new Set(["image.ts:Image"]);
