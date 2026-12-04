import { access } from "fs/promises";
import * as path from "path";
import { pathToFileURL } from "url";

import type { UpstreamSource } from "../../../vendor/sources.js";

/**
 * The config file names the engine resolves, as ESLint and Vitest resolve
 * theirs (RFC 0272). `.mts` is the spelling a CommonJS package root needs.
 */
export const PARITY_CONFIG_FILES = ["parity.config.ts", "parity.config.mts"] as const;

/** One compared package: what the engine extracts, where, and where its registers live. */
export interface ParityPackage {
  /** The compare key every manifest, mark and report is keyed by. */
  name: string;
  /** Repo-relative TS source root: exactly the tree the extractor compiles. */
  tsRoot: string;
  /**
   * Repo-relative Ruby lib root. Omitted, it is the `libPath` of the
   * `sources` package of the same name; `null` marks a TS-only package with
   * no gem on the other side, which the extractor walks and no compare scores.
   */
  rubyRoot?: string | null;
  /** The top-level Ruby namespaces the package ports. */
  namespaces: readonly string[];
  /** Repo-relative directory of the package's registers. */
  registerDir: string;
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
}

export interface ParityConfig {
  /** The vendored Ruby trees and their active versions. */
  sources: readonly UpstreamSource[];
  packages: readonly ParityPackage[];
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
