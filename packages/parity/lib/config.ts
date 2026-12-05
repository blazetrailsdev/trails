import { access } from "fs/promises";
import * as path from "path";
import { pathToFileURL } from "url";

import { activeVersion, type UpstreamSource } from "../../../vendor/sources.js";

/**
 * The config file names the engine resolves, as ESLint and Vitest resolve
 * theirs (RFC 0272).
 */
export const PARITY_CONFIG_FILES = ["parity.config.ts"] as const;

/**
 * One TS package the engine extracts. A package named in `sources` is compared
 * against its Ruby side; any other is TS-only, walked and never scored.
 */
export interface ParityPackage {
  /** The compare key every manifest, mark and report is keyed by. */
  name: string;
  /** Repo-relative TS source root: exactly the tree the extractor compiles. */
  tsRoot: string;
  /**
   * Repo-relative TS test root (trailing slash): a test file's path is taken
   * relative to it when it is paired with its Ruby test file.
   */
  testRoot?: string;
  /**
   * Repo-relative globs of the test files test-compare reads. Omitted, a
   * package with a `testRoot` reads `**\/*.test.ts` and its shared
   * `**\/behaviors/*-behavior.ts` under it; one with neither is not test-compared.
   */
  testGlobs?: readonly string[];
  /** Projected onto by the Rails privates manifest (`build-rails-privates-manifest.ts`). */
  privates?: boolean;
  /**
   * Config-relative Ruby source root the Ruby extractor reads. Omitted, it is
   * the `libPath` of the `sources` package of the same name.
   */
  rubyRoot?: string;
  /**
   * The Ruby namespaces (register keys such as `actiondispatch`) this package
   * ports. Omitted, the package ports the one namespace of its own name.
   */
  rubyNamespaces?: readonly string[];
  /**
   * Config-relative directory holding the package's registers. Omitted, it is
   * `parity/` beside the package's `package.json`.
   */
  registerDir?: string;
}

/** The trails path and name tables, layered over the engine's language-level rules. */
export interface ParityConventions {
  /** Directory and basename aliases applied before kebab-casing a Ruby path. */
  pathSegmentAliases: Readonly<Record<string, string>>;
}

/** One package list per gate. Every list is only-grow. */
export interface ParityEnrollment {
  /** Packages whose protocol-name definitions are scored (RFC 0156). */
  protocolDefinition: readonly string[];
  /** Packages whose Ruby calls to a protocol name are mapped in the call gate. */
  protocolCall: readonly string[];
  /** Packages `parity:api:ruby-compat-calls` holds (`lint-ruby-compat-calls.ts`). */
  rubyCompatCalls: readonly string[];
  /** Package directories `parity:api:naming-shape` holds (RFC 0208). */
  namingShape: readonly string[];
  /** Packages whose `naming` call-argument rows are gated (RFC 0153). */
  callArgsNaming: readonly string[];
}

export interface ParityConfig {
  /** The vendored Ruby trees and their active versions. */
  sources: readonly UpstreamSource[];
  packages: readonly ParityPackage[];
  conventions?: ParityConventions;
  enrollment?: ParityEnrollment;
}

/** Identity: types a `parity.config.ts` default export. */
export function defineParityConfig(config: ParityConfig): ParityConfig {
  return config;
}

/**
 * The nearest `parity.config.ts` (or `.mts`) at or above `cwd`, or `null`
 * when no directory up to the filesystem root holds one.
 */
export async function findParityConfig(cwd: string): Promise<string | null> {
  let dir = path.resolve(cwd);
  for (;;) {
    for (const name of PARITY_CONFIG_FILES) {
      const candidate = path.join(dir, name);
      if (
        await access(candidate).then(
          () => true,
          () => false,
        )
      )
        return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Imports the nearest `parity.config.ts` at or above `cwd` and answers its default export. */
export async function loadParityConfig(cwd: string): Promise<ParityConfig> {
  const file = await findParityConfig(cwd);
  if (file === null) throw new Error(`no parity.config.ts found at or above ${cwd}`);
  const mod = (await import(pathToFileURL(file).href)) as { default?: ParityConfig };
  if (mod.default === undefined) throw new Error(`${file} has no default export`);
  return mod.default;
}

/** The test files `pkg` declares, as repo-relative globs. */
export function packageTestGlobs(pkg: ParityPackage): readonly string[] {
  if (pkg.testGlobs) return pkg.testGlobs;
  if (pkg.testRoot === undefined) return [];
  return [`${pkg.testRoot}**/*.test.ts`, `${pkg.testRoot}**/behaviors/*-behavior.ts`];
}

/**
 * The absolute Ruby source root of `pkg`, for a config whose file sits in
 * `root`: its `rubyRoot`, else its `sources` package's `libPath` inside the
 * active vendored tree. `null` for a TS-only package.
 */
export function packageRubyRoot(
  config: ParityConfig,
  root: string,
  pkg: ParityPackage,
): string | null {
  if (pkg.rubyRoot !== undefined) return path.resolve(root, pkg.rubyRoot);
  for (const source of config.sources) {
    const sourcePkg = source.packages.find((candidate) => candidate.name === pkg.name);
    if (sourcePkg === undefined) continue;
    return path.resolve(root, "vendor", source.name, activeVersion(source), sourcePkg.libPath);
  }
  return null;
}

/** The Ruby namespaces `pkg` ports. */
export function packageRubyNamespaces(pkg: ParityPackage): readonly string[] {
  return pkg.rubyNamespaces ?? [pkg.name];
}

/** The config-relative directory holding `pkg`'s registers. */
export function packageRegisterDir(pkg: ParityPackage): string {
  return pkg.registerDir ?? `packages/${pkg.tsRoot.split("/")[1]}/parity`;
}

/**
 * Package name → absolute Ruby source root for every package the config
 * compares: the `LIB_PATHS_JSON` the Ruby extractor reads. A `sources` package
 * with `compareApi: false` is left out, as is a TS-only package.
 */
export function libPathsFromConfig(config: ParityConfig, root: string): Record<string, string> {
  const byName = new Map(config.packages.map((pkg) => [pkg.name, pkg]));
  const sourceNames = new Set(
    config.sources.flatMap((source) => source.packages.map((p) => p.name)),
  );
  const out: Record<string, string> = {};
  for (const source of config.sources) {
    for (const sourcePkg of source.packages) {
      if (sourcePkg.compareApi === false) continue;
      const pkg = byName.get(sourcePkg.name) ?? { name: sourcePkg.name, tsRoot: "" };
      out[pkg.name] = packageRubyRoot(config, root, pkg)!;
    }
  }
  for (const pkg of config.packages) {
    if (sourceNames.has(pkg.name) || pkg.rubyRoot === undefined) continue;
    out[pkg.name] = path.resolve(root, pkg.rubyRoot);
  }
  return out;
}
