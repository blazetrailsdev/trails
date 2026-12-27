/**
 * Shared naming conventions for Ruby → TypeScript mapping.
 * Used by compare.ts and lint-deps.ts.
 */

import * as naming from "@blazetrails/app-parity/conventions";
import {
  ALREADY_PREDICATE_PREFIXES,
  CONTAINMENT_PREDICATE_ALIASES,
  HAS_PREDICATE_ALIASES,
  OPERATORS,
  PLURAL_PREDICATE_ALIASES,
  compileNaming,
  type NamingConventions,
} from "@blazetrails/app-parity/conventions";
import {
  enrolledUnits,
  type ArityOverrideGroup,
  type ParityConfig,
  type ParityConventions,
  type RubyOnlyClass,
  type ScopedSkipGroup,
  type SkipGroup,
} from "./config.js";

export type {
  ArityOverrideGroup,
  RubyFileTsOverrideGroup,
  RubyOnlyClass,
  ScopedSkipGroup,
  SkipGroup,
} from "./config.js";
import { parityConfig } from "./root.js";

export {
  ALREADY_PREDICATE_PREFIXES,
  COPY_HOOKS,
  OPERATORS,
} from "@blazetrails/app-parity/conventions";

/** One `parity.config.ts`'s conventions, compiled to the lookups the engine reads. */
export interface Conventions extends NamingConventions {
  tables: ParityConventions;
  rubyFileTsOverrides: Readonly<Record<string, string>>;
  rubyOnlyClassFqns: ReadonlySet<string>;
  inheritanceSkipClassFqns: ReadonlySet<string>;
  arityOverrideFiles: ReadonlyMap<string, ReadonlySet<string>>;
  protocolDefinitionEnrolledPackages: ReadonlySet<string>;
  hookDefinitionEnrolledPackages: ReadonlySet<string>;
  protocolCallEnrolledPackages: ReadonlySet<string>;
}

/** Compiles `config`'s `conventions` and `exempt` for the engine functions above. */
export function compileConventions(
  config: Pick<ParityConfig, "conventions" | "packages" | "exempt">,
): Conventions {
  const tables = config.conventions;
  const arityOverrideFiles = new Map<string, Set<string>>();
  for (const g of tables.arityOverrideGroups) {
    for (const name of g.names) {
      const files = arityOverrideFiles.get(name) ?? new Set<string>();
      for (const f of g.rubyFiles) files.add(f);
      arityOverrideFiles.set(name, files);
    }
  }
  return {
    ...compileNaming(
      tables,
      tables.skipGroups.flatMap((g) => g.names),
    ),
    rubyFileTsOverrides: Object.assign(
      {},
      ...tables.rubyFileTsOverrideGroups.map((group) => group.files),
    ),
    rubyOnlyClassFqns: new Set(tables.rubyOnlyClasses.map((c) => c.fqn)),
    inheritanceSkipClassFqns: new Set(tables.inheritanceSkipClasses.map((c) => c.fqn)),
    arityOverrideFiles,
    protocolDefinitionEnrolledPackages: new Set(enrolledUnits(config, "protocolDefinition")),
    hookDefinitionEnrolledPackages: new Set(enrolledUnits(config, "hookDefinition")),
    protocolCallEnrolledPackages: new Set(enrolledUnits(config, "protocolCall")),
  };
}

/** This checkout's conventions: what every function above reads when it is handed none. */
export const TRAILS_CONVENTIONS: Conventions = compileConventions(parityConfig);
const TRAILS = TRAILS_CONVENTIONS;

/**
 * The words TS cannot spell as a binding name (`arguments` / `eval` are
 * unusable in strict mode). A Ruby local, parameter, or kwarg binding with one
 * of these names is ported with a trailing underscore: `I18n.translate`'s
 * `throw:` kwarg (`vendor/i18n/v1.14.8/lib/i18n.rb:212`) binds `throw_`. The
 * call-args gate reads `throw_` as Ruby `throw`; any other spelling is a
 * rename and keeps reporting.
 */
export const JS_RESERVED_WORDS: ReadonlySet<string> = new Set(
  (
    "arguments await break case catch class const continue debugger default delete do else " +
    "enum eval export extends false finally for function if implements import in instanceof " +
    "interface let new null package private protected public return static super switch this " +
    "throw true try typeof var void while with yield"
  ).split(" "),
);

/**
 * Token-level Ruby→TS renames applied before camelization.
 *
 * `erb` → `tse`: trails uses a `.tse` (Trails Server Embedded) template
 * extension in place of Rails' `.erb` — see the tasks repo's `archive/trails-docs/actionview-100-percent.md`.
 * There is no `erb` anywhere in trails: the rename fires on an underscore
 * boundary AND on a CamelCase one, so a constant fragment carries it too
 * (`ERBUtilTest` → `TSEUtilTest`) rather than only `erb_util` → `tseUtil`.
 * `verb` / `superb` / `Herb` are untouched — the token still has to start at
 * the identifier or just after an underscore.
 *
 * There is no exception for test names. `test "ERB::Util.html_escape should
 * escape unsafe characters"` (activesupport/test/core_ext/string_ext_test.rb:1086)
 * is `it("TSE::Util.html_escape should escape unsafe characters")` in
 * string-ext.test.ts. It still credits: `normalizeErb` in
 * packages/parity/lib/test-compare/compare.ts applies this table to both sides of the
 * comparison, so the Ruby name and the TSE-spelled trails name normalize to
 * the same key. `ERB` survives in trails only where the text quotes the Ruby
 * side — a JSDoc `Mirrors:` line naming `ERB::Util`, a Rails path like
 * `core_ext/erb/util.rb`, or fixtures-compare's statuses for Rails YAML that
 * genuinely is ERB.
 *
 * Applied to every identifier that flows through `snakeToCamel` —
 * currently Ruby method names (via `rubyMethodToTs`) and constant
 * fragments embedded in dot-notation method names like
 * `visit_Arel_Nodes_X`. File paths get the equivalent substitution in
 * `rubyFileToTs` below, derived from this same table.
 *
 * Entry notes (the table is in `parity/conventions.ts`):
 * A Ruby source file is a TypeScript one: I18n::Backend::Base#load_rb
 * (i18n/lib/i18n/backend/base.rb:254) loads a translation file written in
 * Ruby, and its port loads one written in JS, dispatched off the `.js`
 * extension by `load_file`.
 * irb is Interactive Ruby; the trails console evaluates TypeScript, so
 * `IRBConsole` (railties/lib/rails/commands/console/irb_console.rb) and the
 * irb port it drives are spelled TSREPL.
 * trails lints with ESLint, never RuboCop: `apply_rubocop_autocorrect_after_generate!`
 * (railties/lib/rails/configuration.rb:134-139), `skip_rubocop?`
 * (generators/app_base.rb:392-393) and `create_rubocop_file`
 * (generators/rails/app/app_generator.rb:393-395) credit at the ESLint spelling.
 */
export const TOKEN_RENAMES: Readonly<Record<string, string>> =
  parityConfig.conventions.tokenRenames;

/**
 * Per-class TS renames that don't fit the systematic alias patterns
 * (`Abstract<X>`, `Base<X>`, `ActiveModel<X>`, `<X>Type`). Keyed by the Ruby
 * short name → the literal TS class name in the expected file.
 *
 * - `Name` → `ModelName`: Rails `ActiveModel::Name` (`naming.rb:9`). `Name`
 *   alone is too generic in TS, where the class is a flat package export
 *   rather than a constant nested under `ActiveModel`, so it keeps the `Model`
 *   prefix its Ruby namespace supplies.
 * - `Registry` → `TypeRegistry`: `ActiveModel::Type::Registry`
 *   (`type/registry.rb:5`), same rationale under `ActiveModel::Type`.
 * - `Railtie` → `Trailtie`: trails railties are not `Rails::Railtie`
 *   subclasses; the pun name signals that distinction across all packages.
 * - `Railties` → `Trailties`: the same pun on a namespace module
 *   (`AbstractController::Railties`, `abstract_controller/railties/`), as the
 *   `railties` path segment already reads `trailties`.
 * - `Rails` → `Trails`: top-level `module Rails` (`railties/lib/rails.rb`)
 *   maps to the `Trails` global in `packages/trailties/lib/trails.ts`.
 * - `ViteRuby` → `ViteAssets`: vite_ruby is ported as
 *   `@blazetrails/vite-assets`, and no TS name spells Ruby (docs/porting/out-of-scope.md,
 *   "importmap-rails and propshaft are out of scope").
 * - `ViteRails` → `ViteTrails`: vite_rails is ported as
 *   `@blazetrails/vite-trails`; the token rename does not split a compound
 *   constant, so it is spelled here.
 *
 * Both parity tools read this one table: `parity:api` resolves the Ruby class
 * to its TS declaration through it, and `parity:api:extra` admits the renamed
 * spelling as the faithful port of that Ruby constant. Encoding it in only one
 * of them is what left `ModelName` matching at 100% in the first while scoring
 * `novel` in the second.
 */
export const TS_CLASS_RENAMES: Readonly<Record<string, string>> =
  parityConfig.conventions.tsClassRenames;

/**
 * Multi-word renames, for a word that is only renamed in these phrases. trails
 * installs through a package manager, never Bundler: `run_bundle`
 * (generators/app_base.rb:705-707), `bundle_command` (:645), `bundle_install?`
 * (:671) and the `skip_bundle` option credit at the install spelling, while
 * `bundle` itself stays free for a JS bundle. vite_ruby is `vite-assets`.
 */
export const PHRASE_RENAMES: Readonly<Record<string, string>> =
  parityConfig.conventions.phraseRenames;

export function applyTokenRenames(snake: string, conventions: Conventions = TRAILS): string {
  return naming.applyTokenRenames(snake, conventions);
}

export function snakeToCamel(name: string, conventions: Conventions = TRAILS): string {
  return naming.snakeToCamel(name, conventions);
}

/**
 * Path-segment alias table applied across all framework source roots,
 * before kebab-casing each directory segment and the basename.
 *
 * Trails railties are not `Rails::Railtie` subclasses — the alias signals
 * that distinction (and avoids needing per-package overrides for every
 * framework that ships a `railtie.rb` or a `railties/` directory).
 */
export const PATH_SEGMENT_ALIASES: Readonly<Record<string, string>> =
  parityConfig.conventions.pathSegmentAliases;

/** The explicit TS mapping for `rubyFile` in `pkg`, or undefined when unmapped. */
export function rubyFileTsOverride(
  rubyFile: string,
  pkg?: string,
  conventions: Conventions = TRAILS,
): string | undefined {
  if (pkg === undefined) return undefined;
  const key = `${pkg}:${rubyFile}`;
  const overrides = conventions.rubyFileTsOverrides;
  return Object.hasOwn(overrides, key) ? overrides[key] : undefined;
}

/** Every Ruby file `pkg` maps explicitly, in table order. */
export function overriddenRubyFiles(pkg: string, conventions: Conventions = TRAILS): string[] {
  const prefix = `${pkg}:`;
  return Object.keys(conventions.rubyFileTsOverrides)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));
}

/** True when `rubyFile` has an explicit TS mapping in this package. */
export function hasRubyFileTsOverride(
  rubyFile: string,
  pkg?: string,
  conventions: Conventions = TRAILS,
): boolean {
  return rubyFileTsOverride(rubyFile, pkg, conventions) !== undefined;
}

/**
 * Rails nests each command one directory deep and suffixes the file —
 * `rails/commands/routes/routes_command.rb`,
 * `rails/commands/unused_routes/unused_routes_command.rb` — while trails
 * flattens both onto `commands/<name>.ts`. Only the nested-and-suffixed shape
 * matches, and only when the directory and the file's stem agree, so
 * `commands/rake/rake_command.rb` maps and a stray `commands/foo/bar.rb` does
 * not.
 *
 * Returns undefined for every other path, leaving the kebab-case rule alone.
 */
export function railsCommandFileToTs(
  rubyFile: string,
  conventions: Conventions = TRAILS,
): string | undefined {
  return naming.railsCommandFileToTs(rubyFile, conventions);
}

/**
 * Ruby file path → expected TS file path (kebab-case, .ts extension).
 *
 * `overrides: false` answers the file the path itself mirrors, past any
 * `RUBY_FILE_TS_OVERRIDES` entry.
 */
export function rubyFileToTs(
  rubyFile: string,
  pkg?: string,
  overrides = true,
  conventions: Conventions = TRAILS,
): string {
  const override = overrides ? rubyFileTsOverride(rubyFile, pkg, conventions) : undefined;
  return override ?? naming.rubyFileToTs(rubyFile, conventions);
}

/**
 * Ruby value-protocol names that translate directly (`inspect`, the dup
 * family, `encode_with` / `init_with`, the explicit conversions), scored per
 * definition wherever {@link PROTOCOL_DEFINITION_ENROLLED_PACKAGES} lists the
 * package (RFC 0156). Calls TO them stay unmapped: {@link rubyMethodToTs}
 * without a package still answers `null`.
 */
export const PROTOCOL_DEFINITION_NAMES: readonly string[] =
  parityConfig.conventions.protocolDefinitionNames;

/**
 * Ruby's `method_missing` family and module hooks, scored per definition
 * wherever {@link HOOK_DEFINITION_ENROLLED_PACKAGES} lists the package. Calls
 * TO them stay unmapped, as {@link PROTOCOL_DEFINITION_NAMES}' do.
 */
export const HOOK_DEFINITION_NAMES: readonly string[] =
  parityConfig.conventions.hookDefinitionNames;

const HOOK_DEFINITION_SPELLINGS: ReadonlyMap<string, string> = new Map([
  ["included", "[included]"],
  ["extended", "[extended]"],
  ["inherited", "[inherited]"],
  ["respond_to?", "isRespondTo"],
]);

/**
 * Ruby methods parity:api never expects a TS counterpart for, grouped by the
 * reason they're skipped. The grouping is the single source of truth for both
 * the `SKIP` lookup set (below) and the generated conventions doc — keeping the
 * rationale machine-readable means a future skip can't land without a reason,
 * and the doc can't drift from the list.
 */
export const SKIP_GROUPS: readonly SkipGroup[] = parityConfig.conventions.skipGroups;

/** {@link SKIP_GROUPS}, scoped to named Ruby files. */
export const SCOPED_SKIP_GROUPS: readonly ScopedSkipGroup[] =
  parityConfig.conventions.scopedSkipGroups;

/**
 * Ruby files whose TS counterpart does NOT follow the kebab-case path rule,
 * keyed by `<package>:<ruby path>`.
 *
 * An entry here does two things: it names the TS file the Ruby file's methods
 * are measured against, and it makes the Ruby file own a comparison bucket even
 * when Ruby reopens the class/module elsewhere. The second half matters —
 * parity:api buckets an entity's whole method set under the ONE file that
 * first defined a method on it, so a reopening file's methods are otherwise
 * measured against the DEFINING file's TS counterpart and report missing
 * forever no matter what is ported. `inflector/methods.rb` (folded into
 * `inflector/inflections.rb`) and `core_ext/string/inflections.rb` (folded into
 * `core_ext/object/blank.rb`, where `String` is first reopened) are both that
 * shape; trails ports both onto the single `inflector.ts`.
 */
export const RUBY_FILE_TS_OVERRIDES: Readonly<Record<string, string>> =
  TRAILS_CONVENTIONS.rubyFileTsOverrides;

/**
 * Packages whose {@link PROTOCOL_DEFINITION_NAMES} definitions are scored:
 * every package its config does not exempt. An exempt one joins through the
 * story its receipt names, and none is exempted to turn a red run green.
 */
export const PROTOCOL_DEFINITION_ENROLLED_PACKAGES: ReadonlySet<string> =
  TRAILS_CONVENTIONS.protocolDefinitionEnrolledPackages;

/**
 * Packages whose {@link HOOK_DEFINITION_NAMES} definitions are scored, on the
 * terms of {@link PROTOCOL_DEFINITION_ENROLLED_PACKAGES}.
 */
export const HOOK_DEFINITION_ENROLLED_PACKAGES: ReadonlySet<string> =
  TRAILS_CONVENTIONS.hookDefinitionEnrolledPackages;

/**
 * Packages whose Ruby bodies' CALLS to a {@link PROTOCOL_DEFINITION_NAMES} name
 * are mapped in the call gate ({@link rubyCallToTs}), so a port that drops a
 * `.dup` or an `inspect` is flagged like any other dropped call. The sibling of
 * {@link PROTOCOL_DEFINITION_ENROLLED_PACKAGES}, on the same terms.
 */
export const PROTOCOL_CALL_ENROLLED_PACKAGES: ReadonlySet<string> =
  TRAILS_CONVENTIONS.protocolCallEnrolledPackages;

export const SKIP: ReadonlySet<string> = TRAILS_CONVENTIONS.skip;

/** {@link SkipGroup.tsMirrorIsDrift} names, flattened. */
export const SKIP_TS_MIRROR_IS_DRIFT = new Set<string>(
  SKIP_GROUPS.filter((g) => g.tsMirrorIsDrift).flatMap((g) => g.names),
);

function scopedSkipAppliesIn(g: ScopedSkipGroup, pkg: string | undefined): boolean {
  return pkg === undefined || g.packages === undefined || g.packages.includes(pkg);
}

/** True when `rubyName` should be skipped specifically within `rubyFile`. */
export function isScopedSkip(
  rubyName: string,
  rubyFile: string,
  pkg?: string,
  conventions: Conventions = TRAILS,
): boolean {
  return conventions.tables.scopedSkipGroups.some(
    (g) =>
      g.names.includes(rubyName) && g.rubyFiles.includes(rubyFile) && scopedSkipAppliesIn(g, pkg),
  );
}

/**
 * {@link ScopedSkipGroup.tsMirrorName} for `rubyName` in `rubyFile`, always as
 * a list, or null when the scoped skip declares no faithful TS spelling (or
 * doesn't apply).
 */
export function scopedSkipMirrorName(
  rubyName: string,
  rubyFile: string,
  pkg?: string,
  conventions: Conventions = TRAILS,
): string[] | null {
  for (const g of conventions.tables.scopedSkipGroups) {
    if (g.tsMirrorName === undefined || !scopedSkipAppliesIn(g, pkg)) continue;
    if (g.names.includes(rubyName) && g.rubyFiles.includes(rubyFile)) {
      return typeof g.tsMirrorName === "string" ? [g.tsMirrorName] : g.tsMirrorName;
    }
  }
  return null;
}

/**
 * The candidates a scoped skip's `tsMirrorName` spellings contribute. A port
 * spread over several declarations is credited only when EVERY spelling is
 * declared; otherwise the undeclared ones are the candidates, so the method
 * reports missing under a name that is really absent.
 */
export function scopedSkipMirrorCandidates(
  tsMirrorNames: string[],
  tsMethods: ReadonlySet<string>,
): string[] {
  const absent = tsMirrorNames.filter((n) => !tsMethods.has(n));
  return absent.length === 0 ? tsMirrorNames : absent;
}

export const RUBY_ONLY_CLASSES: readonly RubyOnlyClass[] = parityConfig.conventions.rubyOnlyClasses;

/**
 * A Ruby class whose methods are credited to a TS class of another name, so
 * the inheritance check must not look for a TS class under the Ruby name.
 * Unlike {@link RUBY_ONLY_CLASSES}, the method comparison still scores it.
 */
export const INHERITANCE_SKIP_CLASSES: readonly RubyOnlyClass[] =
  parityConfig.conventions.inheritanceSkipClasses;

/** True when `fqn` names an {@link INHERITANCE_SKIP_CLASSES} entry. */
export function isInheritanceSkipClass(fqn: string, conventions: Conventions = TRAILS): boolean {
  return conventions.inheritanceSkipClassFqns.has(fqn);
}

/** True when `fqn` names a {@link RUBY_ONLY_CLASSES} entry. */
export function isRubyOnlyClass(fqn: string, conventions: Conventions = TRAILS): boolean {
  return conventions.rubyOnlyClassFqns.has(fqn);
}

/**
 * Ruby method+file pairs whose arity is *intentionally* allowed to diverge from
 * the TS port; the advisory arity check (compare.ts) suppresses these. For
 * documented deliberate differences only, NOT to silence real gaps.
 */
export const ARITY_OVERRIDE_GROUPS: readonly ArityOverrideGroup[] =
  parityConfig.conventions.arityOverrideGroups;

/** True when the advisory arity check should skip this Ruby method in this file. */
export function isArityOverridden(
  rubyName: string,
  rubyFile: string,
  conventions: Conventions = TRAILS,
): boolean {
  return conventions.arityOverrideFiles.get(rubyName)?.has(rubyFile) ?? false;
}

/**
 * Convert Ruby method name → candidate TS names to try matching.
 *
 * Returns null if the method should be skipped entirely. Otherwise
 * returns one or more candidate TS names; compare.ts matches the first
 * candidate found in the target file's symbol set.
 *
 * Predicate naming policy:
 *   - `is_*?` returns ONLY the camel form (`is_number?` → ["isNumber"]).
 *     The doubled `isIsNumber` form is always redundant — Ruby already
 *     conveys the predicate via the `is_` prefix.
 *   - Other already-predicate prefixes (`has_*?`, `supports_*?`,
 *     `can_*?`, …) keep BOTH the camel form and the isPrefixed form
 *     (`has_attribute?` → ["hasAttribute", "isHasAttribute"]). The
 *     isPrefixed fallback exists because trails sometimes needs the
 *     disambiguating alias when the bare name collides with a Rails
 *     macro — e.g. Reflection exposes `isHasOne()` alongside the
 *     `Model.hasOne` association declaration.
 *   - Bare predicates (`valid?`, `blank?`) return both forms with the
 *     isPrefixed form first (`valid?` → ["isValid", "valid"]).
 *   - Bare predicates Rails aliases to a `has_*?` method
 *     ({@link HAS_PREDICATE_ALIASES}) append that `has*` spelling
 *     (`value?` → ["isValue", "value", "hasValue"]).
 *   - Bare plural-noun predicates
 *     ({@link PLURAL_PREDICATE_ALIASES}) append the `has*` spelling
 *     (`active_connections?` → ["isActiveConnections", "activeConnections",
 *     "hasActiveConnections"]).
 *   - Containment predicates (`include?`, `member?`, `exclude?`) append
 *     the native JS spelling as a further candidate
 *     (`include?` → ["isInclude", "include", "includes"]).
 *   - No predicate is ever offered a `Q`-suffixed spelling
 *     (`activeConnectionsQ`); `xQ` is not a trails spelling of `x?`.
 */
export function rubyMethodToTs(
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
  pkg?: string,
  conventions: Conventions = TRAILS,
): string[] | null {
  if (isScoredHookDefinition(name, pkg, conventions)) {
    const spelling = HOOK_DEFINITION_SPELLINGS.get(name);
    if (spelling !== undefined) return [spelling];
  } else if (conventions.skip.has(name) && !isScoredProtocolDefinition(name, pkg, conventions)) {
    return null;
  }
  return rubyMethodToTsIgnoringSkip(name, siblingRubyNames, conventions);
}

/**
 * {@link rubyMethodToTs} for a CALL made in a body of package `pkg`: a
 * {@link PROTOCOL_DEFINITION_NAMES} name is mapped where `pkg` is in
 * {@link PROTOCOL_CALL_ENROLLED_PACKAGES}, and skipped elsewhere as before.
 */
export function rubyCallToTs(
  name: string,
  pkg: string | undefined,
  conventions: Conventions = TRAILS,
): string[] | null {
  if (name === "new") return ["constructor"];
  if (
    pkg !== undefined &&
    conventions.protocolCallEnrolledPackages.has(pkg) &&
    conventions.tables.protocolDefinitionNames.includes(name)
  ) {
    return rubyMethodToTsIgnoringSkip(name, undefined, conventions);
  }
  return rubyMethodToTs(name, undefined, undefined, conventions);
}

function isScoredProtocolDefinition(
  name: string,
  pkg: string | undefined,
  conventions: Conventions,
): boolean {
  return (
    pkg !== undefined &&
    conventions.protocolDefinitionEnrolledPackages.has(pkg) &&
    conventions.tables.protocolDefinitionNames.includes(name)
  );
}

function isScoredHookDefinition(
  name: string,
  pkg: string | undefined,
  conventions: Conventions,
): boolean {
  return (
    pkg !== undefined &&
    conventions.hookDefinitionEnrolledPackages.has(pkg) &&
    conventions.tables.hookDefinitionNames.includes(name)
  );
}

/**
 * {@link rubyMethodToTs} without the {@link SKIP} gate.
 *
 * A SKIP entry means "don't expect a TS counterpart" for *scoring coverage* —
 * it does NOT mean the Ruby method is absent. extra-surface needs the opposite
 * question answered: given that this Ruby file really does define `freeze` /
 * `inspect` / `to_h`, what would a faithful TS override be called? Only this
 * entry point answers it; the SKIP gate stays in place for compare.ts, so a
 * skipped method still never counts as a missing port.
 */
export function rubyMethodToTsIgnoringSkip(
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
  conventions: Conventions = TRAILS,
): string[] | null {
  return naming.rubyMethodToTsIgnoringSkip(name, siblingRubyNames, conventions);
}

/**
 * The TS candidates for a class's own `self.new`, or for a `ClassMethods#new`
 * a class in the same Ruby file extends (RFC 0188). Ruby's `Klass.new` and
 * JS's `new Klass` are one operation, so it is the constructor whether or not
 * an `initialize` sits beside it. `rubyMethodToTs("new", …)` is the rule for
 * every other `new`.
 */
export const OWN_NEW_TS_CANDIDATES: readonly string[] = ["constructor"];

/**
 * Render the Ruby→TypeScript naming conventions as Markdown.
 *
 * This is the single source of truth for the agent-facing conventions doc:
 * `packages/parity/lib/conventions-doc.ts` writes the return value to a file
 * and CI re-runs it with `--check` to fail on drift. Everything that can be
 * derived from the live tables (operators, token renames, path aliases, the
 * skip list, worked examples) is computed here rather than hand-written, so
 * the doc is structurally incapable of going stale; only the prose policy
 * lines below are authored, and they live next to the code they describe.
 */
export function explainConventions(conventions: Conventions = TRAILS): string {
  const { tables } = conventions;
  // Render the candidate TS *symbol names* (not call expressions) — a Ruby
  // setter like `name=` maps to a symbol named `name`, which may be a method
  // or an accessor, so trailing `()` would be misleading.
  const example = (ruby: string): string => {
    const ts = rubyMethodToTs(ruby, undefined, undefined, conventions);
    if (ts === null) return "_(skipped)_";
    return ts.map((c) => `\`${c}\``).join(" or ");
  };

  const renameRows = Object.entries(tables.tokenRenames)
    .map(([from, to]) => `| \`${from}\` | \`${to}\` |`)
    .join("\n");

  const pathAliasRows = Object.entries(tables.pathSegmentAliases)
    .map(([from, to]) => `| \`${from}\` | \`${to}\` |`)
    .join("\n");

  const railtieRows = Object.entries(conventions.rubyFileTsOverrides)
    .filter(([rubyFile]) => rubyFile.endsWith("railtie.rb"))
    .map(([rubyFile, tsFile]) => `| \`${rubyFile}\` | \`${tsFile}\` |`)
    .join("\n");

  const operatorList = [...OPERATORS].map((o) => `\`${o}\``).join(", ");

  // Enumerate the real already-predicate prefix list (not a hand-picked
  // subset) so the row can't name a different set than the matcher uses.
  const predicatePrefixes = ALREADY_PREDICATE_PREFIXES.map((p) => `\`${p}_*?\``).join(" / ");

  const hasPredicates = [...HAS_PREDICATE_ALIASES.keys()].map((n) => `\`${n}\``).join(" / ");
  const pluralPredicates = [...PLURAL_PREDICATE_ALIASES.keys()].map((n) => `\`${n}\``).join(" / ");
  const containmentPredicates = [...CONTAINMENT_PREDICATE_ALIASES.keys()]
    .map((n) => `\`${n}\``)
    .join(" / ");

  const skipSections = tables.skipGroups
    .map((g) => {
      const names = g.names.map((n) => `\`${n}\``).join(", ");
      return `- ${g.reason}\n  - ${names}`;
    })
    .join("\n");

  const rubyOnlyClassSections = tables.rubyOnlyClasses
    .map((c) => `- \`${c.fqn}\`\n  - ${c.reason}`)
    .join("\n");

  const arityOverrideSections = tables.arityOverrideGroups
    .map((g) => {
      const names = g.names.map((n) => `\`${n}\``).join(", ");
      return `- ${g.reason}\n  - ${names}`;
    })
    .join("\n");

  const scopedSkipSections = [...tables.scopedSkipGroups]
    .sort(
      (a, b) =>
        a.rubyFiles[0].localeCompare(b.rubyFiles[0]) || a.names[0].localeCompare(b.names[0]),
    )
    .map((g) => {
      const names = g.names.map((n) => `\`${n}\``).join(", ");
      const files = g.rubyFiles.map((f) => `\`${f}\``).join(", ");
      const mirror =
        g.tsMirrorName === undefined
          ? ""
          : `; ported in TS as ${[g.tsMirrorName]
              .flat()
              .map((n) => `\`${n}\``)
              .join(" / ")}`;
      return `- ${g.reason}\n  - ${names} (only in: ${files}${mirror})`;
    })
    .join("\n");

  return `# Ruby → TypeScript naming conventions

<!-- GENERATED FILE — do not edit by hand.
     Regenerate with \`pnpm parity:api:conventions\`. The source of truth is
     \`explainConventions()\` in packages/parity/lib/conventions.ts; CI runs
     \`tsx packages/parity/lib/conventions-doc.ts --check\` and fails if this
     file drifts from it. -->

These are the exact rules \`parity:api\` uses to match a Ruby method or file to
its trails TypeScript counterpart. Follow them when porting Rails code so the
comparison credits your implementation.

## Method names

The Example column shows the TS **symbol name(s)** parity:api looks for (it
matches the first candidate present in the target file), not a call expression.

| Ruby | TypeScript | Example |
| ---- | ---------- | ------- |
| \`predicate?\` (bare) | \`is*\` prefix, then camel | \`valid?\` → ${example("valid?")} |
| ${hasPredicates} | \`is*\` / camel / the \`has*\` spelling of the \`has_*?\` Rails aliases it to | \`value?\` → ${example("value?")} |
| ${pluralPredicates} | \`is*\` / camel / \`has*\` (plural-noun subject) | \`active_connections?\` → ${example("active_connections?")} |
| \`is_*?\` | camel form (no doubled \`isIs*\`) | \`is_number?\` → ${example("is_number?")} |
| ${predicatePrefixes} | camel form + \`is*\` fallback | \`has_attribute?\` → ${example("has_attribute?")} |
| ${containmentPredicates} | \`is*\` / camel / native JS spelling | \`include?\` → ${example("include?")} |
| \`name!\` (bang) | \`*Bang\` suffix | \`save!\` → ${example("save!")} |
| \`name=\` (setter) | bare camel name, \`set*\` fallback, then the quoted Ruby name | \`table_name=\` → ${example("table_name=")} |
| \`initialize\` / \`new\` | \`constructor\` | \`initialize\` → ${example("initialize")} |
| \`to_s\` / \`to_str\` | \`toString\` | \`to_s\` → ${example("to_s")} |
| \`to_json\` | \`toJSON\` | \`to_json\` → ${example("to_json")} |
| \`to_sql\` | \`toSql\` | \`to_sql\` → ${example("to_sql")} |
| \`-@\` (unary minus) | \`negate\` | \`-@\` → ${example("-@")} |
| everything else | \`snake_case\` → \`camelCase\` | \`has_many\` → ${example("has_many")} |

Constructor details: a class's own \`self.new\` is the constructor, as
\`initialize\` is: Ruby's \`Klass.new\` and JS's \`new Klass\` are one operation
(\`ActiveSupport::TimeZone.new\`, \`values/time_zone.rb:216\`, beside
\`#initialize\` at \`:301\`). Where a class defines both, the call gates compare
the constructor against \`new\` then \`initialize\`, with \`new\`'s \`super\` spent
on \`initialize\`. A \`ClassMethods#new\` in the class's own Ruby file pairs the
same way. A module's \`initialize\`, or a \`ClassMethods#new\`, defined in another
Ruby file is matched through the \`@inlinedFrom\` tag on the constructor it is
inlined into (RFC 0188), and a module method whose body calls \`super\` through
the tag on the includer's method of the same name (RFC 0197).

Any other \`new\`, an instance method or a module's own \`self.new\`, maps to
\`constructor\` only when its Ruby file does NOT also define \`initialize\`.
Beside \`initialize\` (\`ActionController::Renderer#new\`, \`renderer.rb:72\`,
next to \`#initialize\` at \`:111\`) it WRAPS the constructor, so it is a second
Ruby member, not a second spelling of the same one.

Predicate-form details: a predicate whose Ruby file ALSO defines the bare name
(\`Logger#debug\` next to \`Logger#debug?\`) offers the QUOTED LITERAL spelling
first — \`get "debug?"\` — because its camel candidate names the sibling, not the
predicate. \`is_*?\` collapses to a single camel candidate so trails can't
land the redundant doubled \`isIsNumber\`. Already-predicate prefixes keep the
\`is*\` fallback because the disambiguating alias is sometimes needed when the bare
name collides with a macro (e.g. \`isHasOne()\` alongside the \`Model.hasOne\`
declaration). A \`Q\` suffix (\`activeConnectionsQ\`) is never a
candidate: \`xQ\` is not a trails spelling of \`x?\`, so port a predicate whose
bare camel name is taken as \`is*\` (or the quoted literal). A \`has*\` spelling is
a candidate only for a bare predicate Rails itself aliases to a \`has_*?\` method
(${hasPredicates}); a blanket \`has*\` would collide with a sibling \`has_*?\`, as
\`encrypted_attributes?\` does with \`has_encrypted_attributes?\`. A predicate whose
subject is a plural noun also gets \`has*\` (${pluralPredicates}). Leading underscores and runs of underscores collapse like a single
underscore (\`visit__regexp\` → \`visitRegexp\`), and underscore-before-capital
collapses too (\`visit_Arel_Nodes_X\` → \`visitArelNodesX\`).

Private-helper details: every candidate above additionally offers its
\`_\`-prefixed spelling as a LAST candidate (\`convert_value_to_parameters\` →
\`_convertValueToParameters\`). trails prefixes a private helper with \`_\` to keep
it off the public surface — the convention \`packages/parity/eslint/rails-private-methods.json\`
is generated from — so a Ruby private method legitimately ports underscored.
Being last, it never moves an existing pairing. \`parity:api:extra\` and the
naming-shape label accept it only where the paired Ruby method is private: a
public Ruby \`foo\` does not credit an invented \`_foo\` (RFC 0208). The fixed JS spellings
(\`constructor\`, \`toString\`, \`toJSON\`, \`toSql\`, \`negate\`) are excluded: those
are language-mandated names, not helper names.

Setter-form details: a Ruby \`name=\` writer matches the bare camel accessor
first, and \`set#{Name}\` second. The \`set*\` fallback covers writers whose Rails
body blocks on I/O — \`has_one\`'s \`#{name}=\` removes and persists the displaced
target inline — which a synchronous JS property setter cannot express. There the
promise-returning \`setAccount\` **is** the port of \`account=\`. Both spellings are
supported and both score as the port — the candidate list is a fallback chain, not
a migration: a sync accessor alone still matches, as it always did.
Underscore-prefixed
writers (\`_reflections=\`) are \`class_attribute\` storage slots, never blocking
writers, so they get no \`set*\` candidate. The ordering flips when the Ruby
surface defines the matching *reader* too (\`beginning_of_week\` alongside
\`beginning_of_week=\`): the reader has claimed the bare camel name, so the writer
is offered \`set#{Name}\` first — unless Ruby also defines \`set_#{base}\`, whose
own port already owns that spelling.

The quoted Ruby name comes last, for a writer Ruby calls with more than the value:
\`def attribute=(attr_name, value)\` is \`"attribute="(attrName, value)\`. A JS
setter takes one argument.

Name-collision details: a Ruby method whose name is also a JS **property**
keeps its Rails name and stays a method — \`CollectionProxy#length\`
(\`activerecord/lib/active_record/associations/collection_proxy.rb:786-795\`) is
\`length()\`, not a \`length\` getter, because loading the target is asynchronous
in trails and a property cannot await. Ruby has no property/method ambiguity,
so \`person.pets.length\` counts there while \`collection.length\` here reads the
METHOD. The delegated \`length\` therefore refuses primitive coercion
(\`relation/delegation.ts\`): \`collection.length > 0\` and
\`\${collection.length}\` throw rather than silently reading \`NaN\` or the
function source. Write \`await collection.length()\`, or
\`await collection.size()\` for Rails' \`size\`.

## Operators

These Ruby operator methods have no parity:api counterpart (map them to named
methods like \`get()\`/\`set()\` as the surrounding code does):

${operatorList}

The named spelling a given class picked is pinned per Ruby fqn in
\`OPERATOR_SPELLING_BY_FQN\` (\`packages/parity/lib/api-compare/operator-order-spelling.ts\`) —
\`Arel::Math#*\` is \`multiply\`, \`Arel::Table#[]\` is \`get\`. Both the method-ORDER
manifest and \`parity:api:extra\` resolve operators through that table, so a
ported operator sorts into its Rails slot and does not read as extra surface.
The pin is per-class on purpose: \`<<\` is \`bitwiseShiftLeft\` on \`Arel::Math\` and
means _append_ on the collectors, so a global entry would mis-credit them.

## Reserved-word locals

A Ruby local, parameter, or kwarg binding whose name is a JS reserved word
(\`throw\`, \`default\`, \`class\`, …; \`JS_RESERVED_WORDS\`) cannot be a TS
binding name. It is ported with a trailing underscore: \`translate(key = nil,
throw: false, …)\` (\`i18n.rb:212\`) destructures \`{ throw: throw_ = false }\`
and passes \`throw_\` on. \`parity:api:calls:args\` reads \`throw_\` as Ruby
\`throw\`. Any other spelling (\`throwOption\`) is a
rename the gate reports.

## Token renames

Applied to every identifier before camelization (and the equivalent applies to
file paths). A token is renamed when it starts the identifier or follows an
underscore, and ends at an underscore, the end, or the next capital — so
\`ERBUtilTest\` is \`TSEUtilTest\` and \`erb_util\` is \`tseUtil\`, while
\`verb_name\` and \`Herbert\` are left alone. There is no \`erb\` anywhere in
trails:

| Ruby token | trails token |
| ---------- | ------------ |
${renameRows}

Test names are not an exception. Rails'
\`test "ERB::Util.html_escape should escape unsafe characters"\`
(\`activesupport/test/core_ext/string_ext_test.rb:1086\`) is
\`it("TSE::Util.html_escape should escape unsafe characters")\` in
\`core-ext/string-ext.test.ts\`. It still credits: \`normalizeErb\` in
\`packages/parity/lib/test-compare/compare.ts\` applies this table to both sides of the
comparison, so the Ruby name and the TSE-spelled trails name normalize to the
same key. \`ERB\` survives in trails only where the text quotes the Ruby side —
a JSDoc \`Mirrors:\` line naming \`ERB::Util\`, a Rails path like
\`core_ext/erb/util.rb\`, or fixtures-compare's statuses for Rails YAML that
genuinely is ERB.

## File paths

Ruby \`foo_bar.rb\` → \`foo-bar.ts\` (kebab-case), with these path-segment aliases
applied first (trails railties are not \`Rails::Railtie\` subclasses):

| Ruby segment | trails segment |
| ------------ | -------------- |
${pathAliasRows}

Rails nests each command one directory deep and suffixes the file; trails
flattens both segments onto one file, so
\`commands/<dir>/<dir>_command.rb\` → \`commands/<dir kebab-cased>.ts\`
(\`commands/unused_routes/unused_routes_command.rb\` →
\`commands/unused-routes.ts\`). The directory and the file's stem must agree;
anything else takes the plain kebab-case rule.

### Framework railties

A framework's railtie is ported in \`@blazetrails/trailties\`, because the
framework's own package cannot depend on it. The Ruby extractor records the
file under \`trailties\` with its framework directory (\`railtiePaths\` in
vendor/sources.ts), and it maps to \`trailties/<framework>.ts\`:

| Ruby file | TS file |
| --------- | ------- |
${railtieRows}

## Skipped methods

parity:api never expects a TS counterpart for these Ruby methods:

${skipSections}

## Scoped skipped methods

parity:api skips these Ruby methods, but only within the listed files — they
have a real TS surface elsewhere, so the skip is file-scoped to avoid silencing
a genuine gap:

${scopedSkipSections}

## Ruby-only classes

parity:api expects no TS counterpart for these Ruby classes at all — neither
their methods nor their place in the inheritance chain. Each one only papers
over a gap in the Ruby standard library that JavaScript does not have:

${rubyOnlyClassSections}

## Arity overrides

The advisory arity check (arity.ts) suppresses these Ruby methods — their
positional-arg ranges diverge from the TS port for a documented reason (a Ruby
alias/delegate the extractor reads as zero-arg, a porting-pattern artifact),
not a real signature gap:

${arityOverrideSections}
`;
}
