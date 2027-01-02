import { existsSync, readdirSync } from "fs";
import { access, open } from "fs/promises";
import * as path from "path";
import { pathToFileURL } from "url";

import { isAppParityConfig } from "@blazetrails/app-parity/config";
import type { SkipGroup } from "@blazetrails/app-parity/ruby-conventions";

import type { UnportedFile } from "./unported-files/types.js";
import { activeVersion, validateSources, type UpstreamSource } from "./vendored-sources.js";

export type { SkipGroup };
export type { UpstreamSource } from "./vendored-sources.js";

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
   * `parity/` in the `packages/<dir>/` the `tsRoot` sits under.
   */
  registerDir?: string;
  /**
   * How the extra-surface gate holds the unit (`extra-surface-mark.ts`).
   * Omitted, a compared unit is held to its mark row, and a TS-only one is not held.
   */
  extraSurface?: ExtraSurfaceMode;
  /** Its class paths are seated beside each class, not in a table: `parity:class-paths`. */
  classPathSeats?: boolean;
  /** Its extras are credited from its own Ruby names, not every gem's. */
  ownMovedCredit?: boolean;
  /** The `dist` directory its engine's loader roots, which defines the implicit namespaces there. */
  loaderRoot?: string;
}

const EXTRA_SURFACE_MODES: readonly unknown[] = ["tagged-only", "rowless"];
export type ExtraSurfaceMode = "tagged-only" | "rowless";

/**
 * Like {@link SkipGroup}, but the skip applies *only* within the listed Ruby
 * source files (path relative to the package lib root, as emitted by the
 * comparison) — never globally. Use this when a Ruby method name has a real TS
 * surface in some files but legitimately no counterpart in others, so a global
 * {@link SKIP} entry would silence a genuine gap elsewhere.
 */
export interface ScopedSkipGroup {
  reason: string;
  names: string[];
  rubyFiles: string[];
  /**
   * The TS spelling that IS the faithful port of these names inside
   * `rubyFiles`, when there is one but it isn't the spelling
   * {@link rubyMethodToTs} produces. Set it when the skip is about the *mapped
   * site* being unavailable rather than the method being unported: extra-surface
   * then treats a declaration of this name in those files as allowed rather than
   * novel, exactly as {@link SKIP} names are mirrored file-scoped.
   *
   * Leave unset for a genuinely-absent surface — then a TS declaration of the
   * name stays flagged.
   *
   * An array names a port spread over several TS declarations — a Ruby
   * `attr_reader` + `name=` pair ported as a `getX`/`setX` accessor pair. The
   * method comparison credits the Ruby name only when ALL of them are declared, and
   * extra-surface allows every one of them.
   */
  tsMirrorName?: string | string[];
  /**
   * The packages whose `rubyFiles` the skip names, when a bare file path is
   * not unique across packages: activemodel's `api.rb` and actioncontroller's
   * `api.rb` are two files. Unset, the skip applies in every package.
   */
  packages?: string[];
}

/**
 * A Ruby class that exists only to paper over a gap in the Ruby standard
 * library that JavaScript has no gap in — so there is no TS class to mirror
 * and no TS method to name. Unlike {@link SKIP_GROUPS}, this is class-level:
 * both the method comparison and the inheritance check consult it, so the
 * class is neither expected as a superclass host nor scored for its members.
 *
 * This is deliberately narrow. A class trails simply has not ported yet is a
 * gap and belongs in its package config's `unportedFiles` (whole file) or stays reported.
 */
export interface RubyOnlyClass {
  fqn: string;
  reason: string;
}

/**
 * A group of Ruby method names whose arity is *intentionally* allowed to diverge
 * from the TS port. Like {@link SkipGroup} but scoped: `rubyFiles` restricts the
 * override to the Ruby source files (path relative to the package lib root, as
 * emitted in arity-mismatches.json) where the divergence is documented. Scoping
 * is mandatory so a generic name (`match?`, `parse_float`) suppressed for one
 * package can't silence a real gap in another that happens to share the name.
 */
export interface ArityOverrideGroup {
  reason: string;
  names: string[];
  rubyFiles: string[];
}

/** Ruby files mapped to a TS file the kebab-case path rule does not produce. */
export interface RubyFileTsOverrideGroup {
  /** Why these files are mapped by hand. */
  reason: string;
  /** `<package>:<ruby path>` → TS path relative to the package's TS root. */
  files: Readonly<Record<string, string>>;
}

/** The trails path and name tables, layered over the engine's language-level rules. */
export interface ParityConventions {
  /** Directory and basename aliases applied before kebab-casing a Ruby path. */
  pathSegmentAliases: Readonly<Record<string, string>>;
  /** Ruby files whose TS counterpart does not follow the kebab-case path rule, by reason. */
  rubyFileTsOverrideGroups: readonly RubyFileTsOverrideGroup[];
  /** Ruby value-protocol names scored per definition in enrolled packages. */
  protocolDefinitionNames: readonly string[];
  /** Ruby dispatch and lifecycle hooks scored per definition in enrolled packages. */
  hookDefinitionNames: readonly string[];
  /** Ruby methods never expected to have a TS counterpart, by reason. */
  skipGroups: readonly SkipGroup[];
  /** `TOKEN_RENAMES` in `packages/parity/lib/conventions.ts`. */
  tokenRenames: Readonly<Record<string, string>>;
  /** `TS_CLASS_RENAMES` in `packages/parity/lib/conventions.ts`. */
  tsClassRenames: Readonly<Record<string, string>>;
  /** `PHRASE_RENAMES` in `packages/parity/lib/conventions.ts`. */
  phraseRenames: Readonly<Record<string, string>>;
  /** `RUBY_ONLY_CLASSES` in `packages/parity/lib/conventions.ts`. */
  rubyOnlyClasses: readonly RubyOnlyClass[];
  /** `INHERITANCE_SKIP_CLASSES` in `packages/parity/lib/conventions.ts`. */
  inheritanceSkipClasses: readonly RubyOnlyClass[];
  /** `ARITY_OVERRIDE_GROUPS` in `packages/parity/lib/conventions.ts`. */
  arityOverrideGroups: readonly ArityOverrideGroup[];
  /** Like `skipGroups`, scoped to named Ruby files. */
  scopedSkipGroups: readonly ScopedSkipGroup[];
}

const PARITY_GATES = [
  "protocolDefinition",
  "hookDefinition",
  "protocolCall",
  "rubyCompatCalls",
  "namingShape",
  "callArgsNaming",
  "armThrow",
  "paramNames",
  "extraSurface",
  "extraSurfaceAllowed",
  "inlinedFromBucket",
  "inlinedFromTags",
  "testGates",
] as const;

/**
 * A gate a package config may exempt a unit from. It holds every unit no
 * config exempts ({@link enrolledUnits}).
 *
 * - `protocolDefinition`: scores the unit's protocol-name definitions (RFC 0156).
 * - `hookDefinition`: scores the unit's `method_missing`, `respond_to?` and module-hook definitions.
 * - `protocolCall`: maps the unit's Ruby calls to a protocol name in the call gate.
 * - `rubyCompatCalls`: `parity:api:calls:ruby-compat` (RFC 0129).
 * - `namingShape`: `parity:api:naming-shape` (RFC 0208).
 * - `callArgsNaming`: the `naming` call-argument rows (RFC 0153).
 * - `armThrow`: `parity:api:arms:throws`, the missing-`throw` mark (RFC 0113).
 * - `paramNames`: `parity:api:params` (RFC 0126) and `parity:api:blocks`.
 * - `extraSurface`: `parity:api:extra:gate` (RFC 0117).
 * - `extraSurfaceAllowed`: that gate's `allowed` count.
 * - `inlinedFromBucket`: that gate's `inlinedFrom` count.
 * - `inlinedFromTags`: the missing-tag arm of `parity:api:inlined`.
 * - `testGates`: the gate-mismatch zero of `parity:test --check`.
 */
export type ParityGate = (typeof PARITY_GATES)[number];

/** Why a unit is outside a gate: `PERMANENT`, or the story that brings it in. */
export type ExemptionReceipt = "PERMANENT" | `CONVERGEABLE ${string}`;

/** Gate → exempt unit name → receipt. */
export type ParityExemptions = Partial<
  Record<ParityGate, Readonly<Record<string, ExemptionReceipt>>>
>;

/** A program and its arguments, run with no shell in the root of the repository. */
export type HookCommand = readonly [program: string, ...args: string[]];

/** A generated file the pre-commit hook rewrites when a commit changes its input. */
export interface StagedGenerator {
  run: HookCommand;
  /** Runs the command when the commit stages a repo-relative path it matches. */
  inputs: RegExp;
  /** The files the command writes whole: staged whenever it ran. */
  outputs: RegExp;
  /** The hand-written files it also edits: staged unless they had unstaged edits. */
  edits?: RegExp;
  /** Whether it reads `vendor/`, whose clones must then be there. */
  readsVendor?: true;
}

/** What the git hooks also run; an absent entry's step is left out. */
export interface HooksConfig {
  /** Type-checks the tree and writes the declarations the constant tables are paired against. */
  typecheck?: HookCommand;
  /** Puts the vendored clones a worktree lacks in its `vendor/`. */
  linkVendor?: HookCommand;
  generators?: readonly StagedGenerator[];
}

export interface ParityConfig {
  /** The vendored Ruby trees and their active versions. */
  sources: readonly UpstreamSource[];
  packages: readonly ParityPackage[];
  conventions: ParityConventions;
  /** Every package config's `exempt`, merged ({@link packageExemptions}). */
  exempt: ParityExemptions;
  /**
   * Register directory → the mark gates whose `<gate>-mark.json` it holds, read
   * from the tree ({@link packageMarks}).
   */
  marks: Readonly<Record<string, readonly string[]>>;
  /**
   * Repo-relative directory the parity ESLint rules read their generated
   * manifests from, and the manifest builders write them to.
   */
  eslintManifestDir: string;
  /**
   * Repo-relative JSON whose `bindings` name the ruby-compat subpath that owns
   * each export, for `no-node-builtins`' fix; omitted, the fix imports the barrel.
   */
  rubyCompatSubpathMap?: string;
  /** Repo-relative directory each tool writes to; omitted, `parity/output/<tool>`. */
  outputDirs?: Partial<Record<OutputTool, string>>;
  hooks?: HooksConfig;
  /** The Ruby files and tests nothing ports, every package config's included. */
  unportedFiles?: readonly UnportedFile[];
}

export type OutputTool = "api-compare" | "test-compare" | "comparison";

/** The absolute directory `tool` writes to for a `config` whose file sits in `root`. */
export function configOutputDir(config: ParityConfig, root: string, tool: OutputTool): string {
  return path.join(root, config.outputDirs?.[tool] ?? `parity/output/${tool}`);
}

/**
 * The default export of a `packages/<dir>/parity.config.ts`: the parity units
 * one npm package holds, and the Ruby files it does not port. The file
 * exports a plain object `satisfies PackageParityConfig`;
 * `validatePackageParityConfig` checks it when it is loaded.
 */
export interface PackageParityConfig {
  /** The vendored Ruby trees this package ports, each at its active version. */
  sources?: readonly PackageSource[];
  units: readonly ParityPackage[];
  unportedFiles?: readonly UnportedFile[];
  /**
   * The gates that do not hold this package. A receipt on the gate exempts
   * every unit; a config whose units differ maps unit name to receipt.
   */
  exempt?: Partial<Record<ParityGate, ExemptionReceipt | Record<string, ExemptionReceipt>>>;
  /** The convention rows about this package, merged after the root's. */
  conventions?: PackageConventions;
}

/** A vendored source a package config names: `vendor/<name>/<version>/`. */
export interface PackageSource {
  name: string;
  version: string;
}

/** The root `unportedFiles` of `configs`: a per-test row holds the units of its config, or its `package`. */
export function packageUnportedFiles(configs: readonly PackageParityConfig[]): UnportedFile[] {
  return configs.flatMap((c) =>
    (c.unportedFiles ?? []).map((row) =>
      row.tests === undefined
        ? row
        : { ...row, units: row.package ? [row.package] : c.units.map((unit) => unit.name) },
    ),
  );
}

const MARK_FILE = "-mark.json";

/** The root `marks` table: the `<gate>-mark.json` files each register directory holds. */
export function packageMarks(
  configs: readonly PackageParityConfig[],
  root: string,
): Record<string, readonly string[]> {
  const out: Record<string, readonly string[]> = {};
  for (const dir of new Set(configs.flatMap((c) => c.units.map((u) => packageRegisterDir(u))))) {
    const abs = path.join(root, dir);
    const files = existsSync(abs) ? readdirSync(abs).sort() : [];
    out[dir] = files.filter((f) => f.endsWith(MARK_FILE)).map((f) => f.slice(0, -MARK_FILE.length));
  }
  return out;
}

/** The root `exempt` table: each package config's `exempt`, by unit name. */
export function packageExemptions(configs: readonly PackageParityConfig[]): ParityExemptions {
  const out: ParityExemptions = {};
  for (const c of configs)
    for (const [gate, receipt] of Object.entries(c.exempt ?? {}) as [
      ParityGate,
      ExemptionReceipt | Record<string, ExemptionReceipt>,
    ][])
      out[gate] = {
        ...out[gate],
        ...(typeof receipt === "string"
          ? Object.fromEntries(c.units.map((u) => [u.name, receipt]))
          : receipt),
      };
  return out;
}

/** The units `gate` holds: every unit of `config` that is not exempt from it. */
export function enrolledUnits(
  config: Pick<ParityConfig, "packages" | "exempt">,
  gate: ParityGate,
): string[] {
  const exempt = config.exempt[gate] ?? {};
  return config.packages.map((pkg) => pkg.name).filter((name) => !Object.hasOwn(exempt, name));
}

/**
 * Throws unless the root `sources` agree with the package configs: each
 * source a package config names is in `sources` at its active version, and
 * each source holding a unit a package config declares is named by that config.
 */
export function checkPackageSources(
  sources: readonly UpstreamSource[],
  configs: readonly PackageParityConfig[],
): void {
  const problems: string[] = [];
  for (const c of configs) {
    const where = c.units[0].name;
    for (const named of c.sources ?? []) {
      const source = sources.find((s) => s.name === named.name);
      if (source === undefined) problems.push(`${where}: source ${named.name} is not vendored`);
      else if (activeVersion(source) !== named.version)
        problems.push(
          `${where}: source ${named.name} is at ${activeVersion(source)}, not ${named.version}`,
        );
    }
    for (const unit of c.units)
      for (const source of sources)
        if (
          source.packages.some((p) => p.name === unit.name) &&
          !(c.sources ?? []).some((named) => named.name === source.name)
        )
          problems.push(`${where}: unit ${unit.name} is in source ${source.name}, not named`);
  }
  if (problems.length > 0) throw new Error(`package parity configs:\n  ${problems.join("\n  ")}`);
}

/**
 * The {@link ParityConventions} tables whose rows are each about one package,
 * so a package config may hold them. Repo-wide tables stay in the root.
 */
export type PackageConventions = Partial<
  Pick<
    ParityConventions,
    "scopedSkipGroups" | "rubyFileTsOverrideGroups" | "arityOverrideGroups" | "rubyOnlyClasses"
  >
>;

const PACKAGE_CONVENTION_KEYS: Record<keyof PackageConventions, "array"> = {
  scopedSkipGroups: "array",
  rubyFileTsOverrideGroups: "array",
  arityOverrideGroups: "array",
  rubyOnlyClasses: "array",
};

/**
 * The root `conventions` with each package config's rows appended, in
 * directory order: a table's root rows come first, then each package's.
 */
export function mergePackageConventions(
  conventions: ParityConventions,
  configs: readonly PackageParityConfig[],
): ParityConventions {
  return {
    ...conventions,
    scopedSkipGroups: [
      ...conventions.scopedSkipGroups,
      ...configs.flatMap((c) => c.conventions?.scopedSkipGroups ?? []),
    ],
    rubyFileTsOverrideGroups: [
      ...conventions.rubyFileTsOverrideGroups,
      ...configs.flatMap((c) => c.conventions?.rubyFileTsOverrideGroups ?? []),
    ],
    arityOverrideGroups: [
      ...conventions.arityOverrideGroups,
      ...configs.flatMap((c) => c.conventions?.arityOverrideGroups ?? []),
    ],
    rubyOnlyClasses: [
      ...conventions.rubyOnlyClasses,
      ...configs.flatMap((c) => c.conventions?.rubyOnlyClasses ?? []),
    ],
  };
}

const UNIT_KEYS: Record<keyof ParityPackage, "string" | "boolean" | "strings"> = {
  extraSurface: "string",
  classPathSeats: "boolean",
  ownMovedCredit: "boolean",
  name: "string",
  tsRoot: "string",
  testRoot: "string",
  testGlobs: "strings",
  privates: "boolean",
  rubyRoot: "string",
  rubyNamespaces: "strings",
  registerDir: "string",
  loaderRoot: "string",
};

type KeysOfUnion<T> = T extends unknown ? keyof T : never;

const UNPORTED_KEYS: Record<Exclude<KeysOfUnion<UnportedFile>, "units">, "string" | "strings"> = {
  reason: "string",
  pattern: "string",
  testFile: "string",
  tests: "strings",
  className: "string",
  liveTsCounterpart: "string",
  package: "string",
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkKeys(
  value: Record<string, unknown>,
  keys: Readonly<Record<string, string>>,
  where: string,
  problems: string[],
): void {
  for (const [key, field] of Object.entries(value)) {
    const kind = Object.hasOwn(keys, key) ? keys[key] : undefined;
    if (kind === undefined) problems.push(`${where}: unknown key \`${key}\``);
    else if (kind === "strings") {
      if (!Array.isArray(field) || field.some((s) => typeof s !== "string"))
        problems.push(`${where}.${key}: expected an array of strings`);
    } else if (typeof field !== kind) problems.push(`${where}.${key}: expected a ${kind}`);
  }
}

const EXEMPTION_RECEIPT = /^(?:PERMANENT|CONVERGEABLE [a-z0-9]+(?:-[a-z0-9]+)+)$/;

function checkExempt(exempt: unknown, units: unknown, problems: string[]): void {
  if (!isPlainObject(exempt)) {
    problems.push("`exempt` must be an object");
    return;
  }
  const names = Array.isArray(units) ? units.map((u) => (isPlainObject(u) ? u.name : null)) : [];
  const checkReceipt = (receipt: unknown, where: string): void => {
    if (typeof receipt !== "string" || !EXEMPTION_RECEIPT.test(receipt))
      problems.push(`${where}: expected \`PERMANENT\` or \`CONVERGEABLE <story-id>\``);
  };
  for (const [gate, entry] of Object.entries(exempt)) {
    if (!(PARITY_GATES as readonly string[]).includes(gate))
      problems.push(`exempt: unknown gate \`${gate}\``);
    else if (!isPlainObject(entry)) checkReceipt(entry, `exempt.${gate}`);
    else
      for (const [unit, receipt] of Object.entries(entry)) {
        if (!names.includes(unit)) problems.push(`exempt.${gate}: no unit \`${unit}\``);
        checkReceipt(receipt, `exempt.${gate}.${unit}`);
      }
  }
  const held = exempt.extraSurface;
  for (const unit of Array.isArray(units) ? units : [])
    if (isPlainObject(unit) && unit.extraSurface !== undefined && held !== undefined)
      if (!isPlainObject(held) || Object.hasOwn(held, String(unit.name)))
        problems.push(`exempt.extraSurface: \`${unit.name}\` sets the mode that gate holds it in`);
}

/**
 * Answers `value` as a `PackageParityConfig`, or throws naming every way the
 * default export of `file` departs from that shape.
 */
export function validatePackageParityConfig(value: unknown, file: string): PackageParityConfig {
  const problems: string[] = [];
  if (!isPlainObject(value)) throw new Error(`${file}: default export is not an object`);
  for (const key of Object.keys(value))
    if (!["units", "unportedFiles", "conventions", "sources", "exempt"].includes(key))
      problems.push(`unknown key \`${key}\``);
  if (value.sources !== undefined) {
    if (!Array.isArray(value.sources)) problems.push("`sources` must be an array");
    else
      value.sources.forEach((entry: unknown, i) => {
        if (
          !isPlainObject(entry) ||
          typeof entry.name !== "string" ||
          typeof entry.version !== "string" ||
          Object.keys(entry).length !== 2
        )
          problems.push(`sources[${i}]: expected { name, version }`);
      });
  }
  if (!Array.isArray(value.units) || value.units.length === 0)
    problems.push("`units` must be a non-empty array");
  else
    value.units.forEach((unit: unknown, i) => {
      const where = `units[${i}]`;
      if (!isPlainObject(unit)) return problems.push(`${where}: expected an object`);
      if (typeof unit.name !== "string") problems.push(`${where}.name: required`);
      if (typeof unit.tsRoot !== "string") problems.push(`${where}.tsRoot: required`);
      checkKeys(unit, UNIT_KEYS, where, problems);
      if (typeof unit.extraSurface === "string" && !EXTRA_SURFACE_MODES.includes(unit.extraSurface))
        problems.push(`${where}.extraSurface: expected ${EXTRA_SURFACE_MODES.join(" or ")}`);
    });
  if (value.unportedFiles !== undefined) {
    if (!Array.isArray(value.unportedFiles)) problems.push("`unportedFiles` must be an array");
    else
      value.unportedFiles.forEach((entry: unknown, i) => {
        const where = `unportedFiles[${i}]`;
        if (!isPlainObject(entry)) return problems.push(`${where}: expected an object`);
        if (typeof entry.reason !== "string") problems.push(`${where}.reason: required`);
        if (entry.pattern === undefined && entry.testFile === undefined)
          problems.push(`${where}: needs a \`pattern\` or a \`testFile\``);
        checkKeys(entry, UNPORTED_KEYS, where, problems);
      });
  }
  if (value.exempt !== undefined) checkExempt(value.exempt, value.units, problems);
  if (value.conventions !== undefined) {
    if (!isPlainObject(value.conventions)) problems.push("`conventions` must be an object");
    else
      for (const [key, table] of Object.entries(value.conventions)) {
        const kind = Object.hasOwn(PACKAGE_CONVENTION_KEYS, key)
          ? PACKAGE_CONVENTION_KEYS[key as keyof PackageConventions]
          : undefined;
        if (kind === undefined) problems.push(`conventions: unknown or repo-wide key \`${key}\``);
        else if (!Array.isArray(table)) problems.push(`conventions.${key}: expected an ${kind}`);
      }
  }
  if (problems.length > 0) throw new Error(`${file}:\n  ${problems.join("\n  ")}`);
  return value as unknown as PackageParityConfig;
}

/**
 * The absolute paths of every `packages/<dir>/parity.config.ts` under `root`,
 * sorted by `<dir>`. `extract-ruby-api.rb`'s `ruby_api_inputs` lists them in
 * the same order.
 */
export function packageParityConfigFiles(root: string): string[] {
  const subdirs = (dir: string): string[] =>
    existsSync(dir)
      ? readdirSync(dir, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => path.join(dir, d.name))
          .sort()
      : [];
  const apps = subdirs(path.join(root, "examples"));
  return [
    ...subdirs(path.join(root, "packages")),
    ...apps.flatMap((app) => [app, ...subdirs(path.join(app, "packages"))]),
  ]
    .map((dir) => path.join(dir, "parity.config.ts"))
    .filter((file) => existsSync(file));
}

/** The absolute directory of every npm package under `root`: each `packages/<dir>`, or `root` itself where there is no `packages/`. */
export function packageFolders(root: string): string[] {
  const packages = path.join(root, "packages");
  if (!existsSync(packages)) return [root];
  return readdirSync(packages, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(packages, d.name));
}

/** The lock file, present or not, and the `vendor/sources.ts` that say which Ruby `config` vendors. */
export function vendoredSourceFiles(config: ParityConfig, root: string): string[] {
  if (config.sources.length === 0) return [];
  const sources = path.join(root, "vendor/sources.ts");
  return [path.join(root, "vendor/sources.lock.json"), ...(existsSync(sources) ? [sources] : [])];
}

/**
 * The `packageConfigs` header of the Rails manifest at `manifest`: the
 * root-relative package configs it was built from, as `extract-ruby-api.rb`'s
 * `recorded_package_configs` reads it. Only the header is read, never the
 * package tables. `null` when the file is missing or records none.
 */
export async function recordedPackageConfigs(manifest: string): Promise<string[] | null> {
  const handle = await open(manifest, "r").catch(() => null);
  if (handle === null) return null;
  try {
    const chunk = Buffer.alloc(1 << 16);
    let header = "";
    for (;;) {
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
      header += chunk.toString("utf8", 0, bytesRead);
      const end = header.indexOf('\n  "packages":');
      if (end !== -1) {
        try {
          const parsed = JSON.parse(`${header.slice(0, end).replace(/,\s*$/, "")}}`) as {
            packageConfigs?: string[];
          };
          return parsed.packageConfigs ?? null;
        } catch {
          return null;
        }
      }
      if (bytesRead === 0) return null;
    }
  } finally {
    await handle.close();
  }
}

/**
 * True when the Rails manifest at `manifest` was built from exactly the
 * package configs under `root` today. A deleted config leaves every remaining
 * input's mtime untouched, so an mtime gate needs this too.
 */
export async function packageConfigSetUnchanged(root: string, manifest: string): Promise<boolean> {
  const recorded = await recordedPackageConfigs(manifest);
  const current = packageParityConfigFiles(root).map((f) => path.relative(root, f));
  return recorded !== null && recorded.join("\n") === current.join("\n");
}

/** Every `packages/<dir>/parity.config.ts` under `root`, imported, in directory order. */
export async function loadPackageParityConfigs(root: string): Promise<PackageParityConfig[]> {
  const configs: PackageParityConfig[] = [];
  for (const file of packageParityConfigFiles(root)) {
    const mod = (await import(pathToFileURL(file).href)) as { default?: unknown };
    if (isAppParityConfig(mod.default)) continue;
    configs.push(validatePackageParityConfig(mod.default, file));
  }
  return configs;
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(
    () => true,
    () => false,
  );
}

async function isPackageConfig(file: string): Promise<boolean> {
  const mod = (await import(pathToFileURL(file).href)) as { default?: unknown };
  return isAppParityConfig(mod.default) || (isPlainObject(mod.default) && "units" in mod.default);
}

/** Types a `parity.config.ts` default export, and validates its `sources`. */
export function defineParityConfig(config: ParityConfig): ParityConfig {
  validateSources(config.sources);
  return config;
}

/**
 * The nearest root `parity.config.ts` at or above `cwd`, or `null` when no
 * directory up to the filesystem root holds one. A package's or an app's own config is
 * walked past.
 */
export async function findParityConfig(cwd: string): Promise<string | null> {
  let dir = path.resolve(cwd);
  for (;;) {
    for (const name of PARITY_CONFIG_FILES) {
      const candidate = path.join(dir, name);
      if ((await exists(candidate)) && !(await isPackageConfig(candidate))) return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Whether `root` is the trails repository, which holds this package's own source. */
export function isTrails(root: string): boolean {
  return existsSync(path.join(root, "packages/parity/bin/parity.js"));
}

export async function requireParityConfig(cwd: string): Promise<string> {
  const file = await findParityConfig(cwd);
  if (file === null) throw new Error(`no parity.config.ts found at or above ${cwd}`);
  return file;
}

/** Imports the `parity.config.ts` at `file` and answers its default export. */
export async function importParityConfig(file: string): Promise<ParityConfig> {
  const mod = (await import(pathToFileURL(file).href)) as { default?: ParityConfig };
  if (mod.default === undefined) throw new Error(`${file} has no default export`);
  return mod.default;
}

/** Imports the nearest `parity.config.ts` at or above `cwd` and answers its default export. */
export async function loadParityConfig(cwd: string): Promise<ParityConfig> {
  return importParityConfig(await requireParityConfig(cwd));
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

/**
 * The config-relative `packages/<dir>` or `examples/<app>` directory `pkg`'s
 * `tsRoot` sits under: where its `package.json` and `tsconfig.json` are. A
 * `tsRoot` under neither is a one-gem repository's, whose directory is `.`.
 */
export function packageDir(pkg: Pick<ParityPackage, "name" | "tsRoot">): string {
  const [top, dir, sub, subDir] = pkg.tsRoot.split("/");
  if (top !== "packages" && top !== "examples") return ".";
  if (dir === undefined || dir === "")
    throw new Error(`${pkg.name}: tsRoot ${pkg.tsRoot} names no directory under ${top}/`);
  if (top === "examples" && sub === "packages" && subDir !== undefined && subDir !== "")
    return `${top}/${dir}/${sub}/${subDir}`;
  return `${top}/${dir}`;
}

/**
 * The config-relative directory holding `pkg`'s registers: its `registerDir`,
 * else `parity/` in its {@link packageDir}.
 */
export function packageRegisterDir(pkg: RegisteredPackage): string {
  return pkg.registerDir ?? path.posix.join(packageDir(pkg), "parity");
}

export type RegisteredPackage = Pick<ParityPackage, "name" | "tsRoot" | "registerDir">;

/**
 * The config-relative record `parity:class-paths` keeps for the package
 * directory `dir`, which is the package's name in a one-gem repository.
 */
export function constantResidueFile(dir: string, packages: readonly RegisteredPackage[]): string {
  const dirOf = (home: string, name: string) => (home === "." ? name : path.posix.basename(home));
  const pkg = packages.find((p) => dirOf(packageDir(p), p.name) === dir);
  if (pkg === undefined) throw new Error(`no parity package sits in ${dir}`);
  return path.posix.join(packageRegisterDir(pkg), "constant-residue.json");
}

/**
 * Package name → absolute Ruby source root for every package the config
 * compares: the `LIB_PATHS_JSON` the Ruby extractor reads. A `sources` package
 * with `compareApi: false` is not API-compared, so it is left out even when its
 * row names a `rubyRoot`; a TS-only package with no `rubyRoot` is left out too.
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
