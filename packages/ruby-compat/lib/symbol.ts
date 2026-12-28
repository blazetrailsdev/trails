/**
 * Ruby's `Symbol` (`vendor/ruby/v3.3.11/symbol.c`) in a code-only position: a JS
 * string that KEEPS its leading colon (`":short"`). Ruby tells the Symbol from
 * a String there, and a developer writes the value, so the colon carries the
 * discriminator Ruby gets from the type. It is also how the value renders
 * through `Symbol#inspect` (`vendor/ruby/v3.3.11/string.c:11692` `sym_inspect`,
 * which writes the colon back in front of the name).
 *
 * In a data position, where the value can come from a user, a file, a queue or
 * a database, a Ruby Symbol is `Symbol.for("short")` and every string is a
 * String, `":)"` included. The test there is `typeof x === "symbol"` and the
 * name is `x.description`; the helpers below are not for it. A name, an option
 * key or a closed option value is a bare string. The root CLAUDE.md, "A Ruby
 * Symbol is a JS string, never a JS `Symbol`", has the table of positions
 * (RFC 0466).
 *
 * Three questions are asked of the colon form across the tree: is this value a
 * Symbol, what is its name, and which Ruby method name a trails member name
 * spells.
 */

/**
 * Ruby `Symbol === x` — the type test a `case`/`when Symbol` makes
 * (`vendor/ruby/v3.3.11/symbol.c:954` `rb_sym2str` is what answers for one),
 * spelled against the colon form above, so for a code-only position. A lone
 * `":"` is the String: the empty Symbol (`:""`) has no colon form.
 *
 * Call sites: `i18n/lib/backend/base.ts` (`localize`'s `format`),
 * `backend/fallbacks.ts` (`default:`),
 * `activemodel/lib/validations/numericality.ts`. The tests of a stored
 * translation in `backend/{base,fallbacks,flatten,key-value,simple}.ts` read
 * data, and stay only until story
 * `i18n-translation-values-tell-a-link-from-text`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Symbol`, which Rails inherits
 * rather than defines.
 */
export function isSymbol(value: unknown): value is string {
  return typeof value === "string" && value.length > 1 && value.startsWith(":");
}

/**
 * Ruby `Symbol#to_s` / `Symbol#name` — `vendor/ruby/v3.3.11/symbol.c:954` `rb_sym2str`,
 * the frozen string representation NOT including the leading colon.
 *
 * Call sites: `i18n/lib/backend/base.ts`'s `toS` and its `t()` key
 * interpolation.
 *
 * @nativeForm `sym` member=toS kinds=string
 * @noRailsEquivalent PERMANENT — Ruby core `Symbol#to_s`, which Rails inherits
 * rather than defines.
 */
export function symbolToS(sym: string): string {
  return sym.slice(1);
}

/**
 * `String#to_sym` (`vendor/ruby/v3.3.11/symbol.c:862` `rb_str_intern`): the
 * Symbol is the string with its leading colon.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function stringToSym(value: string): string {
  return value.startsWith(":") ? value : `:${value}`;
}

/** @noRailsEquivalent PERMANENT */
export const PLURAL_PREDICATE_ALIAS_ROWS: ReadonlyArray<readonly [string, string]> = [
  ["active_connections?", "hasActiveConnections"],
  ["active_workers?", "hasActiveWorkers"],
  ["any_changes?", "hasAnyChanges"],
  ["attachments?", "hasAttachments"],
  ["database_tasks?", "hasDatabaseTasks"],
  ["default_scopes?", "hasDefaultScopes"],
  ["duplicates?", "hasDuplicates"],
  ["eligible_waiters?", "hasEligibleWaiters"],
  ["grouped_choices?", "hasGroupedChoices"],
  ["many_workers?", "hasManyWorkers"],
  ["nested_attributes?", "hasNestedAttributes"],
  ["prepared_statements?", "hasPreparedStatements"],
  ["record_timestamps?", "hasRecordTimestamps"],
  ["resources?", "hasResources"],
  ["routes?", "hasRoutes"],
  ["saved_changes?", "hasSavedChanges"],
  ["scope_attributes?", "hasScopeAttributes"],
  ["seeds?", "hasSeeds"],
];

const PLURAL_PREDICATE_RUBY_NAMES = new Map(
  PLURAL_PREDICATE_ALIAS_ROWS.map(([ruby, ts]) => [ts, ruby] as const),
);

const OPERATOR_METHOD_NAMES: Record<string, string> = {
  compareTo: "<=>",
  equals: "==",
  caseEquals: "===",
  plus: "+",
  minus: "-",
  multiply: "*",
  divide: "/",
  matchOperator: "=~",
  notMatchOperator: "!~",
  append: "<<",
  uplus: "+@",
  uminus: "-@",
  negate: "-@",
  toString: "to_s",
  toJSON: "to_json",
};

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbMethodName(name: string): string {
  const operator = OPERATOR_METHOD_NAMES[name];
  if (operator !== undefined) return operator;
  const plural = PLURAL_PREDICATE_RUBY_NAMES.get(name);
  if (plural !== undefined) return plural;
  const snake = (camel: string): string =>
    camel.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`).replace(/^_/, "");
  if (/^is[A-Z]/.test(name)) return `${snake(name.slice(2))}?`;
  if (/^(has|supports|can|should|needs|includes|responds|allows|uses)[A-Z]/.test(name)) {
    return `${snake(name)}?`;
  }
  if (/[a-z]Bang$/.test(name)) return `${snake(name.slice(0, -4))}!`;
  return snake(name);
}
