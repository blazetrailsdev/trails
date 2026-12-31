import { RUBY_SKIP_GROUPS } from "./ruby-conventions.js";
import { PLURAL_PREDICATE_ALIAS_ROWS } from "./sibling.js";

export interface NamingTables {
  tokenRenames: Readonly<Record<string, string>>;
  phraseRenames: Readonly<Record<string, string>>;
  pathSegmentAliases: Readonly<Record<string, string>>;
}

export interface NamingConventions {
  tables: NamingTables;
  tokenRenamePattern: RegExp;
  fileTokenRenamePattern: RegExp;
  phraseRenamePattern: RegExp;
  skip: ReadonlySet<string>;
}

export const TOKEN_RENAMES: Record<string, string> = {
  erb: "tse",
  rb: "js",
  ERB: "TSE",
  Erb: "Tse",
  irb: "tsrepl",
  IRB: "TSREPL",
  Irb: "Tsrepl",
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

export const PATH_SEGMENT_ALIASES: Record<string, string> = {
  yarn: "pnpm",
  railtie: "trailtie",
  railties: "trailties",
};

function tokenRenameAlternation(tokenRenames: Readonly<Record<string, string>>): string {
  const keys = Object.keys(tokenRenames);
  if (keys.length === 0) return "(?!)";
  return keys
    .sort((a, b) => b.length - a.length || (a < b ? -1 : 1))
    .map((tok) => tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
}

export function compileNaming<T extends NamingTables>(
  tables: T,
  skipNames: Iterable<string>,
): NamingConventions & { tables: T } {
  const tokens = tokenRenameAlternation(tables.tokenRenames);
  return {
    tables,
    tokenRenamePattern: new RegExp(`(^|_)(${tokens})(?=_|$|[A-Z])`, "g"),
    fileTokenRenamePattern: new RegExp(
      `\\b(${tokens})\\b(?!-(?:dom-testing|html-sanitizer|api))`,
      "g",
    ),
    phraseRenamePattern: new RegExp(
      `(^|_)(${tokenRenameAlternation(tables.phraseRenames)})(?=_|$)`,
      "g",
    ),
    skip: new Set(skipNames),
  };
}

export const APP_CONVENTIONS: NamingConventions = compileNaming(
  {
    tokenRenames: TOKEN_RENAMES,
    phraseRenames: PHRASE_RENAMES,
    pathSegmentAliases: PATH_SEGMENT_ALIASES,
  },
  RUBY_SKIP_GROUPS.flatMap((g) => g.names),
);
const APP = APP_CONVENTIONS;

export function applyTokenRenames(snake: string, conventions: NamingConventions = APP): string {
  const { phraseRenames, tokenRenames } = conventions.tables;
  return snake
    .replace(
      conventions.phraseRenamePattern,
      (_m, pre, phrase: string) => pre + phraseRenames[phrase],
    )
    .replace(conventions.tokenRenamePattern, (_m, pre, tok: string) => pre + tokenRenames[tok]);
}

function applyFileTokenRenames(segment: string, conventions: NamingConventions): string {
  return segment.replace(
    conventions.fileTokenRenamePattern,
    (_m, tok: string) => conventions.tables.tokenRenames[tok],
  );
}

export function snakeToCamel(name: string, conventions: NamingConventions = APP): string {
  const match = name.match(/^(_+)/);
  const prefix = match ? match[1] : "";
  const rest = applyTokenRenames(name.slice(prefix.length), conventions);
  return prefix + rest.replace(/_+([a-zA-Z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

export function railsCommandFileToTs(
  rubyFile: string,
  conventions: NamingConventions = APP,
): string | undefined {
  const m = /^commands\/([a-z0-9_]+)\/([a-z0-9_]+)_command\.rb$/.exec(rubyFile);
  if (!m || m[1] !== m[2]) return undefined;
  return `commands/${applyFileTokenRenames(m[1].replace(/_/g, "-"), conventions)}.ts`;
}

export function rubyFileToTs(rubyFile: string, conventions: NamingConventions = APP): string {
  const command = railsCommandFileToTs(rubyFile, conventions);
  if (command !== undefined) return command;
  const aliases = conventions.tables.pathSegmentAliases;
  const segments = rubyFile
    .replace(/\.rb$/, "")
    .split("/")
    .map((d) => applyFileTokenRenames((aliases[d] ?? d).replace(/_/g, "-"), conventions));
  if (segments.length === 2 && segments[0] === "..") segments.shift();
  return `${segments.join("/")}.ts`;
}

const shortName = (constant: string): string => constant.split("::").at(-1)!;

export function exportedName(
  owner: string,
  rubyOwners: readonly string[],
  declared: readonly string[],
): string {
  const whole = owner.replaceAll("::", "");
  const isOther = rubyOwners.some((other) => other !== owner && shortName(other) === whole);
  return declared.includes(whole) && !isOther ? whole : shortName(owner);
}

export const OPERATORS = new Set(
  "[] []= == === != <=> < <= > >= + - * / % & | ^ ~ ! !~ =~ >> << ~@".split(" "),
);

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
  "may",
];

const ALREADY_PREDICATE_RE = new RegExp(`^(${ALREADY_PREDICATE_PREFIXES.join("|")})`);

export const HAS_PREDICATE_ALIASES = new Map<string, string>([
  ["key?", "hasKey"],
  ["value?", "hasValue"],
]);

export const PLURAL_PREDICATE_ALIASES = new Map<string, string>(PLURAL_PREDICATE_ALIAS_ROWS);

export const CONTAINMENT_PREDICATE_ALIASES = new Map<string, string>([
  ["include?", "includes"],
  ["member?", "includes"],
  ["exclude?", "excludes"],
]);

export const COPY_HOOKS: ReadonlyMap<string, readonly string[]> = new Map([
  ["initialize_copy", ["dup", "clone"]],
  ["initialize_dup", ["dup"]],
]);

const FIXED_TS_SPELLINGS = new Set([
  "initialize",
  "new",
  "to_s",
  "to_str",
  "to_json",
  "to_sql",
  "-@",
]);

export function rubyMethodToTs(
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
  conventions: NamingConventions = APP,
): string[] | null {
  if (conventions.skip.has(name)) return null;
  return rubyMethodToTsIgnoringSkip(name, siblingRubyNames, conventions);
}

export function rubyMethodToTsIgnoringSkip(
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
  conventions: NamingConventions = APP,
): string[] | null {
  const candidates = rubyMethodToTsWithoutUnderscore(name, siblingRubyNames, conventions);
  if (candidates === null) return null;
  if (FIXED_TS_SPELLINGS.has(name)) return candidates;
  const underscored = candidates
    .filter((c) => /^[a-zA-Z][A-Za-z0-9]*$/.test(c))
    .map((c) => "_" + c);
  return [...new Set([...candidates, ...underscored])];
}

function rubyMethodToTsWithoutUnderscore(
  name: string,
  siblingRubyNames: ReadonlySet<string> | undefined,
  conventions: NamingConventions,
): string[] | null {
  const camelize = (snake: string): string => snakeToCamel(snake, conventions);
  if (OPERATORS.has(name)) return null;
  if (name === "new" && siblingRubyNames?.has("initialize") === true) return null;
  if (name === "initialize") return ["constructor"];
  if (name === "new") return ["constructor", "new"];
  if (name === "to_s" || name === "to_str") return ["toString"];
  if (name === "to_json") return ["toJSON"];
  if (name === "to_sql") return ["toSql"];
  if (name === "-@") return ["negate"];
  if (name === "to_a") return ["toA", "toArray"];
  if (COPY_HOOKS.has(name)) {
    const own = camelize(name);
    const other = [...COPY_HOOKS.keys()].filter((h) => h !== name).map(camelize);
    const copies = COPY_HOOKS.get(name)!.filter((c) => siblingRubyNames?.has(c) !== true);
    return [own, ...other, ...copies];
  }

  if (name.endsWith("?")) {
    const base = name.slice(0, -1);
    const camel = camelize(base);
    const collides = siblingRubyNames?.has(base) === true;
    const literal = collides ? [camelize(base) + "?"] : [];
    const lead = /^_*/.exec(camel)![0];
    const isPrefixed = lead + "is" + camel.slice(lead.length).replace(/^./, (c) => c.toUpperCase());
    if (base.startsWith("is_")) {
      return [...literal, camel];
    }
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
    return [camelize(base) + "Bang"];
  }

  if (name === "attribute=") return ["attribute", "setAttribute", name];
  if (name.endsWith("=")) {
    const base = name.slice(0, -1);
    const camel = camelize(base.endsWith("?") ? base.slice(0, -1) : base);
    if (camel.startsWith("_")) return [camel];
    const setter = "set" + camel.charAt(0).toUpperCase() + camel.slice(1);
    const readerBase = base.endsWith("?") ? base.slice(0, -1) : base;
    if (siblingRubyNames?.has(base) && !siblingRubyNames.has(`set_${readerBase}`))
      return [setter, camel];
    return [camel, setter];
  }

  return [camelize(name)];
}

export const plain = (name: string): string => name.replace(/[-_:]/g, "").toLowerCase();
