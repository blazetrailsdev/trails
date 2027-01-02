// Shared types for API comparison pipeline

// --- Extracted API manifest ---

/** One `@inlinedFrom` tag (RFC 0188) — see api-compare/inlined-from-tags.ts. */
export interface InlinedFrom {
  /** The Ruby module, fully qualified (`ActiveModel::API`). */
  module: string;
  /**
   * The Ruby method: `initialize` on a module or `new` on a `ClassMethods`
   * module, inlined into a constructor; or a module method whose body calls
   * `super`, inlined into the includer's method of the same name (RFC 0197).
   */
  hook: string;
  /** The vendored source (`rails`) and the version the span was read at (`v8.0.2`). */
  source: string;
  version: string;
  /** The Ruby file, relative to `vendor/<source>/<version>/`. */
  file: string;
  firstLine: number;
  lastLine: number;
  /**
   * Set on a constructor's tag whose segment sits in an
   * `if (isModuleIncluded(new.target, Mod))` guard naming the tagged module:
   * a module installed at run time, paired with its `initialize` directly.
   */
  guarded?: true;
}

/** A recorded literal value — a parameter default or constant RHS. `expr` marks
 *  a non-literal (call/ref/lambda), recorded so the comparer skips it rather
 *  than confusing it with "no default". See literals.ts. */
export interface LiteralValue {
  kind:
    "int" | "float" | "string" | "symbol" | "bool" | "nil" | "array" | "hash" | "expr" | "alias";
  value?: string | boolean; // int/float token (underscores kept), string/symbol text, or boolean
  /** Ruby side only, `alias`: the constant a bare-reference RHS names, as written. */
  target?: string;
  /** Ruby side only, `alias`: the namespace the assignment sits in. */
  namespace?: string;
  /** Ruby side only: the opening token of a string whose source text does not
   *  decode by the double-quoted rules — `'`, `%q(`, or a `<<~'EOS'` heredoc.
   *  See literals.ts `decodeRubyString`. */
  opener?: string;
}

/**
 * One syntactic call site in a method body (RFC 0025 §1). `args` holds one
 * descriptor per argument in order — `id:` / `num:` / `str:` / `bool:` / `nil`
 * / `sym:` / `const:` / `call:` / `kwargs{k=…}` — plus the OPAQUE spellings
 * (`?`, `array`, `hash`, `str-interp`, `binop:<op>`, `unary:<op><desc>`,
 * `ternary`, `*splat`) that mean "no cross-language agreement is possible here, skip the
 * site". `flags` carries the per-site `splat` / `blockpass` / `block` /
 * `zsuper` markers, which do the same for the site as a whole, plus — Ruby side
 * only — `weak`: the receiver was inert (`xs.map`), so the site says nothing
 * about the port and compare.ts drops it, exactly as `weakCalls` does for the
 * call-set gate.
 */
export interface CallSite {
  name: string;
  args: string[];
  flags: string[];
  /**
   * The receiver expression, in the same descriptor spelling as `args`, when
   * the site has one and it is describable. Absent for a receiver-less call
   * (`:fcall` / `:vcall`, a bare TS `foo()`) and for an opaque receiver.
   * `alignBuiltinReceiver` (call-args.ts) compares the Ruby one against TS
   * argument 1 for a `RECEIVER_AS_FIRST_ARG` name whose receiver is a simple
   * `id:`/`const:` ref. On the TS side a constant-shaped receiver
   * (`Inflector.camelize(x)`) is a namespace, not a receiver, and is not
   * recorded; any other one tells `alignReceiverArgs` the port did not move the
   * Ruby receiver into the argument list.
   */
  recv?: string;
  /**
   * TS side only: the `@blazetrails/ruby-compat` export a bare-identifier
   * callee binds to (`merge` for `merge(a, b)` under
   * `import { merge } from "@blazetrails/ruby-compat"`). It proves the port
   * moved a Ruby built-in's receiver into argument 1, which the call NAME alone
   * cannot where Rails defines the same name (`Relation#merge`).
   */
  rubyCompat?: string;
  /**
   * TS side only: the `@blazetrails/activesupport` export a bare-identifier
   * callee binds to (`stringifyKeys` for `stringifyKeys(h)`), the same proof
   * as `rubyCompat` for a core extension activesupport ports as a function.
   */
  activeSupport?: string;
  /**
   * TS side only: the short class name a `new` expression constructs
   * (`MoneyDecoder` for `new MoneyDecoder(…)`, `Bytea` for
   * `new PGTextDecoder.Bytea(…)`), so the call-args gate can resolve the
   * constructor the class inherits rather than any `constructor` in scope.
   */
  newOf?: string;
  /**
   * TS side only, on a site that passes a `nil`: the parameters of the callee
   * where it is declared in an installed package (`node_modules`), read from its
   * `.d.ts`. No manifest holds that package, so the call-args gate has no other
   * signature to tell inert padding from a value by.
   */
  installedParams?: ParamInfo[];
}

export interface ParamInfo {
  name: string;
  kind: "required" | "optional" | "rest" | "keyword" | "keyword_rest" | "block";
  default?: string;
  literal?: LiteralValue; // default value, when present; compared by literals.ts
  /** Ruby side only: the body tests this param against `Symbol` (`Symbol === x`,
   *  `x.is_a?(Symbol)`), so a Symbol default on it is a branch discriminator and
   *  the TS spelling must keep the leading colon. See literals.ts. */
  symbolDiscriminated?: boolean;
  /**
   * TS-side declared type text (e.g. `"Base"`), when available — lets a
   * consumer recognize a leading receiver/host param on standalone mixin
   * functions (the arity check, in a follow-up). Absent on the Ruby side.
   */
  type?: string;
  /** TS side only (RFC 0156): the declared type admits a function — a call
   *  signature on it or on any union member. What a ported Ruby block needs. */
  admitsFunction?: boolean;
}

// When you add a field here that the extractor POPULATES, also add its emitted
// key to EXTRACTOR_OUTPUT_FIELDS in extractor-schema.ts so the ts-api cache
// token changes and stale entries missing the field are evicted (see PR #4020).
/** RFC 0208 § "The `shape` label"; `plain` is a name no row matches. */
export type NameShape =
  | "receipted"
  | "receipted-counterpart"
  | "rails-underscore"
  | "ivar"
  | "private-helper"
  | "q-suffix"
  | "quoted-predicate"
  | "js-protocol"
  | "invented"
  | "snake"
  | "plain";

export interface MethodInfo {
  name: string;
  /** TS side only (RFC 0208): stamped by naming-shape.ts#labelNamingShapes. */
  shape?: NameShape;
  /**
   * TS side only (RFC 0208): a `declare`d instance field typing a generated
   * attribute reader or attribute method (`content_typePreviouslyChanged`) of
   * an `ActiveRecord::Base` descendant, or a non-callable `declare` on a class
   * module typing its host record's column. Its name is its column's, data
   * rather than a declaration name, so it never labels `snake`.
   */
  attributeReader?: boolean;
  /** TS side only (RFC 0218): the declaration carries `@perf`. Exempts nothing;
   *  the privates lane prints it as a sub-count. */
  perf?: boolean;
  visibility: "public" | "protected" | "private";
  /** Ruby side only: a `private` or `protected` method whose `def` line carries
   *  `# :doc:`. RDoc documents it as public; Ruby still hides it, and
   *  `visibility` says so. */
  docVisibility?: "public";
  params: ParamInfo[];
  line?: number;
  file?: string;
  isStatic?: boolean;
  deps?: string[];
  depRefs?: Record<string, string[]>;
  calls?: string[];
  /** Ruby side only (RFC 0156): declares `&blk`, or its body `yield`s or tests
   *  `block_given?`. Compared by block-params.ts. */
  takesBlock?: boolean;
  /** Ruby side only (RFC 0260): the method answers its block's value — its
   *  final statement is `yield`, a call whose block ends in `yield`, or a call
   *  forwarding `&block`. Gated by `parity:api:returns --gate`. */
  returnsBlock?: boolean;
  /** Ruby side only (RFC 0260): set when `returnsBlock` holds only through
   *  calls handed the block; each chain lists the callees one value-producing
   *  position passes through, `super` named as the method itself. */
  returnsBlockVia?: string[][];
  /** TS side only (RFC 0156): a class property assigned a callable
   *  (`static assertRaises = assertRaises`), or a `declare`d one typed by a
   *  function type (`declare transaction: (block: () => void) => void`),
   *  carries no `params` of its own; these are the target's. */
  aliasParams?: ParamInfo[];
  /** TS side only: an unexported function that a module's public section seats
   *  (`defineModule({ stopAllStreams }, …)`), so it is public there. */
  publicSeat?: boolean;
  /**
   * TS-side only (RFC 0084): the same call names in SOURCE ORDER, deduplicated
   * at first occurrence exactly as the Ruby extractor's `calls.uniq` is. `calls`
   * is sorted, so a set diff over it is blind to ordering; this field is what
   * lets the calls gate report an order-only divergence — Rails' branch/call
   * order not preserved by the port — as its own status. Populated for class
   * members, constructors and top-level functions.
   */
  callSeq?: string[];
  /**
   * Both extractors (RFC 0084): the body's ordered control + call skeleton —
   * `if` / `loop` / `try` / `throw`, `new:Ctor`, `ref:<name>` — in source order,
   * WITH duplicates. `calls` and `callSeq` are both deduplicated and record no
   * control flow, so neither carries a dropped guard or an inverted branch.
   * Names are raw on both sides. Signal only; nothing gates on it yet.
   */
  skeleton?: string[];
  /**
   * TS extractor only: what `skeleton` and `callArgs` both erase, in source
   * order — a constant receiver (`recv:Promise`), an index read (`[]`, which
   * the skeleton spells `ref:get` like `Map#get`), a unary operator (`op:!`),
   * a ternary (`?:`), a class expression (`class`), the fixed text of a
   * template literal (`tpl:…`) and the string message of a thrown construction
   * (`msg:…`), which `callArgs` drops with the rest of the site. Every node is
   * walked: a nested function body, as in `skeleton`, and also the filtered
   * rescue arms `skeleton` skips. Read only by report-structural-duplicates.ts,
   * so no call gate sees it.
   */
  shapeTokens?: string[];
  /**
   * TS-side only (RFC 0113): the `skeleton` of a NON-exported file-local
   * helper. Kept out of `skeleton` so the compared population stays exactly
   * what it was — a file-local helper matches no Ruby entity — while a body
   * that delegates to one can still resolve the reach, including a method
   * delegating to a top-level function of its own name
   * (`has-many-through-association.ts#markOccurrence`). See
   * compare.ts#sameFileHelperSkeletons.
   */
  localSkeleton?: string[];
  /**
   * Ruby-side only (RFC 0083): the subset of `calls` whose every occurrence in
   * the body had a provably inert receiver — a local variable or a literal
   * (`xs.first`, `opts.fetch`, `{}.merge`). Those say nothing about the port,
   * so the calls gate drops them; the narrow RFC 0044 gate ignores this
   * field and keeps its population unchanged. See
   * extract-ruby-api.rb#walk_for_calls.
   */
  weakCalls?: string[];
  /**
   * Ruby-side only (RFC 0129): call name → the coarse receiver KINDS its sites
   * in the body had, sorted — `hash` (a hash literal, or a local the extractor
   * proved is one), `string` / `symbol` / `array` / `numeric` / `regexp`, and
   * the shapes whose class is unknown (`self`, `local`, `ivar`, `const`,
   * `expr`). `calls` records names alone, so `options.fetch` and `cache.fetch`
   * are one call to every consumer; this is what lets the ruby-compat table
   * (packages/parity/lib/ruby-compat.ts) credit `Hash#fetch` without crediting
   * `ActiveSupport::Cache::Store#fetch`. A name whose every occurrence was an
   * unqualified call is omitted. See extract-ruby-api.rb#receiver_kind.
   */
  callReceivers?: Record<string, string[]>;
  /**
   * The name each non-`array` receiver of a `size` / `length` / `call` site
   * ends in (`cursor`, `columns`, `select_rows`), `?` for a receiver with none
   * and `a|b` for a parenthesised `a || b`. See
   * extract-ruby-api.rb#receiver_tail_name.
   */
  callReceiverNames?: Record<string, string[]>;
  /**
   * `module_eval` / `class_eval` sites given a String, whose calls Ripper never
   * sees. See extract-ruby-api.rb#STRING_EVAL_CALLS.
   */
  stringEvalCalls?: string[];
  /** Set when extract-ruby-api.rb dropped an `elsif` arm only a visibility
   *  parameter distinguishes from the calls, call-argument and skeleton facts
   *  (docs/porting/visibility.md § "Method visibility is compile-time only"). */
  visibilityArms?: boolean;
  /**
   * Both extractors (RFC 0025 `## Call-argument fidelity`): every syntactic
   * call site in the body, in source order, with its argument descriptors.
   * `calls` / `callSeq` carry names only, so a port that calls `where` with a
   * completely different argument list reads as identical to them. Ruby-side
   * populated by extract-ruby-api.rb#collect_call_args; the TS side lands with
   * `ts-extractor-emit-call-arguments`. Signal only; nothing gates on it yet.
   */
  callArgs?: CallSite[];
  /**
   * TS-side only (RFC 0083): the Ruby call names this declaration's JSDoc tags
   * as deliberately not made, via `@missingRailsCall <call> — <reason>`.
   * compare.ts's `checkCalls` drops these from the call-mismatch
   * population, which is what makes the tag load-bearing instead of
   * documentation — see missing-rails-call-tags.ts.
   */
  missingRailsCalls?: string[];
  /**
   * TS-side only (RFC 0099): the Ruby call names this declaration's JSDoc tags
   * as deliberately called with a DIFFERENT argument list, via
   * `@missingRailsArgs <call> — <reason>`. compare.ts's `checkCallArgs` drops
   * these from the call-argument mismatch population, so the deviation is
   * reviewed at the call site instead of as a baseline row — see
   * missing-rails-args-tags.ts.
   */
  missingRailsArgs?: string[];
  /** TS-side only (RFC 0153): the Ruby identifiers this declaration receipts
   *  as permanent `naming` rows, via `@missingRailsName`. */
  missingRailsNames?: string[];
  /** TS-side only: the skeleton tokens this declaration receipts as arms or
   *  calls its body adds to Rails', via `@inventedArm`. */
  inventedArms?: string[];
  /** TS-side only: the error classes this declaration receipts as raises its
   *  body makes differently from Rails', via `@missingRailsRaise`. */
  missingRailsRaises?: string[];
  /** TS-side only (RFC 0188, RFC 0197): the Ruby bodies a constructor or
   *  method names as inlined into it, via `@inlinedFrom`, in written order. */
  inlinedFrom?: InlinedFrom[];
  /** The instance state the body itself assigns, sorted. Ruby side: the ivars of
   *  a module's `initialize`, without the `@`. TS side: the fields a constructor
   *  carrying `inlinedFrom` sets, with their class's initialized fields and
   *  parameter properties. See inlined-bodies.ts `unassignedIvars`. */
  assignedIvars?: string[];
  /** TS-side only (RFC 0234 § Design 2(a)): a `static new` whose body
   *  `foldStaticNewIntoConstructor` handed to its non-public constructor. */
  foldedIntoConstructor?: boolean;
  /** Ruby-side only (RFC 0188): the line an `initialize` / `new` `def` closes
   *  on, so an `@inlinedFrom` citation's span can be derived. */
  endLine?: number;
  /** Ruby-side only (RFC 0188): that `def`'s file, relative to `vendor/`. */
  vendorFile?: string;
  /**
   * TS-side only (RFC 0099): the REASON behind each `@missingRailsCall`
   * suppression above, keyed by Ruby call. Carried so a receipt's permanence
   * claim — `PERMANENT` / `CONVERGEABLE`, read by `classifyReason` — survives
   * into the artifact and the suppressions can be reported as the two separate
   * populations they are, the way `parity:api:extra` already reports
   * `@noRailsEquivalent`.
   */
  missingRailsCallReasons?: Record<string, string>;
  /** TS-side only (RFC 0099): the `@missingRailsArgs` twin of
   *  {@link missingRailsCallReasons}. */
  missingRailsArgsReasons?: Record<string, string>;
  /**
   * Normalized digest of the Ruby method BODY (source-hash pinning, RFC 0025).
   * Whitespace/comment-insensitive, body-only; changes when the ported code
   * changes upstream. Ruby-side only (the TS extractor does not emit it); used
   * by body-pins.ts / lint-body-pins.ts to detect vendored-Rails body drift on
   * matched pairs. See extract-ruby-api.rb#body_digest.
   */
  bodyDigest?: string;
  /**
   * Compare-side only: set by `flattenIncludedMethodInfos` on a method a host
   * entity picked up through `include`/`extend`, naming the Ruby file the
   * mixin that defines it lives in. Ruby flattens the method onto every host,
   * but trails ports it once — in the file mirroring the mixin's own — so the
   * host copy is a duplicate expectation, not a parity gap. See
   * `mixinMethodCreditedToOwnFile`.
   */
  mixinFile?: string;
  /**
   * TS-side only (RFC 0126): the declaration carries no body — an interface
   * method/property signature, a `declare` class property, or an object-literal member that is a bare
   * reference to a function declared elsewhere (`export const ClassMethods =
   * { attributeMethodQ }`). Such a declaration records no `calls` / `callArgs`,
   * so pairing a Ruby body with it retires every call-parity finding for the
   * method silently: the gates then report the baselined rows as STALE and the
   * only sanctioned remedy (delete the row) buries a live divergence. The call
   * gates prefer an owner that HAS a body wherever the file declares one — see
   * `ownersWithBodies` in compare.ts.
   */
  bodyless?: boolean;
  /** TS-side only: the `bodyless` declaration is a `declare` class property. */
  declared?: boolean;
  /** Ruby-side only: a `define_method` under a name computed from a loop variable. */
  looped?: boolean;
  /**
   * TS-side only: a private or `@internal`, non-callable `_name` instance field, which is how
   * TS spells the ivar `@name`. It holds state and ports no method, so
   * extra-surface.ts#inlinedModuleMembers does not count it as a body.
   */
  ivar?: boolean;
  /**
   * TS-side only: this member was harvested from an exported object literal
   * that declaration-merges with an `interface` of the same name. The entry's
   * other members are the interface's signatures, which type the instance and
   * state that seat, so the literal's no-seat rule (`ClassInfo.objectLiteral`)
   * is carried per member here instead of on the merged entry. See
   * compare.ts#tsMemberStatesSeat.
   */
  objectLiteralMember?: boolean;
  /**
   * TS-side only: this bodyless object-literal member is a bare reference to
   * ANOTHER function the same file declares — `buildHavingClause:
   * buildWhereClause` (`relation/query-methods.ts:1890`), which is how TS
   * spells Ruby's `alias :build_having_clause :build_where_clause`
   * (`relation/query_methods.rb:1654`). Carries the referenced name. A Ruby
   * entry with `notes: "alias"` has no body of its own to pair against, so the
   * call-parity concern behind `bodyless` does not arise for it and compare.ts
   * scores such a pair as ported rather than declaration-only.
   */
  aliasOf?: string;
  /**
   * True when the method is not part of the public API surface:
   * Ruby `private`/`protected`, TS `private`/`protected`, or
   * TS `#`-prefixed private fields. Consumers should filter these
   * out of normal coverage and only include them behind an opt-in flag.
   */
  internal?: boolean;
  /**
   * TS-side only: reason prose from a `@noRailsEquivalent` JSDoc tag —
   * deliberate trails-only surface with no Rails counterpart (RFC 0080).
   * Unlike `internal`, the method stays part of the compared surface;
   * extra-surface.ts counts it as allowlisted instead of novel/moved.
   */
  noRailsEquivalent?: string;
  /**
   * TS-side only: `noRailsEquivalent` was read off the declaration a bodyless
   * object-literal member references (`delete: _Persistence.deleteRow`), not
   * written on the member. It still allows the name, but is not a written tag,
   * so it is never reported as redundant or stale at the install site.
   */
  noRailsEquivalentInherited?: boolean;
  /** TS-side only: the file of the const a shorthand member inherits its receipt from. */
  receiptFile?: string;
  /**
   * Ruby-side only: how the extractor synthesized this entry when it was NOT a
   * literal `def` — `"delegate"`, `"alias"`, `"scope"`, `"class_attribute"`,
   * `"define_column_methods"`, `"class_eval"`. See extract-ruby-api.rb. The
   * forwarding kinds carry a placeholder empty param list rather than a real
   * signature (see arity.ts `isForwardingRubyEntry`).
   */
  notes?: string;
  /**
   * Ruby-side only, `notes: "alias"` entries: the alias target was found and its
   * params copied onto this entry. Distinguishes an alias to a genuinely
   * zero-arg method (resolved, `params: []`) from one whose target lives outside
   * the package (unresolved, also `params: []`). See extract-ruby-api.rb
   * `resolve_aliases!` and arity.ts `isForwardingRubyEntry`.
   */
  aliasResolved?: boolean;
  /**
   * Ruby-side only, `notes: "define_method"` or `"class_eval"` entries: the call
   * passed a Proc or a method object in place of a block, or the evaluated string
   * did not parse, so `params: []` is a placeholder. See arity.ts
   * `isForwardingRubyEntry`.
   */
  signatureUnknown?: boolean;
  /**
   * Ruby-side only, on a module's `classMethods`: recorded inside the module's
   * `included do … end` block, so ActiveSupport::Concern defines it on the
   * INCLUDER. See extract-ruby-api.rb `concern_included_block?`.
   */
  included?: boolean;
  /** Ruby-side option symbols consumed from an `options`/`opts`/`**kwargs`
   *  param (raw snake_case); advisory under-approximation. See options-keys.ts. */
  option_keys?: string[];
  /**
   * TS-side only: this entry is a `set` accessor. Ruby spells the writer as its
   * OWN method (`where_clause=`), but conventions.ts maps that onto the bare
   * camel name, so a get/set pair lands here as two entries sharing one name.
   * The calls gate's ported-with-args test (compare.ts gate 2) pools the
   * signatures under a name to decide "real method, or zero-arg attribute
   * reader?" — and the reader is what a Ruby `x` CALL maps to. Without this
   * flag the writer's one parameter answers that question for the reader, so
   * adding a writer Rails already has turns every `this._x` read in the package
   * into a call mismatch. Flagged so the gate can treat a get/set pair exactly
   * as it treats a getter-only accessor. Arity still sees the signature: it is
   * the real match for Ruby's `x=`.
   */
  writer?: boolean;
  /** TS side only (RFC 0156): a getter's or value property's type admits
   *  `boolean` (or `any` / `unknown` / a type parameter). Absent on methods. */
  admitsBoolean?: boolean;
  /** TS side only (RFC 0156): the signature returns `void` or `Promise<void>`. */
  returnsVoid?: boolean;
  /** TS side only (RFC 0156): a generator method (`*name`), whose `yield`
   *  hands each value to the caller's `for…of` body — Ruby's block, where the
   *  block needs a non-local `return` / `next` or an `await` that a JS callback
   *  cannot take. */
  generator?: boolean;
  /**
   * Ruby-side only: this entry was generated by `attr_reader` / `attr_accessor`
   * rather than written as a `def`. trails ports such a reader as a plain
   * FIELD, so a receiver-less zero-arg read of it in a Ruby body (`if
   * foreign_key`) has no TS call site to pair against — see compare.ts
   * `checkCallArgs`. Ruby's grammar gives that read the same shape as a real
   * call, so without the flag the argument gate pairs it against the body's
   * genuine same-named call and reports a shape divergence that is not one
   * (schema_definitions.rb:241 vs :242).
   */
  reader?: boolean;
  /** TS-side property names of the trailing options-object param; `null` when
   *  uncheckable (`any`/`Record<string, unknown>`), absent when not an object. */
  optionKeys?: string[] | null;
  /** TS-side keys the BODY reads off that param — the counterpart of the Ruby
   *  `option_keys`. Absent on a bodiless signature. See options-keys.ts. */
  optionReads?: string[];
  /**
   * TS-side only, on `synthesizedMixin` pseudo-modules: the file that actually
   * declares this member, when it is NOT the file the pseudo-module is keyed
   * under. A mixin function returning `typeof Base` drags Base's entire
   * instance surface into the pseudo-module; those members are declared
   * elsewhere and are not the pseudo-module file's own surface.
   * See extract-ts-api.ts and extra-surface.ts `collectTsFileNames`.
   */
  declaredIn?: string;
  /**
   * TS-side only (RFC 0083): the class/module this method forwards to when its
   * whole body is `return this.<accessor>().<sameName>(...)`. trails does not
   * mix a Rails module into its host class the way Ruby `include` does — the
   * PostgreSQL schema-statements port lives in `PostgreSQL::SchemaStatements` and
   * `PostgreSQLAdapter` reaches it through `this.pgSchemaStatements()`. The
   * target name is resolved from the accessor's RETURN TYPE via the checker,
   * never from filename proximity (sibling adapters would cross-credit each
   * other). See extract-ts-api.ts `delegationTargetName`.
   */
  delegatesTo?: string;
  /**
   * TS-side only: for a top-level function that reaches this file through a
   * NAMED re-export (`export { buildQuoted } from "./casted.js"`), the
   * `<file>:<name>` key of the declaration site. A barrel is a re-export site,
   * never a port location (compare.ts:2346), so extra-surface scores such a
   * name where it is DECLARED when the barrel itself has no Rails counterpart.
   */
  reExportedFrom?: string;
}

/**
 * `superclassFile` / `extendsFiles[name]` when the symbol resolved OUTSIDE the
 * workspace — a TypeScript lib global (`class X extends Error`) or a
 * node_modules type. Distinct from the field being absent, which means the
 * extractor found no declaration at all: no package entity can be an external
 * name, so a consumer resolves it to nothing rather than falling back to
 * filename proximity (RFC 0126).
 */
export const EXTERNAL_DECL_FILE = "external:";

/**
 * Prefix for `superclassFile` / `extendsFiles[name]` when the symbol resolved
 * to ANOTHER workspace package: `pkg:<package>:<that package's src-relative
 * path>`. A cross-package edge (`AR::Base extends AM::Model`) whose counterpart
 * is that package's entity — activerecord and activemodel both carry a
 * `model.ts`, so only the package separates them (RFC 0126).
 */
export const PKG_DECL_PREFIX = "pkg:";

export interface ClassInfo {
  name: string;
  superclass?: string;
  /**
   * TS-side only: the src-relative file `superclass` was declared in. Same
   * problem `extendsFiles` solves for include/extend edges — the superclass is
   * recorded by its bare short name, and sibling adapter directories declare
   * same-named classes, which filename proximity cannot separate. A superclass
   * resolving outside the package's `src` carries {@link PKG_DECL_PREFIX} or
   * {@link EXTERNAL_DECL_FILE} instead; the field is absent only when the
   * extractor found no declaration at all, and consumers fall back to
   * proximity then.
   */
  superclassFile?: string;
  /**
   * TS-side only: the class is one arm of a conditional static initializer
   * (`static PReadFile = cond ? File : class PReadFile {…}`), so the seat may
   * hold another class and no constant table names it. Absent otherwise.
   */
  conditionalSeat?: true;
  file?: string;
  reExportedFrom?: string;
  includes: string[];
  /** Ruby-side only: the `prepend` edges, in source order. Absent when there are none. */
  prepends?: string[];
  /**
   * Ruby-side only (RFC 0188): the `include` / `prepend` / `extend` statements
   * in source order, each with its arguments as written. The three flat lists
   * above lose how the statements interleave. Absent when there are none.
   */
  mixinOrder?: { kind: "include" | "prepend" | "extend"; names: string[] }[];
  /**
   * Ruby-side only: the `include` / `prepend` statements a module's
   * `self.included(base)` runs on `base` (`thor/base.rb:117-122`). Kept apart
   * from `includes` so no method is credited through them.
   */
  includedHookMixins?: { kind: "include" | "prepend"; names: string[] }[];
  /**
   * Ruby-side only: the `Const.include` / `Const.prepend` statements an
   * `on_load` block runs on this entity at boot (`actionview/railtie.rb:98-102`).
   * Kept apart from `includes` so no method is credited through them.
   */
  bootMixins?: { kind: "include" | "prepend"; names: string[] }[];
  /**
   * Ruby-side only (RFC 0208): the ivar names, without `@`, this entity's
   * instance side assigns, sorted: in a `def` or `define_method` body
   * (including one inside an `included do` block, filed on the module), or
   * through `attr_writer` / `attr_accessor` (`@name`) and `attr_internal` /
   * `attr_internal_writer` (`@_name`). A `class_methods do` def is filed on
   * `Mod::ClassMethods`. Class-side ivars are in `classIvars`; an
   * `instance_variable_set` whose name is computed is not recorded. Absent when
   * there are none.
   */
  ivars?: string[];
  /**
   * Ruby-side only: the `@ivar` names, without `@`, assigned on the class
   * object: in a `def self.` / `class << self` / `define_singleton_method`
   * body, or through a singleton `attr_writer` / `attr_accessor` /
   * `attr_internal`. Absent when there are none.
   */
  classIvars?: string[];
  /** Ruby-side only: the names `private_constant` was given. Absent when there are none. */
  privateConstants?: string[];
  /** `@ivar` / `@@cvar` names, without sigils, a module's own body assigns on the module. */
  moduleIvars?: string[];
  extends: string[];
  /**
   * TS-side only: for each `include()`/`extend()` edge recorded on `extends` by
   * its bare short name, the src-relative file the symbol was declared in. Two
   * different modules can share a short name (`SchemaStatements` exists under
   * `connection-adapters/abstract/`, `postgresql/` and `sqlite3/`), and
   * filename-proximity scoring cannot tell them apart from the host's path.
   * Consumers resolving an edge should prefer the candidate whose `file`
   * matches the entry here and fall back to proximity only when absent. Carries
   * {@link PKG_DECL_PREFIX} or {@link EXTERNAL_DECL_FILE} when the symbol
   * resolved outside this package's `src`.
   */
  extendsFiles?: Record<string, string>;
  /**
   * TS-side only (RFC 0083): sorted union of every `MethodInfo.delegatesTo` on
   * this class — the accessor-forwarding counterpart of `includes`/`extends`,
   * recorded so a consumer can walk the delegation graph the same way it walks
   * the include graph. No consumer reads it yet (compare.ts is untouched);
   * `resolve-wide-candidates-through-include-graph` is the consumer story.
   */
  delegatesTo?: string[];
  /**
   * Ruby-side only: the public names a forwarding `method_missing` answers
   * (`Migration#method_missing`, `activerecord/lib/active_record/migration.rb:1044-1057`),
   * resolved by `resolve_method_missing_forwards!` in `extract-ruby-api.rb`.
   * Extra-surface allowed names only — not methods of this class.
   */
  forwardedMethods?: string[];
  /**
   * Ruby-side only: `superclass` was written `DelegateClass(X)`
   * (`activerecord/lib/active_record/type/serialized.rb:5`), so the class
   * answers every public instance method of `X` by forwarding
   * (`vendor/ruby/v3.3.11/lib/delegate.rb:394-436`).
   */
  delegateClass?: boolean;
  /**
   * Ruby-side only: `superclass` was written `X.y.constantize`
   * (`devise/app/controllers/devise_controller.rb:4`), a class named by
   * configuration at load time, so there is no static superclass to compare.
   */
  constantizedSuperclass?: boolean;
  instanceMethods: MethodInfo[];
  classMethods: MethodInfo[];
  /**
   * TS-side only: this entry is not a real declared class/module but a
   * pseudo-module synthesized from an exported function whose return type has
   * construct signatures (`<file>:<fn>__mixin`). Its members come from the
   * returned constructor's instance type, which usually includes surface
   * declared in other files. Consumers that attribute surface to a file must
   * consult `MethodInfo.declaredIn`. See extract-ts-api.ts.
   */
  synthesizedMixin?: boolean;
  /**
   * TS-side only: this entry is the file-level container the extractor
   * synthesizes for a file that declares only top-level functions, and its
   * `name` is derived from the FILENAME — nobody wrote it. Rails' filename and
   * module name are not always the same word (`compare_range.rb` declares
   * `CompareWithRange`), so extra-surface must not score the derived name as
   * novel surface. See extract-ts-api.ts.
   */
  synthesizedFileModule?: boolean;
  /**
   * TS-side only: this entry is an exported object literal
   * (`export const Mime = { symbols() {...} }`). Its members are properties of
   * the object itself, which is Ruby's module singleton seat (`class << self`,
   * `action_dispatch/http/mime_type.rb:50-67`) — and also the shape every
   * `include(Host, Mod)` mixin uses for instance methods. So, like a top-level
   * function, a member states no seat unless the literal is named after the
   * Rails module and the module declares the name on its instance half. See
   * compare.ts#tsMemberStatesSeat.
   */
  objectLiteral?: boolean;
  /**
   * TS-side only: this entry came from an `interface` declaration rather than a
   * `class`, `namespace`, or synthesized module. Interfaces are type-only, so a
   * container-level `@noRailsEquivalent` on one covers its members too — see
   * `collectTaggedEntries` in extra-surface.ts.
   */
  isInterface?: boolean;
  /**
   * TS-side only: a `namespace` (or `export * as`) declaration of this name
   * contributed to this entry. Declaration merging collapses an `interface`
   * and a same-named `namespace` into ONE entry, so `isInterface` alone cannot
   * say whether a non-interface declaration of the name also exists — and the
   * interface-declaration kind exemption in extra-surface.ts must not absolve
   * the namespace half.
   */
  declaredAsNamespace?: boolean;
  interfaceMembers?: string[];
  /**
   * Reason prose of an `@noRailsEquivalent` tag written on the class /
   * interface / namespace DECLARATION itself, justifying the declared name as
   * deliberate trails-only surface. Members carry their own tag on
   * `MethodInfo.noRailsEquivalent`; this is the container-level form, needed
   * for extras that are declarations rather than members (RFC 0080).
   */
  noRailsEquivalent?: string;
}

export type ConstReceiptTag = "noRailsEquivalent" | "missingRailsCall" | "missingRailsArgs";

export interface PackageInfo {
  classes: Record<string, ClassInfo>;
  modules: Record<string, ClassInfo>;
  fileFunctions?: Record<string, MethodInfo[]>;
  fileConstants?: Record<string, Record<string, LiteralValue>>; // file → NAME → literal value
  /**
   * TS-side only: file → the `fileConstants` names whose declaration carries
   * `@internal`. The constant stays in `fileConstants` so the literal pass
   * still compares its value, but extra-surface.ts holds it out of the scored
   * surface — the same thing `MethodInfo.internal` does for a member, and the
   * same thing the static-member half of `extractFileConstants` already gets
   * from its visibility check.
   */
  fileInternalConstants?: Record<string, string[]>;
  /**
   * TS-side only: file → `fileConstants` name → the `@noRailsEquivalent`
   * reason on its declaration, so a receipted constant is scored `Allowed`
   * the way a receipted member is.
   */
  fileConstantNoRailsEquivalent?: Record<string, Record<string, string>>;
  /**
   * TS-side only: file → exported `const` name → the receipt tags written on
   * it, read from the source whether or not the declaration was harvested as
   * surface. extra-surface.ts reports the ones nothing measures.
   */
  fileConstReceipts?: Record<string, Record<string, ConstReceiptTag[]>>;
  /**
   * Ruby-side only: file → the literal Hash KEY names declared in it — the keys
   * of a Hash-constant assignment and the Symbol keys an options hash is read
   * by in a method body. A key is a Ruby name that is not a declaration, so
   * declaration extraction cannot see it; extra-surface.ts unions this pool
   * into the file's allowed set so a faithfully ported object-literal key or
   * options-interface field does not read as invented surface (RFC 0126).
   */
  fileHashKeys?: Record<string, string[]>;
  /**
   * TS-side only: file → reason prose of a FILE-level `@noRailsEquivalent`
   * tag, written in a JSDoc block at the very top of the file (above the
   * imports) rather than on any one declaration. It claims the whole file has
   * no Rails counterpart, so extra-surface.ts lets one reason cover every
   * otherwise-novel name in it — see `fileTagVerdict` there, which refuses the
   * claim when the file DOES have a counterpart.
   */
  fileNoRailsEquivalent?: Record<string, string>;
}

export interface ApiManifest {
  source: "ruby" | "typescript";
  generatedAt: string;
  /**
   * Content hash of the extractor that produced this manifest (Ruby:
   * `extract-ruby-api.rb`). Lets a cross-version diff detect when the pinned
   * base and the freshly-extracted target were built by DIFFERENT extractor
   * versions — which would conflate extractor-version drift with real Rails
   * drift. Optional for back-compat with manifests written before this field.
   */
  extractorHash?: string;
  packages: Record<string, PackageInfo>;
  /**
   * A scoped extraction's `@blazetrails/*` dependencies, read only for the
   * callee signatures their methods supply (compare.ts's dep pool).
   */
  depPackages?: Record<string, PackageInfo>;
}

/** One Rails assertion the port cannot make. */
export interface AssertionReceipt {
  /** Raw Rails assertion name the receipt consumes (`assert_kind_of`). */
  kind: string;
  /**
   * The Rails expected-value token the consumed assertion carries (`null` for a
   * non-literal argument such as a constant). Picks WHICH occurrence of `kind`
   * the receipt consumes, so the lockstep values stay aligned.
   */
  value: string | null;
  /**
   * `null` drops the assertion: there is nothing the port can assert. A kind
   * name re-scores it as that Rails assertion, for a Ruby check whose only JS
   * spelling is a different assertion (`kind_of?(Integer)` is
   * `Number.isInteger`, an equality).
   */
  as: string | null;
  /** Why this is a language shortcoming, with the Rails `file:line`. */
  reason: string;
}
