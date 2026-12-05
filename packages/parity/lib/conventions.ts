/**
 * Shared naming conventions for Ruby → TypeScript mapping.
 * Used by compare.ts and lint-deps.ts.
 */

import * as path from "path";
import parityConfig from "../../../parity.config.js";
import type { ScopedSkipGroup, SkipGroup } from "./config.js";

export type { ScopedSkipGroup, SkipGroup } from "./config.js";
import { PLURAL_PREDICATE_ALIAS_ROWS } from "../../ruby-compat/lib/symbol.js";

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
 */
export const TOKEN_RENAMES: Record<string, string> = {
  erb: "tse",
  // A Ruby source file is a TypeScript one: I18n::Backend::Base#load_rb
  // (i18n/lib/i18n/backend/base.rb:254) loads a translation file written in
  // Ruby, and its port loads one written in JS, dispatched off the `.js`
  // extension by `load_file`.
  rb: "js",
  ERB: "TSE",
  Erb: "Tse",
  // irb is Interactive Ruby; the trails console evaluates TypeScript, so
  // `IRBConsole` (railties/lib/rails/commands/console/irb_console.rb) and the
  // irb port it drives are spelled TSREPL.
  irb: "tsrepl",
  IRB: "TSREPL",
  Irb: "Tsrepl",
  // trails lints with ESLint, never RuboCop: `apply_rubocop_autocorrect_after_generate!`
  // (railties/lib/rails/configuration.rb:134-139), `skip_rubocop?`
  // (generators/app_base.rb:392-393) and `create_rubocop_file`
  // (generators/rails/app/app_generator.rb:393-395) credit at the ESLint spelling.
  rubocop: "eslint",
  RuboCop: "ESLint",
  Rubocop: "Eslint",
  capybara: "vitest",
  Capybara: "Vitest",
  yarn: "pnpm",
  Yarn: "Pnpm",
  rails: "trails",
  Rails: "Trails",
  RAILS: "TRAILS",
  ViteRuby: "ViteAssets",
  ViteRails: "ViteTrails",
};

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
 *   `@blazetrails/vite-assets`, and no TS name spells Ruby (CLAUDE.md,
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
export const TS_CLASS_RENAMES: Record<string, string> = {
  Name: "ModelName",
  Railtie: "Trailtie",
  Railties: "Trailties",
  Rails: "Trails",
  Registry: "TypeRegistry",
  GemfileEntry: "PackageEntry",
  ViteRuby: "ViteAssets",
  ViteRails: "ViteTrails",
};

/**
 * Alternation built from `TOKEN_RENAMES` itself, so an entry added to the table
 * can never be dead code — the regex used to restate the token list and the two
 * drifted (the `rb` entry sat unreachable on main until #6043 widened the
 * literal). Longest key first so a longer token beats a shorter one that
 * suffixes it (`erb` must win over `rb`), and keys are escaped so a future entry
 * containing a metacharacter cannot corrupt the pattern.
 */
/** Longest key first (`erb` must beat `rb`), each escaped. */
function tokenRenameAlternation(): string {
  return Object.keys(TOKEN_RENAMES)
    .sort((a, b) => b.length - a.length || (a < b ? -1 : 1))
    .map((tok) => tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
}

const TOKEN_RENAME_PATTERN = new RegExp(`(^|_)(${tokenRenameAlternation()})(?=_|$|[A-Z])`, "g");

/**
 * The same table over file paths, which by this point are kebab-cased — so the
 * boundary is `\b` rather than the identifier form's `_`-anchor plus
 * CamelCase lookahead. Two patterns, one table: an entry added to
 * `TOKEN_RENAMES` used to reach method names and silently not file paths,
 * which is exactly how the `rb` entry sat dead between #6017 and #6043.
 */
const FILE_TOKEN_RENAME_PATTERN = new RegExp(
  `\\b(${tokenRenameAlternation()})\\b(?!-(?:dom-testing|html-sanitizer|api))`,
  "g",
);

/**
 * Multi-word renames, for a word that is only renamed in these phrases. trails
 * installs through a package manager, never Bundler: `run_bundle`
 * (generators/app_base.rb:705-707), `bundle_command` (:645), `bundle_install?`
 * (:671) and the `skip_bundle` option credit at the install spelling, while
 * `bundle` itself stays free for a JS bundle. vite_ruby is `vite-assets`.
 */
export const PHRASE_RENAMES: Record<string, string> = {
  apply_rails_template: "apply_trails_template",
  run_bundle: "run_install",
  bundle_command: "install_command",
  bundle_install: "install",
  skip_bundle: "skip_install",
  gemfile_entry: "package_entry",
  gemfile_entries: "package_entries",
  edit_gemfile: "edit_package_json",
  vite_ruby: "vite_assets",
};

const PHRASE_RENAME_PATTERN = new RegExp(
  `(^|_)(${Object.keys(PHRASE_RENAMES).join("|")})(?=_|$)`,
  "g",
);

export function applyTokenRenames(snake: string): string {
  return snake
    .replace(PHRASE_RENAME_PATTERN, (_m, pre, phrase: string) => pre + PHRASE_RENAMES[phrase])
    .replace(TOKEN_RENAME_PATTERN, (_m, pre, tok: string) => pre + TOKEN_RENAMES[tok]);
}

function applyFileTokenRenames(segment: string): string {
  return segment.replace(FILE_TOKEN_RENAME_PATTERN, (_m, tok: string) => TOKEN_RENAMES[tok]);
}

export function snakeToCamel(name: string): string {
  // Preserve leading underscores (e.g., _load_from → _loadFrom)
  const match = name.match(/^(_+)/);
  const prefix = match ? match[1] : "";
  const rest = applyTokenRenames(name.slice(prefix.length));
  // Match runs of `_` followed by any letter or digit so Ruby names with
  // capitalized segments (e.g. `visit_Arel_Nodes_SelectStatement`) OR
  // doubled underscores (Ruby's private-alias-target convention, e.g.
  // `visit__regexp`, `visit__no_edges`) collapse to the same camelCase
  // shape — `visit_Arel_Nodes_X → visitArelNodesX`,
  // `visit__regexp → visitRegexp`, `visit__no_edges → visitNoEdges`.
  return prefix + rest.replace(/_+([a-zA-Z0-9])/g, (_, ch: string) => ch.toUpperCase());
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
export function rubyFileTsOverride(rubyFile: string, pkg?: string): string | undefined {
  if (pkg === undefined) return undefined;
  const key = `${pkg}:${rubyFile}`;
  return Object.hasOwn(RUBY_FILE_TS_OVERRIDES, key) ? RUBY_FILE_TS_OVERRIDES[key] : undefined;
}

/** Every Ruby file `pkg` maps explicitly, in table order. */
export function overriddenRubyFiles(pkg: string): string[] {
  const prefix = `${pkg}:`;
  return Object.keys(RUBY_FILE_TS_OVERRIDES)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));
}

/** True when `rubyFile` has an explicit TS mapping in this package. */
export function hasRubyFileTsOverride(rubyFile: string, pkg?: string): boolean {
  return rubyFileTsOverride(rubyFile, pkg) !== undefined;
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
export function railsCommandFileToTs(rubyFile: string): string | undefined {
  const m = /^commands\/([a-z0-9_]+)\/([a-z0-9_]+)_command\.rb$/.exec(rubyFile);
  if (!m || m[1] !== m[2]) return undefined;
  return `commands/${applyFileTokenRenames(m[1].replace(/_/g, "-"))}.ts`;
}

/**
 * Ruby file path → expected TS file path (kebab-case, .ts extension).
 *
 * Uses `path.posix.*` so the mapping stays cross-platform stable —
 * Ruby source paths are POSIX, the rest of api-compare keys files by
 * POSIX paths, and the default `path.join` would return backslashes
 * on Windows.
 *
 * `overrides: false` answers the file the path itself mirrors, past any
 * `RUBY_FILE_TS_OVERRIDES` entry.
 */
export function rubyFileToTs(rubyFile: string, pkg?: string, overrides = true): string {
  const override = overrides ? rubyFileTsOverride(rubyFile, pkg) : undefined;
  if (override !== undefined) return override;
  const command = railsCommandFileToTs(rubyFile);
  if (command !== undefined) return command;
  const dir = path.posix.dirname(rubyFile);
  const base = path.posix.basename(rubyFile, ".rb");
  const aliasedBase = PATH_SEGMENT_ALIASES[base] ?? base;
  const kebab = aliasedBase.replace(/_/g, "-");
  const tsFile = applyFileTokenRenames(kebab) + ".ts";
  // A gem's umbrella file sits one level above its lib path, so the extractor
  // records it as `../<gem>.rb`; it ports to the package's src root, not to a
  // sibling of the package.
  if (dir === "." || dir === "..") return tsFile;
  const tsDir = dir
    .split("/")
    .map((d) => PATH_SEGMENT_ALIASES[d] ?? d)
    .map((d) => applyFileTokenRenames(d.replace(/_/g, "-")))
    .join("/");
  return path.posix.join(tsDir, tsFile);
}

export const OPERATORS = new Set([
  "[]",
  "[]=",
  "==",
  "===",
  "!=",
  "<=>",
  "<",
  "<=",
  ">",
  ">=",
  "+",
  "-",
  "*",
  "/",
  "%",
  "&",
  "|",
  "^",
  "~",
  "!",
  "!~",
  "=~",
  ">>",
  "<<",
  "~@",
]);

/**
 * Packages whose {@link PROTOCOL_DEFINITION_NAMES} definitions are scored.
 * Only-grow: a package joins through its own burndown story, once every gate
 * is green with it enrolled, and is never removed to turn a red run green.
 */
/**
 * Ruby value-protocol names that translate directly (`inspect`, the dup
 * family, `encode_with` / `init_with`, the explicit conversions), scored per
 * definition wherever {@link PROTOCOL_DEFINITION_ENROLLED_PACKAGES} lists the
 * package (RFC 0156).
 */
export const PROTOCOL_DEFINITION_NAMES: readonly string[] =
  parityConfig.conventions.protocolDefinitionNames;

/** Ruby methods parity:api never expects a TS counterpart for, by reason. */
export const SKIP_GROUPS: readonly SkipGroup[] = parityConfig.conventions.skipGroups;

/** {@link SKIP_GROUPS}, scoped to named Ruby files. */
export const SCOPED_SKIP_GROUPS: readonly ScopedSkipGroup[] =
  parityConfig.conventions.scopedSkipGroups;

/** Ruby files whose TS counterpart does not follow the kebab-case path rule. */
export const RUBY_FILE_TS_OVERRIDES: Readonly<Record<string, string>> =
  parityConfig.conventions.rubyFileTsOverrides;

export const PROTOCOL_DEFINITION_ENROLLED_PACKAGES: ReadonlySet<string> = new Set(
  parityConfig.enrollment.protocolDefinition,
);

/**
 * Packages whose Ruby bodies' CALLS to a {@link PROTOCOL_DEFINITION_NAMES} name
 * are mapped in the call gate ({@link rubyCallToTs}), so a port that drops a
 * `.dup` or an `inspect` is flagged like any other dropped call. The sibling of
 * {@link PROTOCOL_DEFINITION_ENROLLED_PACKAGES}, and only-grow on the same
 * terms: a package joins through its own burndown story once its rows are
 * converged, and is never removed to turn a red run green.
 */
export const PROTOCOL_CALL_ENROLLED_PACKAGES: ReadonlySet<string> = new Set(
  parityConfig.enrollment.protocolCall,
);

export const SKIP = new Set<string>(SKIP_GROUPS.flatMap((g) => g.names));

/** {@link SkipGroup.tsMirrorIsDrift} names, flattened. */
export const SKIP_TS_MIRROR_IS_DRIFT = new Set<string>(
  SKIP_GROUPS.filter((g) => g.tsMirrorIsDrift).flatMap((g) => g.names),
);

function scopedSkipAppliesIn(g: ScopedSkipGroup, pkg: string | undefined): boolean {
  return pkg === undefined || g.packages === undefined || g.packages.includes(pkg);
}

/** True when `rubyName` should be skipped specifically within `rubyFile`. */
export function isScopedSkip(rubyName: string, rubyFile: string, pkg?: string): boolean {
  return SCOPED_SKIP_GROUPS.some(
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
): string[] | null {
  for (const g of SCOPED_SKIP_GROUPS) {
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

/**
 * A Ruby class that exists only to paper over a gap in the Ruby standard
 * library that JavaScript has no gap in — so there is no TS class to mirror
 * and no TS method to name. Unlike {@link SKIP_GROUPS}, this is class-level:
 * both the method comparison and the inheritance check consult it, so the
 * class is neither expected as a superclass host nor scored for its members.
 *
 * This is deliberately narrow. A class trails simply has not ported yet is a
 * gap and belongs in `unported-files.ts` (whole file) or stays reported.
 */
export interface RubyOnlyClass {
  fqn: string;
  reason: string;
}

export const RUBY_ONLY_CLASSES: RubyOnlyClass[] = [
  {
    fqn: "I18n::JSON",
    reason:
      "`i18n/lib/i18n/backend/key_value.rb:7-22` defines `I18n::JSON` at load " +
      "time as whichever JSON library is installed — `:11`/`:14` wrap `Oj` in " +
      "`encode`/`decode` when the gem is present, and `:19`-`:21` falls back " +
      "to `JSON = ActiveSupport::JSON`. It is a library-selection shim, not " +
      "behavior: JavaScript has `JSON` in the language, and its " +
      "`stringify`/`parse` are that `encode`/`decode`, which is what " +
      "`KeyValue` calls directly (`packages/i18n/lib/backend/key-value.ts`). " +
      "Mirroring it would mean adding a trails class whose whole body " +
      "forwards to a global the language already provides.",
  },
];

const RUBY_ONLY_CLASS_FQNS = new Set(RUBY_ONLY_CLASSES.map((c) => c.fqn));

/**
 * A Ruby class whose methods are credited to a TS class of another name, so
 * the inheritance check must not look for a TS class under the Ruby name.
 * Unlike {@link RUBY_ONLY_CLASSES}, the method comparison still scores it.
 */
export const INHERITANCE_SKIP_CLASSES: RubyOnlyClass[] = [
  {
    fqn: "Rails::TestUnitReporter",
    reason:
      'PERMANENT: packages/trailties/CLAUDE.md, "`TestUnitReporter` has no `Minitest::StatisticsReporter` superclass (`test_unit/reporter.rb:7`)".',
  },
  {
    fqn: "Rails::TestUnit::TestParser",
    reason:
      'PERMANENT: packages/trailties/CLAUDE.md, "`TestParser` reads TypeScript, so its Ripper fallback is not ported": `class TestParser < Ripper` (test_unit/test_parser.rb:52) is the fallback.',
  },
  {
    fqn: "ActionView::DependencyTracker::RubyTracker",
    reason:
      'packages/actionview/CLAUDE.md, "`TSETracker` answers what `RubyTracker` ' +
      'answers": by operator ruling (2026-10-18) there is no `RubyTracker`; ' +
      "`ruby_tracker.rb` maps onto `dependency-tracker/tse-tracker.ts`, whose " +
      "`TSETracker` carries its methods.",
  },
  {
    fqn: "Hash",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "Class",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "DateTime",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "ERB",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "File",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "Integer",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "Object",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "Data",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
];

const INHERITANCE_SKIP_CLASS_FQNS = new Set(INHERITANCE_SKIP_CLASSES.map((c) => c.fqn));

/** True when `fqn` names an {@link INHERITANCE_SKIP_CLASSES} entry. */
export function isInheritanceSkipClass(fqn: string): boolean {
  return INHERITANCE_SKIP_CLASS_FQNS.has(fqn);
}

/** True when `fqn` names a {@link RUBY_ONLY_CLASSES} entry. */
export function isRubyOnlyClass(fqn: string): boolean {
  return RUBY_ONLY_CLASS_FQNS.has(fqn);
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

/**
 * Ruby method+file pairs whose arity is *intentionally* allowed to diverge from
 * the TS port; the advisory arity check (compare.ts) suppresses these. For
 * documented deliberate differences only, NOT to silence real gaps.
 */
export const ARITY_OVERRIDE_GROUPS: ArityOverrideGroup[] = [
  {
    reason:
      "`validates_size_of` is `alias_method :validates_size_of, :validates_length_of`, " +
      "so the Ruby extractor records the alias with zero positional params (the " +
      "alias definition carries no signature) while the TS port spells the real " +
      "`(attribute, options)` signature it forwards to.",
    names: ["validates_size_of"],
    rubyFiles: ["api.rb", "model.rb", "validations.rb", "validations/absence.rb"],
  },
  {
    reason:
      "`match?` is `delegate :match?, to: :@name` (forwards to String#match?), so the " +
      "Ruby extractor records the delegation with zero positional params while the TS " +
      "port spells the real `(pattern)` signature.",
    names: ["match?"],
    rubyFiles: ["naming.rb"],
  },
  {
    reason:
      "`build_having_clause` is `alias :build_having_clause :build_where_clause` " +
      "(query_methods.rb:1654), so the Ruby extractor records the alias with zero " +
      "positional params while the TS port spells the real `(opts, rest)` signature " +
      "it forwards to build_where_clause.",
    names: ["build_having_clause"],
    rubyFiles: ["relation/query_methods.rb", "relation.rb"],
  },
  {
    reason:
      "Static-host porting pattern (CLAUDE.md): these Rails instance/class methods " +
      "are ported as free functions taking the host class explicitly as a leading " +
      "`cls` param, so the TS arity is one higher than Rails. The receiver is the " +
      "definitional self, not a real extra argument.",
    names: ["apply_pending_attribute_modifications", "reset_default_attributes"],
    rubyFiles: ["attribute_registration.rb"],
  },
  {
    reason:
      "The real `parse_float` port is `parseFloatRails(num, precision, scale?)`, " +
      "bound to the validator via prototype assignment plus a `declare parseFloat` " +
      "type member; the by-name candidate pool only sees the zero-arg `declare` " +
      "form, not the implementation's arity.",
    names: ["parse_float"],
    rubyFiles: ["validations/numericality.rb"],
  },
  {
    reason:
      "`prepare_delete_statement` is `alias :prepare_delete_statement :prepare_update_statement` " +
      "in both to_sql.rb and mysql.rb, so the Ruby extractor records the alias with zero " +
      "positional params (the alias definition carries no signature) while the TS port spells " +
      "the real `(o)` signature it forwards to.",
    names: ["prepare_delete_statement"],
    rubyFiles: ["visitors/to_sql.rb", "visitors/mysql.rb"],
  },
  {
    reason:
      "Arel::Visitors::ToSql aliases a family of Ruby value classes to a shared " +
      "visitor body (`alias :visit_X :unsupported`, `:visit_Set :visit_Array`, " +
      "`:visit_Arel_Nodes_Quoted :visit_Arel_Nodes_Casted`), so the Ruby extractor " +
      "records each alias with zero positional params (the alias definition carries " +
      "no signature) while the TS port spells the real `(o)` / `(o, collector)` " +
      "signature it forwards to. (ToSql-only names; aliases also defined in dot.rb " +
      "live in the shared group below.)",
    names: [
      "visit_Arel_Nodes_Quoted",
      "visit_ActiveSupport_Multibyte_Chars",
      "visit_ActiveSupport_StringInquirer",
      "visit_Class",
      "visit_Hash",
      "visit_String",
    ],
    rubyFiles: ["visitors/to_sql.rb"],
  },
  {
    reason:
      "Arel::Visitors::Dot aliases its node visitors to shared bodies " +
      "(`visit__regexp`, `visit__no_edges`, `visit__children`, `visit_String`, " +
      "`visit_Array`), so the Ruby extractor records each alias with zero positional " +
      "params (the alias definition carries no signature) while the TS port spells " +
      "the real `(o)` signature it forwards to. (Dot-only names; aliases also defined " +
      "in to_sql.rb live in the shared group below.)",
    names: [
      "visit_Arel_Nodes_Regexp",
      "visit_Arel_Nodes_NotRegexp",
      "visit_Arel_Nodes_CurrentRow",
      "visit_Arel_Nodes_Distinct",
      "visit_Arel_Nodes_And",
      "visit_Arel_Nodes_Or",
      "visit_Arel_Nodes_With",
      "visit_Integer",
      "visit_Arel_Nodes_SqlLiteral",
    ],
    rubyFiles: ["visitors/dot.rb"],
  },
  {
    reason:
      "Ruby value-class visit aliases defined in BOTH to_sql.rb (alias to " +
      "`unsupported`) and dot.rb (alias to `visit_String`/`visit_Array`); the " +
      "extractor reads each alias as zero-arg in either file while the TS ports spell " +
      "the real `(o)` signature. Scoped to both files (one entry per name keeps the " +
      "override-name set globally unique).",
    names: [
      "visit_BigDecimal",
      "visit_Date",
      "visit_DateTime",
      "visit_FalseClass",
      "visit_Float",
      "visit_NilClass",
      "visit_Symbol",
      "visit_Time",
      "visit_TrueClass",
      "visit_Set",
    ],
    rubyFiles: ["visitors/to_sql.rb", "visitors/dot.rb"],
  },
];

/** Map of overridden Ruby method name → the set of Ruby files it's overridden in. */
const ARITY_OVERRIDE_FILES = new Map<string, Set<string>>();
for (const g of ARITY_OVERRIDE_GROUPS) {
  for (const name of g.names) {
    const files = ARITY_OVERRIDE_FILES.get(name) ?? new Set<string>();
    for (const f of g.rubyFiles) files.add(f);
    ARITY_OVERRIDE_FILES.set(name, files);
  }
}

/** True when the advisory arity check should skip this Ruby method in this file. */
export function isArityOverridden(rubyName: string, rubyFile: string): boolean {
  return ARITY_OVERRIDE_FILES.get(rubyName)?.has(rubyFile) ?? false;
}

/**
 * Camel-prefixes that are *already* predicates, so the bare camel form is the
 * canonical candidate and the `is*` form is only a disambiguating fallback
 * (e.g. `hasOne` + `isHasOne`). `rubyMethodToTs` matches on these and the
 * generated conventions doc enumerates them — keeping the single list here
 * means the doc can't name a different set than the matcher actually uses.
 */
export const ALREADY_PREDICATE_PREFIXES = [
  "has",
  "supports",
  "can",
  "should",
  "needs",
  "includes",
  "responds",
  "allows",
  "uses",
];

const ALREADY_PREDICATE_RE = new RegExp(`^(${ALREADY_PREDICATE_PREFIXES.join("|")})`);

/**
 * Bare Ruby predicates whose faithful TS port is a native JS *containment*
 * spelling rather than either camel form. `include?` ports to `.includes()`,
 * so without this the only candidates are `isInclude` / `include` — neither of
 * which exists on a JS string or array, and every such port had to be
 * hand-excluded from the call ratchet.
 *
 * The extra name is appended as a LAST candidate, so ports that already spell
 * `isInclude()` (CollectionAssociation, Clusivity) keep matching exactly as
 * before; this only widens what counts, it can never take a match away.
 */
/**
 * Bare predicates that Rails itself aliases to a `has_*?` method, mapped to the
 * `has*` spelling a port may use. The Rails alias is the parity basis:
 * `value?` is `alias value? has_value?`
 * (actionpack/lib/action_controller/metal/strong_parameters.rb:1001), and
 * `key?` is `alias :key? :has_key?`
 * (actionpack/lib/action_dispatch/request/session.rb:138,
 * rack/lib/rack/headers.rb:148). A blanket `has*` for every bare predicate is
 * NOT offered: `class_attribute :encrypted_attributes` generates a public
 * `encrypted_attributes?` whose `hasEncryptedAttributes` would collide with the
 * private `has_encrypted_attributes?`
 * (activerecord/lib/active_record/encryption/encryptable_record.rb:204).
 *
 * Appended as a LAST candidate, so it only widens what counts.
 */
const HAS_PREDICATE_ALIASES = new Map<string, string>([
  ["key?", "hasKey"],
  ["value?", "hasValue"],
]);

/**
 * Bare predicates whose subject is a plural noun, mapped to the `has*` spelling a
 * port may use (`active_connections?` → `hasActiveConnections`). Every
 * plural-noun predicate in `vendor/rails/*\/lib` that is not already verb-led
 * (`supports_*?`, `*_exists?`, `matches?`, `has_*?`) is admitted, flag or
 * existence test alike: `has*` is offered, never imposed, so the port picks the
 * reading. `active_connections?`
 * (activerecord/lib/active_record/connection_adapters/abstract/connection_handler.rb:157)
 * is the case that motivated it.
 *
 * Kept apart from {@link HAS_PREDICATE_ALIASES}, whose admission rule — Rails
 * itself aliases the name to a `has_*?` method — these do not meet. None of
 * them has a `has_*?` sibling in `vendor/rails/*\/lib`, so the
 * `encrypted_attributes?` collision that rule guards against cannot arise.
 *
 * Appended as a LAST candidate, so it only widens what counts.
 */
const PLURAL_PREDICATE_ALIASES = new Map<string, string>(PLURAL_PREDICATE_ALIAS_ROWS);

const CONTAINMENT_PREDICATE_ALIASES = new Map<string, string>([
  // `member?` is a Ruby alias of `include?` in Rails (finder_methods.rb,
  // strong_parameters.rb), so it gets the same containment spelling.
  ["include?", "includes"],
  ["member?", "includes"],
  // ActiveSupport's `exclude?` (Enumerable/String core-ext) is the negation;
  // a port spells it `excludes`.
  ["exclude?", "excludes"],
  // `key?` / `has_key?` stay OUT, settled: `has` is their only JS analogue and
  // is too generic as a method-NAME candidate — it would match any unrelated
  // `has()` in the file. Nothing is lost. Both Rails classes defining the
  // predicate already port under the names the rules above produce unaided:
  // `HashWithIndifferentAccess#key?`/`has_key?`/`member?`
  // (hash_with_indifferent_access.rb:150-156) is `key()`/`hasKey()`/`member()`,
  // and `Parameters#has_key?`/`key?` (strong_parameters.rb:253-254) likewise.
  // `has` remains a CALL alias in `JS_ENUMERABLE_ALIASES`, where the file's
  // symbol set is not at stake.
]);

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
): string[] | null {
  if (SKIP.has(name) && !isScoredProtocolDefinition(name, pkg)) return null;
  return rubyMethodToTsIgnoringSkip(name, siblingRubyNames);
}

/**
 * {@link rubyMethodToTs} for a CALL made in a body of package `pkg`: a
 * {@link PROTOCOL_DEFINITION_NAMES} name is mapped where `pkg` is in
 * {@link PROTOCOL_CALL_ENROLLED_PACKAGES}, and skipped elsewhere as before.
 */
export function rubyCallToTs(name: string, pkg: string | undefined): string[] | null {
  if (name === "new") return ["constructor"];
  if (
    pkg !== undefined &&
    PROTOCOL_CALL_ENROLLED_PACKAGES.has(pkg) &&
    PROTOCOL_DEFINITION_NAMES.includes(name)
  ) {
    return rubyMethodToTsIgnoringSkip(name);
  }
  return rubyMethodToTs(name);
}

function isScoredProtocolDefinition(name: string, pkg: string | undefined): boolean {
  return (
    pkg !== undefined &&
    PROTOCOL_DEFINITION_ENROLLED_PACKAGES.has(pkg) &&
    PROTOCOL_DEFINITION_NAMES.includes(name)
  );
}

/**
 * Ruby's copy hooks, each mapped to the copy methods that run it. `Object#dup`
 * calls `initialize_dup` and `Object#clone` calls `initialize_clone`, both of
 * which default to `initialize_copy`, and JS has no `Object#dup`, so a port
 * may land the hook's body in either hook's spelling or in an own copy method
 * that runs it. compare.ts lets one TS member answer only one hook per file.
 */
export const COPY_HOOKS: ReadonlyMap<string, readonly string[]> = new Map([
  ["initialize_copy", ["dup", "clone"]],
  ["initialize_dup", ["dup"]],
]);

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
/** Ruby names whose TS counterpart is a fixed JS spelling, not a portable identifier. */
const FIXED_TS_SPELLINGS = new Set([
  "initialize",
  "new",
  "to_s",
  "to_str",
  "to_json",
  "to_sql",
  "-@",
]);

export function rubyMethodToTsIgnoringSkip(
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
): string[] | null {
  const candidates = rubyMethodToTsWithoutUnderscore(name, siblingRubyNames);
  if (candidates === null) return null;
  // trails prefixes a private helper with `_` to keep it off the public
  // surface — the convention `packages/parity/eslint/rails-private-methods.json` is generated
  // from — so Ruby's `convert_value_to_parameters` legitimately ports as
  // `_convertValueToParameters`. The underscored spelling is offered LAST, so it
  // only ever widens what counts and can never move an existing pairing.
  // The fixed JS spellings (`constructor`, `toString`, `toJSON`, `toSql`,
  // `negate`) are language-mandated names, never private-helper names, so they
  // are left alone.
  if (FIXED_TS_SPELLINGS.has(name)) return candidates;
  const underscored = candidates
    .filter((c) => /^[a-zA-Z][A-Za-z0-9]*$/.test(c))
    .map((c) => "_" + c);
  return [...new Set([...candidates, ...underscored])];
}

/**
 * The TS candidates for a class's own `self.new`, or for a `ClassMethods#new`
 * a class in the same Ruby file extends (RFC 0188). Ruby's `Klass.new` and
 * JS's `new Klass` are one operation, so it is the constructor whether or not
 * an `initialize` sits beside it. `rubyMethodToTs("new", …)` is the rule for
 * every other `new`.
 */
export const OWN_NEW_TS_CANDIDATES: readonly string[] = ["constructor"];

function rubyMethodToTsWithoutUnderscore(
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
): string[] | null {
  if (OPERATORS.has(name)) return null;
  // An instance-level or module-level `new` beside `initialize`
  // (`ActionController::Renderer#new`, `renderer.rb:72`, next to `#initialize`
  // at `:111`) WRAPS the constructor; it is a second Ruby member, not a second
  // spelling of the same one.
  if (name === "new" && siblingRubyNames?.has("initialize") === true) return null;
  if (name === "initialize") return ["constructor"];
  if (name === "new") return ["constructor", "new"];
  if (name === "to_s" || name === "to_str") return ["toString"];
  if (name === "to_json") return ["toJSON"];
  if (name === "to_sql") return ["toSql"];
  // Ruby unary minus (`-@`) ports to a named `negate` method (e.g.
  // ActiveSupport::Duration#-@ → Duration#negate).
  if (name === "-@") return ["negate"];
  if (name === "to_a") return ["toA", "toArray"];
  if (COPY_HOOKS.has(name)) {
    const own = snakeToCamel(name);
    const other = [...COPY_HOOKS.keys()].filter((h) => h !== name).map(snakeToCamel);
    const copies = COPY_HOOKS.get(name)!.filter((c) => siblingRubyNames?.has(c) !== true);
    return [own, ...other, ...copies];
  }

  if (name.endsWith("?")) {
    const base = name.slice(0, -1);
    const camel = snakeToCamel(base);
    // When the Ruby file ALSO defines the bare `foo` next to `foo?`
    // (`Logger#debug` and `Logger#debug?`), the camel candidate `debug` names
    // the sibling, and pairing `debug?` with the port of `debug` compares two
    // unrelated bodies. The quoted literal spelling is a legal TS member name
    // and is how trails ports such a predicate (`get "debug?"` in logger.ts),
    // so offer it FIRST in that case — and only in it, so no existing pairing
    // moves.
    const collides = siblingRubyNames?.has(base) === true;
    const literal = collides ? [snakeToCamel(base) + "?"] : [];
    const lead = /^_*/.exec(camel)![0];
    const isPrefixed = lead + "is" + camel.slice(lead.length).replace(/^./, (c) => c.toUpperCase());
    // Names already starting with `is_` collapse to one candidate so
    // `is_number?` → ["isNumber"] (not ["isIsNumber", "isNumber"]).
    // The `isPrefixed` form is intentionally NOT offered as a fallback
    // here — Ruby already conveys the predicate via the `is_` prefix,
    // and offering `isIsNumber` would let a trails author land that
    // doubled form and still get parity:api credit. Test on the Ruby
    // base name (with the underscore) so e.g. `isolation_level?` —
    // which camelizes to `isolationLevel` — is NOT swept into this
    // branch.
    if (base.startsWith("is_")) {
      return [...literal, camel];
    }
    // Other already-predicate Ruby prefixes (has_one?, supports_x?,
    // can_y?, …) keep both candidates: the canonical camel form
    // (`hasOne`) and the isPrefixed fallback (`isHasOne`). The
    // fallback exists because trails sometimes needs the disambiguating
    // alias when the bare name collides with a macro (e.g. Reflection
    // exposes `isHasOne()` as a predicate alongside the `Model.hasOne`
    // association declaration).
    if (ALREADY_PREDICATE_RE.test(camel)) {
      return [...literal, camel, isPrefixed];
    }
    const containment = CONTAINMENT_PREDICATE_ALIASES.get(name);
    if (containment !== undefined) {
      return [...literal, isPrefixed, camel, containment];
    }
    const hasAlias = HAS_PREDICATE_ALIASES.get(name) ?? PLURAL_PREDICATE_ALIASES.get(name);
    return [...literal, isPrefixed, camel, ...(hasAlias === undefined ? [] : [hasAlias])];
  }

  if (name.endsWith("!")) {
    const base = name.slice(0, -1);
    return [snakeToCamel(base) + "Bang"];
  }

  if (name.endsWith("=")) {
    const base = name.slice(0, -1);
    // A Ruby PREDICATE writer carries the `?` into the writer name —
    // `Struct.new(:exclude_end?)` generates `exclude_end?=` alongside its
    // `exclude_end?` reader. The `?` is not a legal TypeScript identifier
    // character, so strip it before spelling the candidates; the reader half
    // is already handled by the predicate rules below.
    const camel = snakeToCamel(base.endsWith("?") ? base.slice(0, -1) : base);
    // Underscore-prefixed writers are `class_attribute` storage slots
    // (`_reflections=`), never blocking writers — `set_reflections` would only
    // be a nonsense candidate, so they keep the bare form alone.
    if (camel.startsWith("_")) return [camel];
    // `setX` is offered *after* the bare camel name so plain-value writers
    // (`table_name=`) keep matching the accessor they always matched. It exists
    // for writers whose Rails body blocks on I/O — has_one's `#{name}=`
    // persists the displacement inline (has_one_association.rb:59-84) — which a
    // synchronous JS property setter cannot express; the awaitable `set#{Name}`
    // is the faithful rendering there (RFC 0068).
    const setter = "set" + camel.charAt(0).toUpperCase() + camel.slice(1);
    // …unless the Ruby surface also defines the *reader* `#{base}`: that reader
    // has already claimed the bare camel name, so leaving it first here
    // resolves the writer to the reader's body and reports every call the
    // writer's Ruby body makes as missing (`Date.beginning_of_week=` →
    // `beginningOfWeek`, losing `find_beginning_of_week!`). With the pair
    // present, `set#{Name}` is the only spelling that can be the writer.
    // …and only when Ruby has no `set_#{base}` of its own: `content_type=`
    // sits next to a private `set_content_type` (actionpack
    // `http/response.rb:75-81`), whose port already owns `setContentType`.
    const readerBase = base.endsWith("?") ? base.slice(0, -1) : base;
    if (siblingRubyNames?.has(base) && !siblingRubyNames.has(`set_${readerBase}`))
      return [setter, camel];
    return [camel, setter];
  }

  return [snakeToCamel(name)];
}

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
export function explainConventions(): string {
  // Render the candidate TS *symbol names* (not call expressions) — a Ruby
  // setter like `name=` maps to a symbol named `name`, which may be a method
  // or an accessor, so trailing `()` would be misleading.
  const example = (ruby: string): string => {
    const ts = rubyMethodToTs(ruby);
    if (ts === null) return "_(skipped)_";
    return ts.map((c) => `\`${c}\``).join(" or ");
  };

  const renameRows = Object.entries(TOKEN_RENAMES)
    .map(([from, to]) => `| \`${from}\` | \`${to}\` |`)
    .join("\n");

  const pathAliasRows = Object.entries(PATH_SEGMENT_ALIASES)
    .map(([from, to]) => `| \`${from}\` | \`${to}\` |`)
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

  const skipSections = SKIP_GROUPS.map((g) => {
    const names = g.names.map((n) => `\`${n}\``).join(", ");
    return `- ${g.reason}\n  - ${names}`;
  }).join("\n");

  const rubyOnlyClassSections = RUBY_ONLY_CLASSES.map(
    (c) => `- \`${c.fqn}\`\n  - ${c.reason}`,
  ).join("\n");

  const arityOverrideSections = ARITY_OVERRIDE_GROUPS.map((g) => {
    const names = g.names.map((n) => `\`${n}\``).join(", ");
    return `- ${g.reason}\n  - ${names}`;
  }).join("\n");

  const scopedSkipSections = SCOPED_SKIP_GROUPS.map((g) => {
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
  }).join("\n");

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
| \`name=\` (setter) | bare camel name, \`set*\` fallback | \`table_name=\` → ${example("table_name=")} |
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
