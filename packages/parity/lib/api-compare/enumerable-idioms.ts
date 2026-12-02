import { rubyCompatAliases } from "../ruby-compat.js";

/** `File.open`'s async port: ruby-compat's `File.openAsync`. No other `openAsync` exists. */
const ASYNC_FILE_OPEN: [string, string[]] = ["open", ["openAsync"]];

/**
 * Single source of truth for Ruby Enumerable/Comparable idioms whose faithful
 * port is a native JS method spelled DIFFERENTLY. Two api-compare tools consume
 * it (RFC 0025), so it lives here rather than in a copy each keeps in sync:
 *   - compare.ts's call ratchet counts the analogue (`some` for `any?`) as
 *     making the Ruby call, so a faithful port isn't flagged as an omission;
 *   - lint-calls.ts's call-graph lint treats the KEYS as noise — Ruby records
 *     them as calls but the port is a native JS method, not a ported internal.
 *
 * A value lists ONLY the differently-named spelling: the naming-convention name
 * (`rubyMethodToTs`) is already a candidate, so `select` needs just ["filter"].
 * Each alias must be the WHOLE call's analogue, never a building block —
 * `min_by → reduce` would let any reduce silence a dropped min_by, so such loose
 * pairs are deliberately absent. Aliases are consulted only to decide whether a
 * TS body already makes a call; they never widen which Ruby calls count as
 * ported, so adding one can never introduce a new mismatch.
 *
 * NO POSITIONAL/PROPERTY ANALOGUES HERE, and that is a measured decision, not
 * an oversight (RFC 0092 `positional-idiom-analogues`, 2026-08-08). `first` →
 * `[0]`, `last` → `.at(-1)`, `size` → `.length`, `any?` → `.length > 0` are
 * property or index forms, not call names, so they could only be credited
 * through `NO_JS_CALL_FORM` (compare.ts) — which suppresses the Ruby call for
 * EVERY receiver. The evidence against doing that is recorded at that table's
 * "DELIBERATELY NOT suppressed" comment: the one receiver distinction the
 * comparator has (the RFC 0083 inert-receiver filter) is already applied, and
 * zero of the 106 surviving activerecord rows for these names are inert, while
 * several are genuine Relation receivers whose `.first`/`.any?` runs a query.
 * Those rows are handed to the reason-text route instead.
 *
 * RE-CHECKED 2026-09-18 (`receiver-typing-for-positional-array-idioms`): still
 * no entry HERE — the table this comment guards stays call-name-only. What
 * changed is a SEPARATE, row-scoped mechanism next to `NO_JS_CALL_FORM` in
 * compare.ts (`significantCallsForReceivers`), which can drop one of these
 * five names from significance for ONE Ruby body when RFC 0129's receiver-kind
 * proof shows every site of it, in that body alone, provably Array — never a
 * blanket suppression, so a real Relation/association receiver still flags.
 * See the full finding at `NO_JS_CALL_FORM`'s comment in compare.ts.
 */
export const JS_ENUMERABLE_ALIASES = new Map<string, string[]>([
  ASYNC_FILE_OPEN,
  ["any?", ["some"]],
  ["all?", ["every"]],
  // `none?` is `!any?`: the `some` analogue must be NEGATED, and so must the
  // de-Morgan `every` — `!xs.every(p)` or `xs.every((x) => !p(x))`, both of
  // which the extractor marks (see NEGATED_ALIASES).
  ["none?", ["some", "every"]],
  ["one?", ["filter"]],
  // `includes` is omitted here on purpose: it is now a naming-convention
  // candidate for these two (CONTAINMENT_PREDICATE_ALIASES in conventions.ts),
  // and conventions.test.ts fails on an alias the conventions already produce.
  ["include?", ["has"]],
  ["member?", ["has"]],
  // ActiveSupport's `exclude?` is `!include?`, so the containment call is the
  // whole call — ports spell it `!xs.includes(y)` / `!set.has(y)`, and the
  // leading `!` IS required (see NEGATED_ALIASES). (The convention
  // candidate for a method NAMED `exclude?` is `excludes`, so no overlap.)
  ["exclude?", ["includes", "has"]],
  ["key?", ["has"]],
  ["has_key?", ["has"]],
  ["select", ["filter"]],
  ["find_all", ["filter"]],
  ["reject", ["filter"]],
  ["detect", ["find"]],
  ["collect", ["map"]],
  ["collect_concat", ["flatMap"]],
  ["flatten", ["flat"]],
  ["each", ["forEach"]],
  ["inject", ["reduce"]],
  ["index", ["indexOf", "findIndex"]],
  ["find_index", ["indexOf"]],
  ["sort_by", ["sort"]],
  // Ruby Array#concat mutates the receiver → JS `push(...xs)`; Array#concat's
  // new-array return is NOT the analogue.
  ["concat", ["push"]],
  // `Regexp#match?` is exactly and only "does this pattern match?", which JS
  // spells `RegExp#test` — the WHOLE call's analogue, not a building block, so
  // it cannot silence a dropped call the way a loose pair would.
  ["match?", ["test"]],
  ["match", ["exec"]],
  // `String#scan(re)` is every match of the pattern, which JS spells
  // `String#matchAll` with a global regex: the whole call's analogue.
  ["scan", ["matchAll"]],
]);

/**
 * Ruby `File` class methods whose faithful port goes through trails' fs adapter
 * (`ruby-compat/lib/fs-adapter.ts`), whose members carry NODE's spellings —
 * `File.exist?` is `getFs().existsSync`, `File.stat` is `statSync`, and so on.
 * Ruby's name is not available: the adapter is the Node `fs` surface, so the
 * port cannot spell the call `exist` without inventing a wrapper Rails does not
 * have. Same silence-only contract as {@link JS_ENUMERABLE_ALIASES} — an alias
 * only decides whether a TS body already makes a call and can never manufacture
 * a mismatch — and kept a separate table for the same reason
 * `RUBY_COMPAT_EXPORTS` (packages/parity/lib/ruby-compat.ts) is: these KEYS are not
 * lint-calls.ts noise.
 *
 * Both spellings are listed per name because the adapter exposes the sync
 * member (`existsSync`) while a promise-shaped seam spells it bare (`exists`).
 * Each is the WHOLE call's analogue, never a building block.
 *
 * `mkdir_p` and `rm_rf` are `FileUtils` statics rather than adapter members:
 * the fs is async, so each one's port is ruby-compat's async spelling
 * (`vendor/ruby/v3.3.11/lib/fileutils.rb:365,1328`).
 *
 * The `File` predicates' rows name ruby-compat's async statics
 * (`packages/ruby-compat/lib/file.ts`), for the bodies that use async fs only:
 * `File.directory?` in `Thor::Actions::Directory#execute!`
 * (`vendor/thor/v1.4.0/lib/thor/actions/directory.rb:82`) is
 * `File.isDirectoryAsync`.
 */
export const FS_ADAPTER_ALIASES = new Map<string, string[]>([
  ["exist?", ["existsSync", "exists", "isExistAsync"]],
  ["directory?", ["isDirectoryAsync"]],
  ["file?", ["isFileAsync"]],
  ["identical?", ["isIdenticalAsync"]],
  ["symlink?", ["isSymlinkAsync"]],
  ["stat", ["statSync"]],
  ["rename", ["renameSync"]],
  ["unlink", ["unlinkSync"]],
  ["realpath", ["realpathSync", "realpathAsync"]],
  ["mkdir_p", ["mkdirPAsync"]],
  ["rm_rf", ["rmRfAsync"]],
  ["rm_r", ["rmRAsync"]],
  ["children", ["childrenAsync"]],
  ["delete", ["deleteAsync"]],
  ["binread", ["binreadAsync"]],
  ["makedirs", ["makedirsAsync"]],
]);

/** JS call names that count as making Ruby call `rubyCall`. The Ruby-core tail
 *  is `rubyCompatAliases` (packages/parity/lib/ruby-compat.ts), the FORWARD half of
 *  the RFC 0129 table that absorbed this file's `CORE_LIBRARY_ALIASES`; same
 *  silence-only contract as the two tables above it.
 *
 *  The two halves are UNIONED, not short-circuited: a name can be claimed by
 *  both — `key?` is `Map#has` on a Map receiver AND ruby-compat's `hasKey` on
 *  an object one — and either spelling is the whole call.
 *
 *  `receiverKinds` is the Ruby body's `callReceivers` entry for the name
 *  (extract-ruby-api.rb#receiver_kind), which the ruby-compat half needs to
 *  admit a row whose bare name is ambiguous across receivers — `Hash#merge` vs
 *  `Relation#merge`. Absent, only the rows that resolve from the name alone
 *  are consulted; the two tables above never look at a receiver. */
export function jsEnumerableAliases(rubyCall: string, receiverKinds?: readonly string[]): string[] {
  const aliases = JS_ENUMERABLE_ALIASES.get(rubyCall) ?? FS_ADAPTER_ALIASES.get(rubyCall);
  return [...new Set([...(aliases ?? []), ...rubyCompatAliases(rubyCall, receiverKinds)])];
}

/**
 * Aliases whose faithful port carries a `!` — the Ruby call is the NEGATION of
 * that JS analogue, so only a NEGATED TS call counts: `none?` → `!xs.some(p)`,
 * `exclude?` → `!xs.includes(y)` / `!set.has(y)`. Without this, a port that
 * INVERTED the condition (a bare `xs.includes(y)` where Rails wrote
 * `exclude?`) silenced the ratchet just as well as the faithful one.
 *
 * Keyed per-ALIAS, not per Ruby call, because the marker is only meaningful
 * where the alias is the negation: `all? → every` is faithful unnegated.
 *
 * `none? → every` is the de-Morgan analogue, whose `!` may sit on the call
 * (`!xs.every(p)`) or INSIDE the predicate callback (`xs.every((t) =>
 * !t.isDirty())`, transaction.ts `isRestorable`, porting
 * `@stack.none?(&:dirty?)` at abstract/transaction.rb:573). The extractor marks
 * both shapes (see NEGATED_CALL_PREFIX), so requiring the marker here rejects
 * only the de-Morgan OPPOSITE — a bare `xs.every(p)` where Rails wrote
 * `none?`.
 */
export const NEGATED_ALIASES = new Map<string, Set<string>>([
  ["none?", new Set(["some", "every"])],
  ["exclude?", new Set(["includes", "has"])],
]);

/**
 * Prefix the TS extractor uses to mark a call it saw in a NEGATED position —
 * either the call itself (`!xs.includes(y)` → `!includes`) or its predicate
 * callback (`xs.every((t) => !t.isDirty())` → `!every`), which is where a
 * de-Morgan port puts the negation. Marked names are recorded IN ADDITION to
 * the plain name, so every consumer that tests membership by plain name is
 * unaffected; only the {@link NEGATED_ALIASES} check reads the marked form.
 * Lives here, not in extract-ts-api.ts, so compare.ts can read it without
 * importing the extractor (and its TypeScript-compiler dependency).
 */
export const NEGATED_CALL_PREFIX = "!";

/**
 * Prefix the TS extractor uses to mark a name it only ever saw as a member of a
 * receiver that is not `this`/`super` — a property READ (`details.locale` →
 * `.locale`) or an INVOCATION (`details.digest(x)` → `.digest`).
 * Ruby has no field access, so such a read still counts as a call — the plain
 * name is recorded exactly as before — but it names a member of ANOTHER object,
 * so the same-file closure must not resolve it against a same-file method that
 * happens to carry the name (RFC 0108; see reachedSameFileMethods).
 *
 * Marked IN ADDITION to the plain name, and only when EVERY occurrence in the
 * body was off such a receiver: one `this.locale()` in the same body makes the
 * name the body's own again.
 */
export const FOREIGN_READ_PREFIX = ".";

/**
 * Prefix the TS extractor uses to mark a callee-less NATIVE FORM it saw in the
 * body — a JS construct that is the whole port of a Ruby call but records no
 * call name of its own. Marked IN ADDITION to whatever plain names the
 * construct records, and in the call SET only, never the ORDER stream.
 *
 * The forms marked are the ones {@link NATIVE_FORM_ANALOGUES} names.
 */
export const NATIVE_FORM_PREFIX = "@";

/**
 * The native forms the extractor marks a second time when the TS checker
 * proves the receiver (`checkerProvenKind`, extract-ts-api.ts): a `.length`
 * read of a string, array or tuple, and a literal-key rest-destructure of a
 * plain object; an `xs[0]`, `xs.at(-1)`, `xs.slice(…)` or `[xs.at(i), xs.at(j)]`
 * on an array or tuple; an `Object.fromEntries` over a plain object's mapped
 * `Object.entries`. `significantCallsForReceivers` (compare.ts) credits `empty?` /
 * `size` / `length`, `except`, `first` / `last` / `take` / `drop`,
 * `values_at` and `transform_values` from these even where Ripper left the Ruby
 * receiver unproven (an ivar, a method call), since the TS type already rules
 * out the Relation homonym.
 */
export const TYPED_NATIVE_FORM = {
  length: "length@typed",
  except: "except@typed",
  first: "first@typed",
  last: "last@typed",
  take: "take@typed",
  drop: "drop@typed",
  valuesAt: "values_at@typed",
  transformValues: "transform_values@typed",
  count: "count@typed",
  compact: "compact@typed",
  merge: "merge@typed",
  mergeBang: "merge!@typed",
  update: "update@typed",
  fetch: "fetch@typed",
} as const;

/**
 * The native String forms the extractor marks a second time when the TS
 * checker proves the receiver a JS string, keyed by the JS method. A JS string
 * is never a package class, so `significantCallsForReceivers` (compare.ts)
 * credits the Ruby call from these even where Ripper left the Ruby receiver
 * unproven and a package class (`SafeBuffer`) declares a member of that name.
 */
export const TYPED_STRING_FORM = {
  trim: "strip@typed",
  trimEnd: "rstrip@typed",
  trimStart: "lstrip@typed",
  toUpperCase: "upcase@typed",
  toLowerCase: "downcase@typed",
  normalize: "unicode_normalize@typed",
  chop: "chop@typed",
  replaceAll: "tr@typed",
} as const;

/**
 * Prefix the TS extractor gives, in the ORDER stream only, to a call first made
 * inside a `moduleEval` / `classEval` callback. Its Ruby counterpart is either a
 * block, which Ripper walks in place, or a String (`module_eval <<-RUBY`,
 * `activerecord/lib/active_record/relation/delegation.rb:79-83`), which it never
 * parses; `reorderedCalls` (compare.ts) resolves the prefix against the Ruby
 * body's `stringEvalCalls`.
 */
export const EVAL_CALLBACK_PREFIX = "%";

const NOT_A_HASH: ReadonlySet<string> = new Set([
  "self",
  "const",
  "array",
  "string",
  "symbol",
  "regexp",
  "numeric",
]);

const ARRAY: ReadonlySet<string> = new Set(["array"]);
const HASH: ReadonlySet<string> = new Set(["hash"]);
const NUMERIC: ReadonlySet<string> = new Set(["numeric"]);
const STRING: ReadonlySet<string> = new Set(["string"]);
const STRING_OR_EXPR: ReadonlySet<string> = new Set(["string", "expr", "local"]);

/** How a port writes each native Hash form, for a gate message to name. */
export const NATIVE_HASH_FORM_SPELLINGS: ReadonlyMap<string, string> = new Map([
  ["in", "k in h"],
  ["delete", "delete h[k]"],
  ["assign", "Object.assign(h, other)"],
  ["spread", "{ ...h, ...other }"],
  ["entries", "for (const [k, v] of Object.entries(h))"],
  ["fetch", 'Object.hasOwn(h, "k") ? h.k : d'],
]);

/**
 * Ruby call → the {@link NATIVE_FORM_PREFIX}-marked TS form that is its whole
 * port, and the Ruby receivers it is admitted for. Read by
 * `significantCallsForReceivers` (compare.ts), which drops the Ruby call from
 * significance for ONE body whose paired TS body has the form.
 *
 * - `size` / `length` → `length`: a `.length` property READ, never a
 *   `length()` / `size()` call. `.length` is the only JS spelling of
 *   `Array#size` (`NO_JS_EQUIVALENT`, naming-taxonomy.ts), while a trails
 *   `Relation#size` / `#length` is an awaited method CALL. The read does not
 *   name its Ruby receiver, so it is admitted only where every Ruby site has an
 *   explicit receiver outside {@link LENGTH_READ_UNCREDITED_RECEIVER_KINDS}.
 * - `prepend` → `unshift`: an `.unshift(...)` call. `Array#prepend` is an alias
 *   of `Array#unshift` (`vendor/ruby/v3.3.11/array.c:8640`), and JS has no
 *   `Array#prepend`. `Module#prepend` is a bare `prepend Mod` or a
 *   `Const.prepend(Mod)`, so the same receiver kinds `.length` refuses keep it
 *   flagged, as does any body whose port makes no `.unshift(...)` call.
 * - `insert` → `splice`: a `.splice(i, 0, ...items)` call, which removes
 *   nothing. JS has no `Array#insert`, and `Array#insert`
 *   (`vendor/ruby/v3.3.11/array.c:2454`) is that splice. A splice with a
 *   non-literal or non-zero delete count is not marked.
 * - `load` → `import`: a dynamic `import(x)` whose specifier is computed at run
 *   time, ESM's one way to evaluate a file by path — `Kernel#load`
 *   (`rb_f_load`, `vendor/ruby/v3.3.11/load.c:903`). A string-literal specifier
 *   is a module import (Ruby `require`) and is not marked. Admitted only where
 *   every Ruby site of `load` is an implicit-self call, the only shape
 *   `Kernel#load` takes; a `records.load` site, alone or beside a bare one,
 *   still flags.
 * - `call` → `invoke`: a JS function invoked with `()`. `Proc#call`
 *   (`vendor/ruby/v3.3.11/proc.c:976`) is how Ruby invokes a lambda, and a
 *   lambda-valued member or local ports as a JS function, which has no member
 *   named `call` — `table_name_resolver.call`
 *   (`activerecord/lib/active_record/associations/builder/has_and_belongs_to_many.rb:27`)
 *   is `this.tableNameResolver()`. Admitted only where every Ruby site's
 *   receiver is named and the paired TS body invokes that name (`invokeForms`
 *   over the extractor's `invoked:<name>` marks, compare.ts), so a `call` that is a ported method (`Preloader#call`, a Rack
 *   app's) still flags unless the port spells it `call`. A constant holding a
 *   lambda is named like any other receiver (`DEFAULT_ENV.call`,
 *   `activerecord/lib/active_record/database_configurations.rb:189`, is
 *   `DEFAULT_ENV()`), and a `(callable || block).call`
 *   (`activerecord/lib/active_record/statement_cache.rb:133`) is credited by
 *   an invocation of either operand.
 * - `sleep` → `timer`: the one-shot SUSPENSION
 *   `new Promise((resolve) => setTimeout(resolve, ms))` — `Kernel#sleep`
 *   (`rb_f_sleep`, `vendor/ruby/v3.3.11/process.c:5055`) suspends the thread
 *   and returns the seconds slept, and that awaited promise is its whole port,
 *   recording no callee named `sleep`. `isSuspensionTimer` (extract-ts-api.ts)
 *   is the discriminator: a timer that schedules work rather than settling an
 *   enclosing promise is a deadline or a callback, not a suspension, and
 *   `setInterval` repeats where `sleep` suspends once. Admitted only for an
 *   implicit-self receiver, the one shape `Kernel#sleep` takes
 *   (`rb_define_global_function`, `process.c:9125`), so an `x.sleep` site
 *   still flags.
 * - The Hash rows (RFC 0190). A Rails option hash is a plain JS object, and JS
 *   has a callee-less form for each of these: `k in h` / `Object.hasOwn(h, k)`
 *   for `key?` / `has_key?` / `include?` / `member?` (all four are
 *   `rb_hash_has_key`, `vendor/ruby/v3.3.11/hash.c:7255-7259`), `delete h[k]`
 *   for `delete` (`hash.c:2441`), `Object.assign(h, other)` for `merge!` /
 *   `update` (`hash.c:4028`), `{ ...h, ...other }` for `merge` (`hash.c:4144`)
 *   and `for (const [k, v] of Object.entries(h))` for `each_pair`
 *   (`hash.c:3149`). Every row is `named`: the form credits only when each Ruby
 *   site's receiver is named and the body carries the form on that name, so
 *   `@options.key?(:x)` is `"x" in this.options` and not `"x" in this.other`,
 *   and a feature probe (`"then" in value`) credits nothing. That name match is
 *   also what admits an `ivar` receiver here where `.length` refuses one: no
 *   port spells `relation.merge(other)` as a spread of `relation`. A bare
 *   `merge(other)` is `Relation#merge` and never credits.
 *   `include?` / `member?` are a different method on an Array or a Relation
 *   (`packages/parity/lib/ruby-compat.ts`'s `Array#include?` row), so they credit
 *   only where every site is a proven `hash`. `delete`, `merge!`, `update` and
 *   `merge` credit where no site's kind disproves a Hash, the rule
 *   `rubyCompatAliases` applies to their helpers. That is weaker than a
 *   proven `hash`: a `local`, `ivar` or `expr` receiver is admitted on its
 *   name alone, so an Array local a port wrongly deletes from by index would
 *   credit too. A site of one of those four that passes a block, literal or
 *   `&blk`, never credits: the miss block of `delete` (`hash.c:2441`) and the
 *   conflict block of `merge!` / `merge` (`hash.c:4028`, `:4144`) have no
 *   native form. Nor does a `delete` whose removed value is used, since JS
 *   `delete` answers a boolean. The Ruby extractor leaves each such site's
 *   receiver unnamed. A spread is marked only where it LEADS a literal that
 *   holds something more (`{ ...h, ...other }`, `{ ...h, k: v }`): a lone
 *   `{ ...h }` is a copy, and `{ ...other, ...h }` lets `h` win a conflict
 *   that `merge` gives to its argument. What follows the leading spread is not
 *   paired with the Ruby argument.
 *   `each` on a hash has no row: {@link NO_JS_CALL_FORM} (compare.ts) already
 *   drops it for every receiver. `fetch` (`hash.c:2176`) credits on its
 *   two-argument arm only, as `Object.hasOwn(h, "k") ? h.k : d` with a literal
 *   key read back off the same receiver: a stored `nil` / `false` answers the
 *   stored value and a miss the default. `h.k ?? d` substitutes the default
 *   for a stored `nil` and marks nothing. The one-argument KeyError arm and
 *   the block arm leave the receiver unnamed (extract-ruby-api.rb), so only
 *   the helper satisfies them, and the row takes a proven `hash` receiver
 *   only, since `Cache::Store#fetch` is the same name.
 * - The value rows (RFC 0194). Each credits only where every site of the name
 *   has the one proven kind its form ports, and records no receiver name:
 *   `extract-ts-api.ts#nativeValueForms` marks the form wherever it appears.
 *   On an `array`: `compact` is `.filter((x) => x != null)` (`array.c:6234`
 *   drops `nil` only); `uniq` is `[...new Set(xs)]` / `Array.from(new Set(xs))`
 *   and `union` the same over a literal of spreads; both are `eql?`-keyed
 *   (`ary_make_hash`, `array.c:6097`, `:5669`), which a `Set` matches for
 *   primitive elements only, and the credit cannot see the elements, so
 *   `[[1], [1]].uniq` ported as a `Set` is credited too;
 *   `take` / `drop` are `.slice(0, n)` / `.slice(n)`; `count` is
 *   `.filter(fn).length`; `to_h` is `Object.fromEntries(pairs)`; `zip` is
 *   `.map((x, i) => [x, b[i]])`, `b` the map receiver included, since
 *   `xs.zip(xs)` is a Ruby call `rb_ary_zip` answers like any other. `sort` has no row: a comparator-less JS
 *   sort compares strings, where `rb_ary_sort` compares with `<=>`.
 *   No value form names its receiver, so the credit is body-scoped: one
 *   `.slice(1)` anywhere in the body credits every proven-array `drop` site,
 *   as one `.length` read credits a proven-array `size` under
 *   `POSITIONAL_ARRAY_ANALOGUES` (compare.ts). On a `hash`: `keys`,
 *   `values`, `transform_values` (an `Object.fromEntries` over a mapped
 *   `Object.entries`), `each_value` (`for … of Object.values(h)`), `values_at`
 *   (`keys.map((k) => h[k])`), `dup` (a lone `{ ...h }`) and `except`, a
 *   rest-destructure `const { a, b, ...rest } = h` whose every key is literal.
 *   `slice` has no row: it skips an absent key and an object literal does not.
 *   On a `numeric` / `string`: `to_i` and `to_f` on a `string` only
 *   (`Number.parseInt(s, 10)` / `Number.parseFloat(s)`, the leading-digits
 *   reads of `rb_str_to_inum` / `rb_str_to_dbl`), `nan?` (`Number.isNaN`), `round` only as the
 *   half-away `Math.sign(x) * Math.round(Math.abs(x))` (`Math.round` rounds
 *   -2.5 to -2, `float.c` rounds it to -3), `strip` as `.trim()`, `rstrip` as
 *   `.trimEnd()` and `chomp` as `s.endsWith(t) ? s.slice(0, -n) : s`.
 *   `gsub` is `.replaceAll(p, r)` or `.replace(/re/g, r)`, and `sub` / `sub!`
 *   `.replace(p, r)`; a `.replace` whose pattern is not a literal credits
 *   both, since its flags are not visible.
 *   A site on an arm the form does not port — `uniq` with a block,
 *   `count` without one, `round(digits)`, a `chomp` with no literal argument —
 *   records the kind `formless` (extract-ruby-api.rb#FORM_ARMS) and never
 *   credits.
 *
 * A row drops the Ruby call from significance, so nothing pairs its argument
 * list by name. A row whose form names a KEY declares `key`: the extractor
 * records the form as a call site of its own (`@in`, `@delete`) holding the
 * key, and `parity:api:calls:args` pairs it with the Ruby site on the same
 * receiver name and compares it with the Ruby call's first argument where both
 * are literal, so `options.delete(:public)` ported as `delete options.private`
 * is a `shape` row (call-args.ts#hashFormKeys). A key is literal when Ruby's
 * is a Symbol or String literal and the TS one a string literal or a property
 * name (`delete options.public`); a computed key on either side is not
 * compared. A Symbol key goes through `normalizeRubyKey` on both sides, the
 * translation a kwarg key gets, so `:only_path` is `"onlyPath"`, and is also
 * `":params"`, the spelling a hash holding Symbol and String keys keeps it
 * under. A String key is compared verbatim: `"only_path"` is not `"onlyPath"`.
 * A Ruby
 * site on a local receiver, which the gate otherwise drops as `weak`, is kept
 * where the body has a form site on that receiver. `@assign`, `@spread` and
 * `@entries` name no key and are not recorded.
 * A row whose argument is a QUANTITY declares `argument`: the TS
 * call carrying it, its position on each side, and the unit `factor` the TS
 * value is the Ruby one multiplied by. `Kernel#sleep` takes seconds and
 * `setTimeout` milliseconds, so `sleep 0.1 * counter` is
 * `setTimeout(resolve, 0.1 * counter * 1000)` and nothing shorter
 * (call-args.ts#quantityOf).
 */
export const NATIVE_FORM_ANALOGUES = new Map<
  string,
  {
    form: string;
    receivers: "implicit-self" | "explicit";
    uncreditedKinds?: ReadonlySet<string>;
    creditedKinds?: ReadonlySet<string>;
    named?: true;
    key?: true;
    argument?: { tsCall: string; rubyIndex: number; tsIndex: number; factor: number };
  }
>([
  ["size", { form: "length", receivers: "explicit" }],
  ["length", { form: "length", receivers: "explicit" }],
  ["prepend", { form: "unshift", receivers: "explicit" }],
  ["insert", { form: "splice", receivers: "explicit" }],
  ["load", { form: "import", receivers: "implicit-self" }],
  [
    "call",
    {
      form: "invoke",
      receivers: "explicit",
      uncreditedKinds: new Set(["self", "array"]),
      named: true,
    },
  ],
  [
    "key?",
    {
      form: "in",
      receivers: "explicit",
      uncreditedKinds: new Set(["self"]),
      named: true,
      key: true,
    },
  ],
  [
    "has_key?",
    {
      form: "in",
      receivers: "explicit",
      uncreditedKinds: new Set(["self"]),
      named: true,
      key: true,
    },
  ],
  [
    "include?",
    { form: "in", receivers: "explicit", creditedKinds: new Set(["hash"]), named: true, key: true },
  ],
  [
    "member?",
    { form: "in", receivers: "explicit", creditedKinds: new Set(["hash"]), named: true, key: true },
  ],
  ["fetch", { form: "fetch", receivers: "explicit", creditedKinds: HASH, named: true, key: true }],
  [
    "delete",
    { form: "delete", receivers: "explicit", uncreditedKinds: NOT_A_HASH, named: true, key: true },
  ],
  ["merge!", { form: "assign", receivers: "explicit", uncreditedKinds: NOT_A_HASH, named: true }],
  ["update", { form: "assign", receivers: "explicit", uncreditedKinds: NOT_A_HASH, named: true }],
  ["merge", { form: "spread", receivers: "explicit", uncreditedKinds: NOT_A_HASH, named: true }],
  [
    "each_pair",
    {
      form: "entries",
      receivers: "explicit",
      uncreditedKinds: new Set(["self", "const"]),
      named: true,
    },
  ],
  ["compact", { form: "compact", receivers: "explicit", creditedKinds: ARRAY }],
  ["uniq", { form: "uniq", receivers: "explicit", creditedKinds: ARRAY }],
  ["union", { form: "union", receivers: "explicit", creditedKinds: ARRAY }],
  ["take", { form: "take", receivers: "explicit", creditedKinds: ARRAY }],
  ["drop", { form: "drop", receivers: "explicit", creditedKinds: ARRAY }],
  ["count", { form: "count", receivers: "explicit", creditedKinds: ARRAY }],
  ["to_h", { form: "toH", receivers: "explicit", creditedKinds: ARRAY }],
  [
    "to_a",
    {
      form: "toA",
      receivers: "explicit",
      uncreditedKinds: new Set(["self", "ivar"]),
      creditedKinds: new Set(["array", "hash", "const"]),
    },
  ],
  ["zip", { form: "zip", receivers: "explicit", creditedKinds: ARRAY }],
  ["keys", { form: "keys", receivers: "explicit", creditedKinds: HASH }],
  ["values", { form: "values", receivers: "explicit", creditedKinds: HASH }],
  ["transform_values", { form: "transformValues", receivers: "explicit", creditedKinds: HASH }],
  ["each_value", { form: "eachValue", receivers: "explicit", creditedKinds: HASH }],
  ["values_at", { form: "valuesAt", receivers: "explicit", creditedKinds: HASH }],
  ["dup", { form: "dup", receivers: "explicit", creditedKinds: HASH }],
  ["except", { form: "except", receivers: "explicit", creditedKinds: HASH }],
  ["to_i", { form: "toI", receivers: "explicit", creditedKinds: STRING }],
  ["to_f", { form: "toF", receivers: "explicit", creditedKinds: STRING }],
  ["round", { form: "round", receivers: "explicit", creditedKinds: NUMERIC }],
  ["nan?", { form: "isNaN", receivers: "explicit", creditedKinds: NUMERIC }],
  ["strip", { form: "trim", receivers: "explicit", creditedKinds: STRING }],
  ["rstrip", { form: "trimEnd", receivers: "explicit", creditedKinds: STRING }],
  ["chomp", { form: "chomp", receivers: "explicit", creditedKinds: STRING }],
  ["gsub", { form: "gsub", receivers: "explicit", creditedKinds: STRING_OR_EXPR }],
  ["sub", { form: "sub", receivers: "explicit", creditedKinds: STRING_OR_EXPR }],
  ["sub!", { form: "sub", receivers: "explicit", creditedKinds: STRING_OR_EXPR }],
  [
    "sleep",
    {
      form: "timer",
      receivers: "implicit-self",
      argument: { tsCall: "setTimeout", rubyIndex: 0, tsIndex: 1, factor: 1000 },
    },
  ],
]);

/**
 * Ruby receiver kinds (extract-ruby-api.rb#receiver_kind) a `.length` read
 * never credits `size` / `length` for: an unproven ivar (`@records`, `@target`),
 * implicit self (a bare `size` in `Relation` is `Relation#size`,
 * `relation.rb:353-359`) and a constant. These are where Rails holds a
 * Relation or association across method boundaries.
 */
export const LENGTH_READ_UNCREDITED_RECEIVER_KINDS: ReadonlySet<string> = new Set([
  "ivar",
  "self",
  "const",
]);

/** Whether alias `tsCall` counts for `rubyCall` only when the TS call is negated. */
export function requiresNegatedAlias(rubyCall: string, tsCall: string): boolean {
  return NEGATED_ALIASES.get(rubyCall)?.has(tsCall) ?? false;
}

/**
 * Split a raw TS call-set into the plain call names, the names the extractor
 * saw in a NEGATED position (`!includes` → `includes`) and the ones it only saw
 * as a foreign member — read or call (`.locale` → `locale`), and the native
 * forms it saw (`@length` → `length`). The marked populations are
 * kept OUT of the plain set: they are a second record of a call already in it,
 * so leaving them in would double-count against DELEGATION_MAX_CALLS in
 * `isDelegatingWrapper` (compare.ts) and make wrapper detection body-shape dependent.
 */
export function partitionNegatedCalls(raw: Iterable<string>): {
  calls: Set<string>;
  negated: Set<string>;
  foreignReads: Set<string>;
  nativeForms: Set<string>;
} {
  const calls = new Set<string>();
  const negated = new Set<string>();
  const foreignReads = new Set<string>();
  const nativeForms = new Set<string>();
  for (const c of raw) {
    if (c.startsWith(NEGATED_CALL_PREFIX)) negated.add(c.slice(NEGATED_CALL_PREFIX.length));
    else if (c.startsWith(FOREIGN_READ_PREFIX)) {
      foreignReads.add(c.slice(FOREIGN_READ_PREFIX.length));
    } else if (c.startsWith(NATIVE_FORM_PREFIX)) {
      nativeForms.add(c.slice(NATIVE_FORM_PREFIX.length));
    } else calls.add(c);
  }
  return { calls, negated, foreignReads, nativeForms };
}

/**
 * Ruby stdlib reaches whose faithful port is a CONTROL construct rather than a
 * call — the skeleton twin of {@link JS_ENUMERABLE_ALIASES}, which records the
 * same fact for the call gate (`any?` is `some`). A row states the control
 * tokens the Ruby reach STANDS FOR, so `xs.filter_map { … }` (`ref:filter_map`)
 * and its `for … of` + `if (x != null) out.push(x)` port (`loop if`) read as
 * the same sequence instead of reporting an invented loop and an invented arm
 * (RFC 0113; `compare.ts#foldSkeletonTokens` reads it).
 *
 * A value is a list of ALTERNATIVE token lists, the same alternation
 * {@link JS_ENUMERABLE_ALIASES} expresses with its alias list: where a lowering
 * has two legitimate shapes — `compact` as a `filter` callback or as a loop
 * plus a guard — both are recorded and the fold takes whichever the counterpart
 * stream supports. Every stdlib row carries the EMPTY alternative too, because
 * each of these names also has a token-free JS spelling (`[...new Set(xs)]`,
 * `push(...xs)`, `filter((x) => x != null)` — a callback predicate is an
 * expression, not an arm). That is what keeps the fold one-directional: it
 * credits at most the construct the port is actually showing, so it can never
 * manufacture a missing arm, only cancel an invented one.
 *
 * `keep_if` is `delete_if` with the block's answer inverted
 * (`vendor/ruby/v3.3.11/hash.c:2844`, beside `rb_hash_delete_if` at `:2564`),
 * so it carries `delete_if`'s lowering.
 *
 * A name whose port KEEPS a call is deliberately absent: `map`, `select`,
 * `sum` and friends all have a JS method a faithful port names, so folding them
 * would let a real dropped iteration read as a construct. And the fold is
 * Ruby-side only (`compare.ts`), because several of these names are JS methods
 * too — a TS `xs.concat(ys)` must not read as a loop.
 */
export const SKELETON_IDIOM_LOWERINGS = new Map<string, readonly (readonly string[])[]>([
  // Hash's and Enumerable's `each_*` family plus `reverse_each`, each of which
  // a port spells `for (const … of …)` (reversed, entry-destructured, or
  // index-counted as the name demands) with no callee at all.
  // `each_with_object` is here because JS has no `reduce`-with-seed spelling of
  // it that a Rails-shaped body uses; `inject` is not, because `reduce` is.
  ["each", [["loop"]]],
  ["each_key", [["loop"]]],
  ["each_value", [["loop"]]],
  ["each_pair", [["loop"]]],
  ["each_entry", [["loop"]]],
  ["each_index", [["loop"]]],
  ["each_with_index", [["loop"]]],
  ["each_with_object", [["loop"]]],
  ["reverse_each", [["loop"]]],
  // `Thread.each_caller_location do |location| … end`
  // (activerecord/lib/active_record/query_logs.rb:156-159) — it yields each
  // frame and takes no blockless form, so the port walks `callerLocations()`
  // with `for … of`, the only spelling its block's `return` survives.
  ["each_caller_location", [["loop"]]],
  // `parent_classes.filter_map { |k| … }`
  // (activerecord/lib/active_record/associations/preloader/branch.rb:55) — no
  // JS method both filters and maps, so the port is a loop whose `if` decides
  // whether to push. Clears audit row 58.
  ["filter_map", [[], ["loop", "if"]]],
  // `(… + …).uniq` (preloader/branch.rb:28,33,39,45,47,49) — spelled as a `Set`
  // round-trip, as a `filter` callback whose `if` tests a seen-set, or as a loop
  // around that same test. Clears audit row 36.
  ["uniq", [[], ["if"], ["loop", "if"]]],
  // `parameterized_parts.compact!`
  // (actionpack/lib/action_dispatch/journey/formatter.rb:139) and
  // `values.compact` (activerecord/lib/active_record/relation/query_methods.rb:732) —
  // a `filter` callback carrying the null test, or the same test inside a loop.
  // Part of audit row 35.
  ["compact", [[], ["if"], ["loop", "if"]]],
  ["compact!", [[], ["if"], ["loop", "if"]]],
  // `route.parts.reverse_each.drop_while { |part| … }`
  // (journey/formatter.rb:123) — a loop whose `if` breaks. `take_while` is its
  // complement and lowers identically; Rails' own uses are all `drop_while`.
  // Part of audit row 35.
  ["drop_while", [[], ["loop", "if"]]],
  ["take_while", [[], ["loop", "if"]]],
  // `parameterized_parts.delete_if { |bad_key, _| … }`
  // (journey/formatter.rb:127) and its alias `reject!`
  // (actionpack/lib/action_controller/metal/strong_parameters.rb:966-970) —
  // an in-place removal, so the port loops and splices under a guard.
  // Part of audit row 35.
  ["delete_if", [[], ["loop", "if"]]],
  ["keep_if", [[], ["loop", "if"]]],
  ["reject!", [[], ["loop", "if"]]],
  // `@records.concat @lazy_enrollment_records.values`
  // (activerecord/lib/active_record/connection_adapters/abstract/transaction.rb:221) —
  // Ruby's mutating `concat` is a `push` loop in a port that cannot spread an
  // unbounded array. Part of audit row 31.
  ["concat", [[], ["loop"]]],
  ["scan", [[], ["loop"]]],
  // `@keys_to_load.subtract(already_loaded_records_by_key.keys)`
  // (activerecord/lib/active_record/associations/preloader/association.rb:88) —
  // `Set#subtract` deletes each element in place, and a JS `Set` has no
  // mutating difference, so the port is a `delete` loop.
  ["subtract", [[], ["loop"]]],
  // `ids.each_slice(batch_size) do |ids_batch| … end`
  // (activerecord/lib/active_record/associations/has_many_association.rb:46) —
  // `eachSlice` answers the batches and the port walks them with `for … of`.
  // A blockless `each_slice` chained into `map` is the bare call.
  ["each_slice", [[], ["loop"]]],
  // `value.dig("session_id", "public_id")`
  // (actionpack/lib/action_controller/metal/request_forgery_protection.rb:343) —
  // an optional-chain `a?.b?.c`, which emits nothing, or a spelled-out guard
  // chain.
  ["dig", [[], ["if"]]],
]);

/**
 * The alternative lowering of `rubyName` that `counterpart` — the OTHER side's
 * folded skeleton, less the control tokens the Ruby stream already claims
 * (`compare.ts#idiomSurplus`) — shows, or undefined when the name has no row. An alternative is
 * eligible only when the counterpart carries EVERY one of its tokens, and the
 * longest eligible one wins; with none eligible the shortest alternative does.
 * Partial support is not support: crediting `loop if` against a port that shows
 * only the `if` would turn a spelling difference into a missing `loop`, which is
 * the direction this fold must never move in.
 */
export function skeletonIdiomLowering(
  rubyName: string,
  counterpart: readonly string[] | undefined,
): readonly string[] | undefined {
  const alternatives = SKELETON_IDIOM_LOWERINGS.get(rubyName);
  if (alternatives === undefined) return undefined;
  const shortest = alternatives.reduce((a, b) => (b.length < a.length ? b : a));
  const supported = alternatives.filter((alternative) =>
    alternative.every((token) => counterpart?.includes(token)),
  );
  if (supported.length === 0) return shortest;
  return supported.reduce((a, b) => (b.length > a.length ? b : a));
}
