// Phase 3 of parity:test's assertion comparison (after count in compare.ts
// and normalized *kind* in assertion-kinds.ts): compare the literal EXPECTED
// VALUE each mapped assertion checks. A kind histogram treats `assert_equal 5,
// foo` / `expect(foo).toEqual(5)` and `assert_equal 3, foo` /
// `expect(foo).toEqual(4)` as identical (both `{equal: 1}`), yet the second pair
// asserts different constants — a fidelity gap only a value comparison catches.
//
// The extractors (extract-ts-core.ts / extract-ruby-tests.rb) emit an
// `assertionValues` array in lockstep with `assertionKinds`: for each assertion,
// a normalized literal token (see the encoding below) when the expected argument
// is a literal, or `null` when it is a computed expression/variable we can't
// statically compare. This module folds those into per-kind value multisets and
// diffs them.
//
// Literal token encoding (a tagged string so `5` the number and `"5"` the string
// never collide): `n:<num>` number, `s:<text>` string, `b:true`/`b:false` bool,
// `x:nil` nil/null/undefined. Both extractors emit this same encoding.
//
// Normalization applied (documented deviations): Ruby `nil` and TS `null` /
// `undefined` all fold to `x:nil`; a Ruby symbol (`y:foo`) folds to the same
// `s:foo` token as the string `"foo"` (symbol-vs-string is not a fidelity
// divergence for a ported assertion); a bare lower-snake identifier folds onto
// its camelCase spelling (`s:author_name` and `s:authorName` are one token),
// since trails camelCases every attribute/method name and Rails does not; a
// whole-token kebab trails value matches the Rails snake_case token it
// translates (`s:my-template` against `s:my_template`, foldKebabValues). NOT
// normalized: numeric width/precision
// (`n:5` ≠ `n:5.0`), string case/whitespace, or regex/array/hash literals (those
// arrive as `null` — a non-literal — and are skipped, never compared).
//
// RFC 0088 (the `date` gem port) returns Temporal types where Ruby returns
// Date/DateTime/Time, so a faithful port pairs `assert_equal Date.new(2001,2,3),
// …` with `expect(…).toEqual(Temporal.PlainDate.from("2001-02-03"))`. Both are
// method calls, so both extractors emit `null` and the kind is skipped: the
// value counter cannot rise for that shape, with no exclusion list needed. See
// the regression test in assertion-values.test.ts.

import { TOKEN_RENAMES } from "@blazetrails/parity/conventions";
import {
  VALUE_BEARING_KINDS,
  normalizeRailsKind,
  normalizeTrailsKind,
} from "@blazetrails/app-parity/test-compare/assertion-kinds";

/** Per-kind literal-value divergence between a matched Rails/trails pair. */
export interface ValueDelta {
  /** canonical value-bearing kind */
  kind: string;
  /** sorted literal tokens asserted on the Rails side */
  rails: string[];
  /** sorted literal tokens asserted on the trails side */
  trails: string[];
}

interface SideKind {
  /** total occurrences of this kind (literal or not) */
  total: number;
  /** the literal tokens captured (length ≤ total; < total means some non-literal) */
  captured: string[];
  /**
   * Indices into `captured` whose assertion compares whitespace-insensitively
   * (see LOOSE_RAILS_KINDS). Tracked per assertion, not per test case: a test
   * that mixes `must_be_like` with a plain `must_equal` must still compare the
   * `must_equal` operand verbatim.
   */
  loose: Set<number>;
  /** The unfolded tokens, for {@link foldKebabValues}. */
  raw: string[];
  /** Indices into `captured` whose value is a Symbol: Ruby's `:name`, or a data-position `Symbol.for("name")`. */
  symbols: Set<number>;
}

/**
 * Fold a lockstep (kinds, values) pair into a per-canonical-kind map, keeping
 * only value-bearing kinds. `total` counts every occurrence; `captured` holds
 * the literal tokens (a `null` value — a non-literal expected argument —
 * increments `total` but adds no token, so `captured.length < total` marks the
 * kind as "not fully literal" and downstream comparison skips it).
 */
function collectSide(
  kinds: string[],
  values: (string | null)[] | undefined,
  side: "rails" | "trails",
): Map<string, SideKind> {
  const normalize = side === "rails" ? normalizeRailsKind : normalizeTrailsKind;
  const map = new Map<string, SideKind>();
  for (let i = 0; i < kinds.length; i++) {
    const kind = normalize(kinds[i]);
    if (!kind || !VALUE_BEARING_KINDS.has(kind)) continue;
    let entry = map.get(kind);
    if (!entry) {
      entry = { total: 0, captured: [], loose: new Set(), raw: [], symbols: new Set() };
      map.set(kind, entry);
    }
    entry.total++;
    const value = values?.[i];
    if (value != null) {
      if (LOOSE_RAILS_KINDS.has(kinds[i])) entry.loose.add(entry.captured.length);
      if (value.startsWith("y:")) entry.symbols.add(entry.captured.length);
      const spelled = value.replace(/^y:/, "s:");
      entry.raw.push(spelled);
      const token = foldIvarToken(foldSymbolToken(spelled));
      entry.captured.push(
        foldRenamedExtensionToken(side === "trails" ? foldDumpStatementToken(token) : token),
      );
    }
  }
  return map;
}

/**
 * Fold a string token's leading `:` — trails spells a Ruby Symbol VALUE as the
 * colon-prefixed string (`:short` is `":short"`, CLAUDE.md "A Ruby Symbol is a
 * JS string, never a JS `Symbol`"), while the Ruby extractor renders `:short`
 * as the bare `s:short`. Applied to BOTH sides so every spelling of the pair —
 * Ruby symbol, Ruby string, trails colon-string, trails bare string — folds
 * onto one token, which is the same "symbol-vs-string is not a fidelity
 * divergence" rule the encoding comment already states.
 */
function foldSymbolToken(token: string): string {
  return token.startsWith("s::") ? `s:${token.slice(3)}` : token;
}

/**
 * Fold a Ruby instance variable onto its trails spelling: `@object` is
 * `this.object`. `assert_difference` renders the expression it was given into
 * its failure message (`activesupport/lib/active_support/testing/assertions.rb:126`),
 * so `-> { @object.num }` reads `` `@object.num` `` where the ported
 * `() => this.object.num` reads `` `this.object.num` ``
 * (`activesupport/test/test_case_test.rb:51-58`). An `@` after a word
 * character or another `@` is not an ivar. Applied to BOTH sides.
 */
const IVAR_RE = /(?<![\w@])@(?=[a-z_])/g;

function foldIvarToken(token: string): string {
  return token.startsWith("s:") ? `s:${token.slice(2).replace(IVAR_RE, "this.")}` : token;
}

/**
 * Fold a trails schema-dump line onto the Ruby DSL line Rails dumps. The trails
 * SchemaDumper writes a TS schema file where Rails' writes `schema.rb`, so the
 * same dumped statement is `await ctx.createEnum("mood", ["sad","ok"]);` /
 * `t.enum("current_mood", { enumType: "mood" })` on the trails side and
 * `create_enum "mood", ["sad", "ok"]` / `t.enum "current_mood", enum_type: "mood"`
 * on the Rails side (activerecord/test/cases/adapters/postgresql/enum_test.rb:108-117),
 * and `create_schema` / `create_table` / `add_foreign_key "a", "b"`
 * (activerecord/test/cases/adapters/postgresql/schema_test.rb:1049-1098),
 * and the PostgreSQL dumper's `// Note that some types …` header is Ruby's
 * `# Note …` (enum_test.rb:106). That is the dump file's host language, not a
 * fidelity divergence. Only those evidenced shapes fold, and only on the trails
 * side. The fold turns such a call's parentheses into Ruby's
 * bare call (an unterminated prefix such as
 * `await ctx.createEnum("x"` folds too, for `assert_not_includes` at
 * enum_test.rb:254), unwraps a trailing options object into kwargs and spaces
 * a string array's commas as Ruby's `inspect` does; foldNameToken then aligns
 * `create_enum` / `enum_type`.
 */
const DUMP_STATEMENT_RE =
  /^s:(?:await ctx\.(createEnum|createSchema|createTable|addForeignKey)|(t\.enum))\((.*?)(?:\);?)?$/s;
const DUMP_ENUM_NOTE = "// Note that some types may not work with other database engines.";

function foldDumpStatementToken(token: string): string {
  if (token.startsWith(`s:${DUMP_ENUM_NOTE}`)) return `s:# ${token.slice(5)}`;
  const match = DUMP_STATEMENT_RE.exec(token);
  if (!match) return token;
  const args = match[3].replace(/, \{ (.*) \}$/s, ", $1").replace(/",(?=")/g, '", ');
  return `s:${match[1] ?? match[2]} ${args}`;
}

/**
 * Fold an identifier-shaped string token's snake_case spelling onto its
 * camelCase one. trails camelCases every attribute/method name (the repo rename
 * rule, docs/ruby-ts-conventions.md) while Rails does not, so a ported
 * assertion whose expected literal IS a name — `assert_equal :author_name,
 * t.errors.attribute_names[1]` vs `expect(...).toEqual("authorName")` — is a
 * spelling-convention difference, not a fidelity divergence. Applied to BOTH
 * sides, like foldSymbolToken, so every spelling folds onto one token.
 *
 * Every lower-snake identifier RUN inside the token is folded, not just a token
 * that is one identifier end to end, because a name also reaches an expected
 * literal embedded in a sentence — `"Processing by
 * Another::LogSubscribersController#with_fragment_cache as HTML"`
 * (actionpack/test/controller/log_subscriber_test.rb:369) is the controller's
 * `action_name` inside prose. A CONSTANT_NAME is uppercase and a
 * whitespace-separated word carries no underscore, so neither folds. The fold
 * runs on BOTH sides before the multiset diff, so a pair that matched before
 * still matches: it can only merge tokens, never split them.
 */
const SNAKE_IDENTIFIER_RE = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g;

/**
 * A name a user or file sees is kebab-case in trails (CLAUDE.md, "Casing is
 * translated, never mirrored"): Rails' generator namespace `active_record:fixjour`
 * (railties/test/generators_test.rb:114) is `active-record:fixjour`. A kebab run
 * that heads a `:`-separated namespace folds onto
 * the same camelCase spelling as its snake form.
 */
const KEBAB_NAMESPACE_RE = /(?<![\w-])[a-z][a-z0-9]*(?:-[a-z0-9]+)+(?=:[a-z])/g;

/**
 * A Ruby Symbol argument inside a rendered call, `create_table(:users)`
 * (railties/test/application/test_test.rb:146), is a JS string in trails
 * (CLAUDE.md, "A Ruby Symbol is a JS string"): the migration log line is
 * `createTable("users")`. Folds the Symbol onto that spelling on both sides.
 */
const SYMBOL_ARGUMENT_RE = /(?<=[(,]\s*):([a-z_][a-zA-Z0-9_]*)/g;

function foldNameToken(token: string): string {
  if (!token.startsWith("s:")) return token;
  const text = token.slice(2);
  return `s:${text
    .replace(KEBAB_NAMESPACE_RE, (name) =>
      name.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase()),
    )
    .replace(SNAKE_IDENTIFIER_RE, (name) =>
      name.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase()),
    )
    .replace(SYMBOL_ARGUMENT_RE, '"$1"')}`;
}

/**
 * `TOKEN_RENAMES.rb` renames a Ruby source file to a JS one, and a trails
 * source file is as often TypeScript: Rails' default `schema.rb`
 * (`activerecord/test/cases/database_configurations/hash_config_test.rb:217`)
 * is trails' `schema.ts`. So `.ts` folds onto the same spelling.
 */
const TS_SOURCE_EXTENSION_RE = /\.ts\b/g;

const RENAMED_EXTENSION_RE = new RegExp(
  `\\.(${Object.keys(TOKEN_RENAMES)
    .sort((a, b) => b.length - a.length)
    .join("|")})\\b`,
  "g",
);

/**
 * Fold a file extension `TOKEN_RENAMES` renames onto its trails spelling:
 * `/path/to/template.html.erb` is `/path/to/template.html.tse` in trails
 * (CLAUDE.md: trails spells `tse`, never `erb`), as
 * `activesupport/test/deprecation_test.rb:794`'s expected message is in
 * `deprecation.test.ts`. That is the repo's token rename, not a fidelity
 * divergence. Applied to BOTH sides, like foldNameToken, so it can only merge
 * tokens, never split them. Multi-line text is re-padded as a table only when
 * some line is padded (a leading blank or a run of two), so prose is renamed in
 * place; an unpadded single-space table is left unpadded and still reported.
 */
function foldRenamedExtensionToken(token: string): string {
  if (!token.startsWith("s:")) return token;
  const text = token.slice(2);
  const folded = foldCell(text);
  if (folded === text || !text.includes("\n")) return `s:${folded}`;
  const lines = text.split("\n");
  if (!lines.some((line) => /^ | {2}/.test(line))) return `s:${folded}`;
  if (repadTable(lines, (cell) => cell) !== text) return `s:${folded}`;
  return `s:${repadTable(
    lines.filter((line) => !PROPSHAFT_ROUTE_RE.test(line)),
    foldCell,
  )}`;
}

function foldCell(text: string): string {
  return foldNameToken(`s:${renameTokens(text)}`).slice(2);
}

/**
 * Propshaft's `/assets` row in a Rails routes table
 * (railties/test/commands/routes_test.rb:206). trails serves assets through
 * Vite and never mounts `Propshaft::Server` (docs/porting/out-of-scope.md, "importmap-rails and
 * propshaft are out of scope"), so the row is dropped before the table is
 * re-padded.
 */
const PROPSHAFT_ROUTE_RE = /^\s*\/assets\s+Propshaft::Server\s*$/;

function renameTokens(text: string): string {
  return text
    .replace(RENAMED_EXTENSION_RE, (_m, tok: string) => `.${TOKEN_RENAMES[tok]}`)
    .replace(TS_SOURCE_EXTENSION_RE, `.${TOKEN_RENAMES.rb}`)
    .replace(/(?<![A-Za-z])(?:rails|Rails|RAILS)(?![a-z])/g, (tok) => TOKEN_RENAMES[tok])
    .replace(/(?<![A-Za-z])(?:irb|IRB)(?![A-Za-z])/g, (tok) => TOKEN_RENAMES[tok]);
}

/**
 * Re-pad a column-aligned table after renaming each cell. A renamed cell
 * widens its column (`rails_service_blob` is `trails_service_blob` in a
 * `bin/trails routes` table, railties/test/commands/routes_test.rb:42-85), so
 * every row of that column is re-padded, as the formatter that printed it
 * would have. A column is a run of character positions that is not blank in
 * every line; one whose cells carry leading blanks is right-aligned. A side is
 * re-padded only when it is already padded exactly as this function would pad
 * it, so a mis-padded cell on either side is still reported.
 */
function repadTable(lines: string[], rename: (cell: string) => string): string {
  const rows = lines.filter((line) => line.trim() !== "");
  const width = Math.max(...rows.map((line) => line.length));
  const spans: [number, number][] = [];
  for (let c = 0; c < width; c++) {
    const blank = rows.every((line) => c >= line.length || line[c] === " ");
    if (blank) continue;
    const last = spans.at(-1);
    if (last && last[1] === c) last[1] = c + 1;
    else spans.push([c, c + 1]);
  }
  if (spans.length < 2) return lines.map(rename).join("\n");
  const cells = rows.map((line) => spans.map(([s, e]) => line.slice(s, e).padEnd(e - s)));
  const right = spans.map((_span, i) =>
    cells.some((row) => row[i].trim() !== "" && row[i].startsWith(" ")),
  );
  const renamed = cells.map((row) => row.map((cell) => rename(cell.trim())));
  const widths = spans.map((_span, i) => Math.max(...renamed.map((row) => row[i].length)));
  const out = renamed.map((row) => {
    let line = " ".repeat(spans[0]?.[0] ?? 0);
    row.forEach((cell, i) => {
      if (i > 0) line += " ".repeat(spans[i][0] - spans[i - 1][1]);
      line += right[i] ? cell.padStart(widths[i]) : cell.padEnd(widths[i]);
    });
    return line.trimEnd();
  });
  let next = 0;
  return lines.map((line) => (line.trim() === "" ? line : out[next++])).join("\n");
}

/**
 * Rails-side assertion helpers that compare their operands with runs of
 * whitespace collapsed, so their captured value token must be compared the same
 * way. Keyed on the RAW kind token, which is what makes the fold per-assertion:
 * only the operand of this helper call is squeezed, never a sibling
 * `must_equal` in the same test.
 */
const LOOSE_RAILS_KINDS: ReadonlySet<string> = new Set(["must_be_like"]);

/**
 * Arel's `must_be_like` (vendor/rails/v8.1.4.1/activerecord/test/cases/arel/helper.rb:10-13)
 * squeezes runs of whitespace and strips both operands before delegating to
 * `must_equal`, so `%{\n  SELECT id FROM "users"\n}` and `SELECT id FROM
 * "users"` are the SAME assertion. Its value token must be compared the same
 * way, on both sides — the Ruby heredoc keeps its indentation and the ported
 * string literal does not, and that is formatting, not a fidelity divergence.
 */
function squeezeToken(token: string): string {
  return token.startsWith("s:") ? `s:${token.slice(2).replace(/\s+/g, " ").trim()}` : token;
}

/**
 * Report-only decision: do a matched pair's literal expected VALUES diverge?
 * Returns the per-kind value deltas, or `null` when they line up (or the pair is
 * a pending stub / lacks kind data). Never gates CI. Additive to the count and
 * kind comparisons — it does not touch either.
 *
 * Skip rule (documented): a kind is value-compared only when BOTH sides use it
 * the same number of times AND every occurrence on both sides captured a literal
 * (`captured.length === total`). If either side has a differing count (the kind
 * histogram already reports that) or any non-literal expected argument (a
 * variable/expression we can't statically compare), the kind is skipped — we
 * only ever flag a divergence between two fully-literal, equal-count sides.
 */
export function assertionValueMismatch(
  railsKinds: string[] | undefined,
  railsValues: (string | null)[] | undefined,
  trailsKinds: string[] | undefined,
  trailsValues: (string | null)[] | undefined,
  pending: boolean,
): ValueDelta[] | null {
  if (pending) return null;
  if (!railsKinds || !trailsKinds) return null;
  const rails = collectSide(railsKinds, railsValues, "rails");
  const trails = collectSide(trailsKinds, trailsValues, "trails");
  const deltas: ValueDelta[] = [];
  for (const kind of [...new Set([...rails.keys(), ...trails.keys()])].sort()) {
    const r = rails.get(kind);
    const t = trails.get(kind);
    // Kind present on only one side, or unequal counts: the kind histogram owns
    // that signal — don't double-report it here.
    if (!r || !t || r.total !== t.total) continue;
    // Some expected argument was a non-literal on either side — can't compare.
    if (r.captured.length < r.total || t.captured.length < t.total) continue;
    const tCaptured = markUnpairedSymbols(r, t, foldPredicateValues(r, foldKebabValues(r, t)));
    const mismatch =
      r.loose.size > 0 ? looseMismatch(r, tCaptured) : exactMismatch(r.captured, tCaptured);
    if (mismatch) deltas.push({ kind, ...mismatch });
  }
  return deltas.length > 0 ? deltas : null;
}

/** A `Symbol.for("name")` is Ruby's `:name` and never its String `"name"` (RFC 0466). */
function markUnpairedSymbols(r: SideKind, t: SideKind, tokens: string[]): string[] {
  return tokens.map((token, i) =>
    !t.symbols.has(i) || r.captured.some((rails, j) => rails === token && r.symbols.has(j))
      ? token
      : token.replace(/^s:/, "y:"),
  );
}

const PREDICATE_NAME_RE = /\bis([A-Z])(\w*)/g;

/**
 * Folds a trails token onto the Rails one it translates when they differ only by a
 * predicate's name: `s:chant (if isRitual)` against `s:chant (if ritual?)`.
 */
function foldPredicateValues(r: SideKind, tokens: string[]): string[] {
  return tokens.map((token) => {
    if (!token.startsWith("s:") || r.captured.includes(token)) return token;
    const folded = token.replace(
      PREDICATE_NAME_RE,
      (_m, first: string, rest: string) => `${first.toLowerCase()}${rest}?`,
    );
    return r.captured.includes(folded) ? folded : token;
  });
}

const KEBAB_VALUE_RE = /^s:.*[a-z0-9]-[a-z0-9]/;

/**
 * A value Rails spells snake_case is kebab-case in trails (CLAUDE.md, "Casing
 * is translated, never mirrored"): `assert_equal :my_template`
 * (railties/test/application/generators_test.rb:154) is `"my-template"`. The
 * Ruby extractor emits the raw `s:my_template`, and a URL's path segment
 * (`/users/sign_in`, vendor/devise/v5.0.4/test/failure_app_test.rb:101) is
 * `/users/sign-in`. Only that pair folds: a trails value holding a kebab
 * segment takes the Rails token's folded spelling when
 * the Rails side holds its exact snake_case form, so a Rails literal that is
 * already hyphenated (`utf-8`, `content-type`) is still compared verbatim.
 */
function foldKebabValues(r: SideKind, t: SideKind): string[] {
  return t.captured.map((token, i) => {
    const raw = t.raw[i];
    if (!KEBAB_VALUE_RE.test(raw)) return token;
    const j = r.raw.indexOf(raw.replaceAll("-", "_"));
    return j === -1 ? token : r.captured[j];
  });
}

/**
 * Multiset equality over two fully-literal, equal-length token lists. Both are
 * equal-count by the caller's guard, so an element-wise compare of the sorted
 * lists is exact multiset equality — not a joined string, since a token can
 * itself contain spaces.
 */
function exactMismatch(rails: string[], trails: string[]): Omit<ValueDelta, "kind"> | null {
  const rs = [...rails].sort();
  const ts = [...trails].sort();
  return rs.some((tok, i) => tok !== ts[i]) ? { rails: rs, trails: ts } : null;
}

/**
 * Multiset equality where SOME of the Rails tokens compare whitespace-insensitively
 * (their assertion was a LOOSE_RAILS_KINDS helper) and the rest compare verbatim.
 * The strict tokens are matched first and must find an exact partner, so a plain
 * `must_equal` sitting beside a `must_be_like` still catches a whitespace-only
 * divergence. Whatever the strict pass leaves over is then squeezed and compared
 * against the squeezed loose tokens.
 *
 * The trails side carries no such attribution — vitest spells both as `toEqual` —
 * so a strict token that could equally have partnered a loose one is consumed by
 * the strict pass. Where that guesses wrong it yields a false MISMATCH, never a
 * false match, which is the safe direction (the same rule TRAILS_MAP applies to
 * `toBe`).
 */
function looseMismatch(rails: SideKind, trails: string[]): Omit<ValueDelta, "kind"> | null {
  const strict = rails.captured.filter((_tok, i) => !rails.loose.has(i));
  const loose = rails.captured.filter((_tok, i) => rails.loose.has(i)).map(squeezeToken);
  const remaining = [...trails];
  const matched: string[] = [];
  let unmatched = 0;
  for (const tok of strict) {
    const at = remaining.indexOf(tok);
    if (at < 0) unmatched++;
    else matched.push(...remaining.splice(at, 1));
  }
  const squeezed = remaining.map(squeezeToken);
  if (unmatched === 0 && exactMismatch(loose, squeezed) === null) return null;
  return { rails: [...strict, ...loose].sort(), trails: [...matched, ...squeezed].sort() };
}
