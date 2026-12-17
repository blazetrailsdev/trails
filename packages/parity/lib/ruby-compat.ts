/**
 * The Ruby-core → `@blazetrails/ruby-compat` call resolution table (RFC 0129),
 * read in both directions: FORWARD, a TS `regexpEscape` counts as making Ruby's
 * `Regexp.escape`, so a faithful port is not flagged — the silence-only contract
 * `jsEnumerableAliases` already has, where a credit can never manufacture a
 * flag; REVERSE, a body that hand-rolls the escape under another name IS
 * flagged, and converges by importing the export, not by baselining. It lives in
 * `packages/parity/lib/` because two tools read it (RFC 0092's shared-home rule).
 *
 * A Hash row is also satisfied by its marked native form (RFC 0190):
 * `"k" in h`, `delete h.k`, `Object.assign(h, other)`, `{ ...h, ...other }` and
 * a `for…of` over `Object.entries(h)` credit `key?`, `delete`, `merge!`,
 * `merge` and `each_pair` through `NATIVE_FORM_ANALOGUES`
 * (`packages/parity/lib/api-compare/enumerable-idioms.ts`), so the reverse reading does not
 * send such a body to the helper. Two-argument `Hash#fetch` on a proven Hash is
 * credited by `Object.hasOwn(h, "k") ? h.k : d`; its other arms have no
 * native form.
 *
 * ── Keyed by the MRI SPELLING, and why that is not enough on its own ────────
 * Rows are keyed `Receiver#method` / `Receiver.method`, because the bare name is
 * ambiguous across receivers: `fetch` is `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`),
 * `Array#fetch` AND `ActiveSupport::Cache::Store#fetch` — the last of which is
 * Rails, must keep flagging, and would be silently credited by a TS `fetch`.
 *
 * The comparator now CAN recover a coarse receiver: `extract-ruby-api.rb`
 * records a `callReceivers` kind per call name beside the inert-receiver
 * `weakCalls` subset (RFC 0083) — `hash` for a hash literal or a local it
 * proved is one, `string` / `symbol` / `array` / `numeric` for the other
 * literals, and the unproven shapes by shape (`local`, `ivar`, `const`,
 * `self`, `expr`). So a row whose bare name is ambiguous ACROSS receivers goes
 * in {@link RECEIVER_KEYED_RUBY_COMPAT_EXPORTS} instead, admitted only where
 * every site's kind is one the row's own receiver can be: `Hash#fetch` credits
 * `options.fetch` and never `cache.fetch`, whose receiver is an unproven
 * `local`. **Where the receiver still cannot be resolved, the row does not go
 * in the table at all** — a row admitted anyway would credit a Rails `fetch`
 * for a Ruby one, worse than flagging both — and {@link AMBIGUOUS_RUBY_CALLS}
 * keeps those exclusions reviewable.
 *
 * Hard rules: no node:* imports, no process.*, async fs only.
 */

/**
 * ruby-compat dispatchers the TS extractor records under the Ruby call they
 * port when the dispatched name is computed: `rbFSend(recv, name)` records as
 * Ruby's own `send`.
 */
export const RUBY_COMPAT_RECORDED_NAMES: Readonly<Record<string, string>> = {
  rbFSend: "send",
};

/**
 * MRI spelling → the `@blazetrails/ruby-compat` export that is its port.
 *
 * `Regexp.escape` (`vendor/ruby/v3.3.11/re.c:4144` `rb_reg_s_quote`) is the entry folded
 * in from `enumerable-idioms.ts`'s former `CORE_LIBRARY_ALIASES`. Its argument
 * for admission is the one every row needs: the TS name must be implausible as
 * the port of a DIFFERENT Ruby method of the same bare name. `regexpEscape`
 * cannot be read as a port of `CGI.escape` or `URI::RFC2396_PARSER.escape`, so
 * crediting it cannot silence a dropped call of one. ONE name per row, never a
 * list of the spellings in the tree: an alias list would ratify the divergence
 * the row exists to make visible.
 *
 * `Kernel#send` has no row: `send` is not a scored call name
 * (`NO_JS_CALL_FORM`'s note, `packages/parity/lib/api-compare/compare.ts`), its faithful
 * port is a direct or computed member access, and the reverse reading would
 * otherwise demand `rbFSend` there. `Kernel#public_send` maps to `rbFSend`, the
 * port of `rb_f_public_send` (`vendor/ruby/v3.3.11/vm_eval.c:1350`) that docs/porting/dispatch.md,
 * "A dispatch by name is spelled directly", names for a surviving `public_send`.
 */
export const RUBY_COMPAT_EXPORTS = new Map<string, string>([
  ["Comparable#<=>", "cmp"],
  ["Comparable#between?", "isBetween"],
  ["Exception#backtrace", "excBacktrace"],
  ["Hash#each_pair", "eachPair"],
  ["Hash#has_key?", "hasKey"],
  ["Hash#key?", "hasKey"],
  ["Kernel#Array", "rbFArray"],
  ["Kernel#Float", "kernelFloat"],
  ["Kernel#Integer", "kernelInteger"],
  ["Kernel#caller", "rbFCaller"],
  ["Kernel#caller_locations", "rbFCallerLocations"],
  ["Kernel#catch", "kernelCatch"],
  ["Kernel#dup", "rbObjDup"],
  ["Kernel#inspect", "rbInspect"],
  ["Kernel#method", "rbObjMethod"],
  ["Kernel#rand", "kernelRand"],
  ["Kernel#object_id", "rbObjId"],
  ["Kernel#public_send", "rbFSend"],
  ["Kernel#throw", "kernelThrow"],
  ["Kernel#Rational", "rational"],
  ["Kernel#binding", "rbFBinding"],
  ["Module#define_method", "rbModDefineMethod"],
  ["Module#name", "rbModName"],
  ["Object#to_yaml", "toYaml"],
  ["Range#cover?", "cover"],
  ["Regexp.escape", "regexpEscape"],
  ["Regexp.quote", "regexpEscape"],
  ["Regexp.union", "rbRegSUnion"],
  ["Regexp#match?", "rbRegMatchP"],
]);

/** The receiver kinds `extract-ruby-api.rb`'s `receiver_kind` records, in the
 *  spelling the artifact carries them. `hash`, `string`, `symbol`, `array` and
 *  `numeric` name the receiver's CLASS, and only where Ripper proved it; the
 *  rest name a shape whose class is unknown, so a receiver-keyed row can never
 *  match one. `class` is an `x.class` chain, whose value is a class. `formless` is a proven site on an arm no native form ports
 *  (extract-ruby-api.rb#FORM_ARMS). */
export type ReceiverKind =
  | "hash"
  | "string"
  | "symbol"
  | "array"
  | "numeric"
  | "regexp"
  | "self"
  | "local"
  | "ivar"
  | "const"
  | "expr"
  | "class"
  | "formless";

/**
 * MRI spelling → its ruby-compat export AND the receiver kinds that prove the
 * receiver is the one the key names. Every row here is a name a Rails method
 * ALSO answers — `Relation#merge`, `Cache::Store#fetch`, `Persistence#update`
 * — so it is admitted at a call site only, and only when every site of that
 * name in the body had a proving kind. A `cache.fetch` records `local`, which
 * proves nothing and so credits nothing.
 *
 * Each row's Ruby receiver is a single class, so each takes a single kind;
 * `RECEIVER_KEYED_RUBY_COMPAT_EXPORTS` is a separate map from
 * {@link RUBY_COMPAT_EXPORTS} rather than an optional field on it because the
 * two are read differently — an unconditional row credits from the name alone.
 */
export const RECEIVER_KEYED_RUBY_COMPAT_EXPORTS = new Map<
  string,
  { tsExport: string; receiver: ReceiverKind }
>([
  ["Array#delete", { tsExport: "aryDelete", receiver: "array" }],
  ["Array#include?", { tsExport: "aryIncludes", receiver: "array" }],
  ["Array#join", { tsExport: "aryJoin", receiver: "array" }],
  ["Array#reduce", { tsExport: "reduce", receiver: "array" }],
  ["Array#delete_if", { tsExport: "aryDeleteIf", receiver: "array" }],
  ["Array#sort", { tsExport: "sort", receiver: "array" }],
  ["Hash#delete", { tsExport: "hashDelete", receiver: "hash" }],
  ["Hash#delete_if", { tsExport: "deleteIf", receiver: "hash" }],
  ["Hash#each_key", { tsExport: "eachKey", receiver: "hash" }],
  ["Hash#except", { tsExport: "except", receiver: "hash" }],
  ["Hash#fetch", { tsExport: "fetch", receiver: "hash" }],
  // MRI defines `include?` onto `rb_hash_has_key` (`vendor/ruby/v3.3.11/hash.c:7255`),
  // the same body `key?` and `has_key?` get, so its port is `hasKey` too.
  ["Hash#include?", { tsExport: "hasKey", receiver: "hash" }],
  ["Hash#merge", { tsExport: "merge", receiver: "hash" }],
  ["Hash#merge!", { tsExport: "mergeBang", receiver: "hash" }],
  ["Hash#reject", { tsExport: "reject", receiver: "hash" }],
  ["Hash#replace", { tsExport: "hashReplace", receiver: "hash" }],
  ["Hash#slice", { tsExport: "slice", receiver: "hash" }],
  ["Hash#transform_values", { tsExport: "transformValues", receiver: "hash" }],
  ["Hash#update", { tsExport: "update", receiver: "hash" }],
  ["String#delete", { tsExport: "stringDelete", receiver: "string" }],
  ["String#delete_prefix", { tsExport: "deletePrefix", receiver: "string" }],
  ["String#delete_suffix", { tsExport: "deleteSuffix", receiver: "string" }],
  ["String#dump", { tsExport: "rbStrDump", receiver: "string" }],
  ["String#split", { tsExport: "stringSplit", receiver: "string" }],
  ["String#succ", { tsExport: "succ", receiver: "string" }],
  ["Symbol#to_s", { tsExport: "symbolToS", receiver: "symbol" }],
]);

/**
 * `Enumerable#<m>` → the ruby-compat free function that ports it with the Ruby
 * receiver as argument 1 and the block as a trailing callback: `xs.partition { }`
 * is `partition(xs, fn)`. Read by the argument gate like a
 * {@link RECEIVER_KEYED_RUBY_COMPAT_EXPORTS} row whose receiver can be any
 * kind, because `Enumerable` is mixed into every receiver that has an `each`
 * (`vendor/ruby/v3.3.11/enum.c:5084`). The call-set gate credits these through
 * the naming convention already, so this table is the argument gate's alone.
 */
export const ENUMERABLE_FREE_FUNCTIONS = new Map<string, string>([
  ["Enumerable#drop", "drop"],
  ["Enumerable#each_slice", "eachSlice"],
  ["Enumerable#first", "first"],
  ["Enumerable#group_by", "groupBy"],
  ["Enumerable#map", "map"],
  ["Enumerable#partition", "partition"],
  ["Enumerable#take", "take"],
  ["Enumerable#take_while", "takeWhile"],
  ["Enumerable#uniq", "uniq"],
  ["Enumerable#zip", "zip"],
]);

/** ruby-compat exports deliberately NOT in the table, each with the homonym
 *  that makes its bare name unresolvable — the table's burndown, not its scrap
 *  heap: a row leaves it the day the comparator can resolve a receiver. The
 *  ten `Hash#` / `String#` / `Symbol#` rows it opened with left it for
 *  {@link RECEIVER_KEYED_RUBY_COMPAT_EXPORTS} the day `callReceivers` landed
 *  (RFC 0129); it is empty, and only ever shrinks. */
export const AMBIGUOUS_RUBY_CALLS = new Map<string, string>([]);

/** The bare method name of an MRI spelling: `Hash#key?` → `key?`. */
export function rubyCallName(mriSpelling: string): string {
  return mriSpelling.split(/[#.]/).slice(1).join(".");
}

/** Bare Ruby call name → the ruby-compat exports claiming it. A name two rows
 *  claim for DIFFERENT exports stays visible rather than collapsing; `key?` and
 *  `has_key?` claim one export between them, so they resolve. */
function byBareName(): Map<string, Set<Claim>> {
  const byName = new Map<string, Set<Claim>>();
  const add = (mri: string, claim: Claim): void => {
    const name = rubyCallName(mri);
    const claims = byName.get(name) ?? new Set<Claim>();
    claims.add(claim);
    byName.set(name, claims);
  };
  for (const [mri, tsExport] of RUBY_COMPAT_EXPORTS) add(mri, { tsExport });
  for (const [mri, row] of RECEIVER_KEYED_RUBY_COMPAT_EXPORTS) add(mri, row);
  return byName;
}

/** One row as {@link rubyCompatExport} reads it: `receiver` absent on an
 *  unconditional row, which credits from the bare name alone. */
type Claim = { tsExport: string; receiver?: ReceiverKind };

const BY_BARE_NAME = byBareName();

/** `string-new` is `core_new_kind`'s record of a `String.new` site
 *  (extract-ruby-api.rb), whose receiver is proven to be the String class. */
function provenClass(kind: string): string {
  return kind === "string-new" ? "string" : kind;
}

/** The ruby-compat export that ports Ruby call `rubyCall` on a receiver whose
 *  recorded kinds are `receiverKinds` (the Ruby body's `callReceivers` entry
 *  for the name, absent when every occurrence was an unqualified call), or
 *  `undefined` when the table admits none.
 *
 *  A row keyed on a receiver is admitted only when EVERY kind recorded for the
 *  name proves that receiver — the same all-sites discipline `weakCalls` has,
 *  and the reason a body mixing `options.fetch` with `cache.fetch` credits
 *  neither. Two rows claiming one bare name for DIFFERENT exports resolve only
 *  where the recorded kinds admit exactly one of them — `delete` on a `hash`
 *  is `Hash#delete`, never `String#delete` — and otherwise nothing,
 *  the unresolvable-receiver case an {@link AMBIGUOUS_RUBY_CALLS} member is. */
export function rubyCompatExport(
  rubyCall: string,
  receiverKinds?: readonly string[],
): string | undefined {
  const claims = BY_BARE_NAME.get(rubyCall);
  if (claims === undefined) return undefined;
  if (claims.size === 1) {
    const claim = [...claims][0];
    if (claim.receiver === undefined) return claim.tsExport;
  }
  if (receiverKinds === undefined || receiverKinds.length === 0) return undefined;
  const admitted = [...claims].filter(
    (claim) =>
      claim.receiver !== undefined &&
      receiverKinds.every((kind) => provenClass(kind) === claim.receiver),
  );
  return admitted.length === 1 ? admitted[0].tsExport : undefined;
}

const UNPROVEN_RECEIVER_KINDS = new Set<string>([
  "self",
  "local",
  "ivar",
  "const",
  "expr",
  "class",
]);

const PORTED_NAMES_BY_EXPORT = (() => {
  const byExport = new Map<string, Set<string>>();
  for (const [name, claims] of BY_BARE_NAME)
    for (const { tsExport } of claims)
      byExport.set(tsExport, (byExport.get(tsExport) ?? new Set()).add(name));
  return byExport;
})();

/** Forward: JS call names counting as Ruby `rubyCall`, as `jsEnumerableAliases` consults.
 *
 *  Wider than {@link rubyCompatExport}, which the REVERSE report reads and
 *  which must name one export: here an unproven receiver kind disproves no
 *  receiver-keyed row, so every row a proven kind does not rule out is named,
 *  and the TS body calling that export is the proof of its receiver — but only
 *  an export porting this one Ruby name proves anything: `hasKey` also ports
 *  `key?`, so an `include?` on an unproven receiver must not claim it.
 *  `@fixture_cache[fs_name].delete(f_name)` (`test_fixtures.rb:307`) records
 *  `expr`, and its port `hashDelete(...)` credits `delete`; a `stringDelete`
 *  would too, and a proven `hash` receiver still admits only `hashDelete`. The
 *  contract stays silence-only: a credit never manufactures a flag. */
export function rubyCompatAliases(rubyCall: string, receiverKinds?: readonly string[]): string[] {
  const tsExport = rubyCompatExport(rubyCall, receiverKinds);
  if (tsExport !== undefined) return [tsExport];
  const claims = BY_BARE_NAME.get(rubyCall);
  if (claims === undefined || receiverKinds === undefined || receiverKinds.length === 0) return [];
  return [...claims]
    .filter(
      (claim) =>
        claim.receiver !== undefined &&
        PORTED_NAMES_BY_EXPORT.get(claim.tsExport)!.size === 1 &&
        receiverKinds.every(
          (kind) => provenClass(kind) === claim.receiver || UNPROVEN_RECEIVER_KINDS.has(kind),
        ),
    )
    .map((claim) => claim.tsExport);
}
