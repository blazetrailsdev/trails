/**
 * Classification of the call-argument gate's `naming` residue (RFC 0096).
 *
 * A `naming` row is a call site where TS passes what Rails passes, spelled
 * under a different identifier (`ref:inject` vs `ref:reduce`). RFC 0095's
 * disposition sized the permanent residue at ~6% "tooling shape" from a 32-row
 * sample and planned to baseline it wholesale; PR #6459 then read the AR rows
 * and reported ~73% unconvergeable. Neither describes what a gate flip would
 * actually have to baseline, so the residue gets a measured taxonomy instead.
 *
 * {@link NAMING_CLASSES} is the split that matters: `permanent: true` names a
 * class no rename can close, which earns ONE shared reviewed reason; `false`
 * names one that stays burndown work and must never be baselined (CLAUDE.md —
 * converge, never ratify).
 *
 * Hard rules: no node:* imports, no process.*, async fs.
 */
import {
  JS_RESERVED_WORDS,
  rubyMethodToTsIgnoringSkip,
  snakeToCamel,
  type Conventions,
  TRAILS_CONVENTIONS,
} from "@blazetrails/parity/conventions";
import { RUBY_COMPAT_EXPORTS, RUBY_COMPAT_RECORDED_NAMES } from "../ruby-compat.js";
import { IDENTIFIER_STRING, RECEIVER_DROPPING_CONVERSIONS } from "./call-args.js";

export type NamingClass =
  | "js-reserved-word"
  | "no-js-equivalent"
  | "conventions-rename"
  | "module-mixin-receiver"
  | "ivar-underscore"
  | "ivar-method-collision"
  | "module-mixin-call"
  | "block-idiom"
  | "ivar-reflection"
  | "implicit-to-s"
  | "encoding-tag"
  | "awaited-load"
  | "awaited-memo-peek"
  | "burndown";

export interface NamingClassInfo {
  name: NamingClass;
  /** A rename cannot close it — the class earns ONE shared, reviewed reason. */
  permanent: boolean;
  /** That reason, or what the class is still burning down toward. */
  reason: string;
}

export const NAMING_CLASSES: NamingClassInfo[] = [
  {
    name: "js-reserved-word",
    permanent: true,
    reason: "Ruby identifier is not a legal JS one — e.g. postgresql_adapter.rb:781's `default`.",
  },
  {
    name: "no-js-equivalent",
    permanent: true,
    reason:
      "Ruby construct spelled as the JS builtin doing the same work (`inject`/`reduce`, " +
      "`last`/`at(-1)`), or as the ruby-compat export RUBY_COMPAT_EXPORTS names its port " +
      "(`Float(x)`/`kernelFloat(x)`, `Regexp.escape`/`regexpEscape`), or as the one export " +
      "RUBY_COMPAT_CHAIN_EXPORTS names for a Ruby call chain (`x.class.name`/`rbObjClassname(x)`). " +
      "Same call; only the language's name for it differs.",
  },
  {
    name: "conventions-rename",
    permanent: true,
    reason:
      "Exactly what docs/ruby-ts-conventions.md produces from the Ruby name (`@callbacks` → " +
      "`_callbacks`); the recorder compares raw identifiers and cannot see the table.",
  },
  {
    name: "ivar-underscore",
    permanent: false,
    reason:
      "Ruby calls a method or reads a local `foo` where trails reads `this._foo`. A Ruby ivar " +
      "keeps its `@` and pairs with its `_` spelling before reaching here, so a non-ivar's `_` " +
      'spelling is debt (docs/porting/naming-shape.md, "A `?` or `_` in a name" 2(e)): read the Rails accessor.',
  },
  {
    name: "ivar-method-collision",
    permanent: true,
    reason:
      "Ruby holds an ivar and a `_`-prefixed method of one name — `@value_for_database` beside " +
      "`_value_for_database` (attribute.rb:55-60, :165). The settled ivar spelling " +
      "`_valueForDatabase` is that method's name, and a JS class cannot hold a field and a " +
      "method of one name, so the ivar takes a second underscore (`__valueForDatabase`, declared " +
      "through `rbDeclareIvar`). Scoped to the cited Ruby ivars (IVAR_METHOD_COLLISION_RUBY_REFS).",
  },
  {
    name: "module-mixin-call",
    permanent: true,
    reason:
      "The settled `this`-typed mixin idiom (docs/porting/modules.md, Module mixins) turns Ruby's " +
      "`columns_hash` into `columnsHash.call(this)` (model-schema.ts:775); the recorder takes " +
      "the outermost callee, so the argument records as `call`. Only counted when the Ruby " +
      "name really is a `this`-typed function in the package.",
  },
  {
    name: "block-idiom",
    permanent: true,
    reason:
      "Ruby `owner.instance_exec(&block)` (belongs_to_association.rb:47) is trails' " +
      "`block(this.owner)` — the block is a plain function and the receiver its argument, so " +
      "the recorder sees `instance_exec` against `block`. A block that takes no argument is " +
      "`proc.call(this)` instead, so `instanceExec` against `call` is the same idiom " +
      "(`instance_exec(&@queue_name)`, active_job/queue_name.rb:63). Same for a Ruby block passed as a " +
      "trailing `{ }` (`model_class.unscoped { yield }`, locator.rb:223) where trails passes " +
      "the callback as an argument. Scoped to the cited Ruby call sites " +
      "(BLOCK_IDIOM_RUBY_REFS), never to the TS spelling alone.",
  },
  {
    name: "ivar-reflection",
    permanent: true,
    reason:
      "Ruby reflection reaching another object's ivar — `becoming.instance_variable_get(:@attributes)` " +
      "(persistence.rb:491). TS has no counterpart and needs none: the field is read or written " +
      "directly (`becoming._attributes`), which is the only shape the language offers, so the " +
      "recorder sees the ivar's own name where Ruby names the reflection accessor.",
  },
  {
    name: "implicit-to-s",
    permanent: true,
    reason:
      "Ruby leans on implicit `to_s` — `quote_table_name(name)` (to_sql.rb:874) with a " +
      "composite-PK Array, `quote_table_name(index_to_remove)` with a PostgreSQL::Name " +
      "(postgresql_adapter.rb's remove_index). A TS signature takes a string, so the call " +
      "site spells the conversion (`toS(name)`, `indexToRemove.toString()`); the value and " +
      "the rendering are the same, only Ruby's is invisible. The mirror image counts too: " +
      "Ruby coercing an already-`string` TS value (`force_change(attr_name.to_s)`, " +
      "dirty.rb:410, against a `attrName: string` parameter) has nothing to spell. A Duration " +
      "handed to a Float sink is the same: `TimerTask.new(execution_interval: " +
      "SolidQueue.process_heartbeat_interval)` (solid_queue/processes/registrable.rb:41), whose " +
      "callee calls `to_f` itself, is `SolidQueue.processHeartbeatInterval.toF()`.",
  },
  {
    name: "encoding-tag",
    permanent: true,
    reason:
      "Ruby `String#b` re-tags a String ASCII-8BIT — `File.join(@root, path.b)` (static.rb:145). " +
      "A JS string carries no encoding tag (docs/porting/strings.md, A String has no encoding tag either), so " +
      "where the TS passes the receiver itself the value is the same and only Ruby's tag is gone. " +
      "Its twin is an ASCII-8BIT read handed to a byte sink — `gzip.write(part)` " +
      "(deflater.rb:105-106): ruby-compat's `IO#read` answers one char per byte and " +
      "`GzipWriter#write` UTF-8-encodes a string, so the TS hands it the bytes (`Buffer.from`). " +
      "Ruled permanent by the operator on 2026-10-19 (trails#9108). Its reverse is a pipe read " +
      "handed to a text sink — `JSON.parse(output.read)` (audio_analyzer.rb:66): ruby-compat's " +
      "`IO.popen` port answers bytes, so the TS decodes them (`TextDecoder#decode`). And a " +
      're-encode to UTF-8 is the string itself: `open_v2 file.encode("utf-8")` ' +
      "(sqlite3/database.rb:167). A `_load` hook's `data` (tzinfo/country.rb:204) arrives from " +
      "ruby-compat's `Marshal.load` as a boxed String carrying its encoding ivar, so the TS " +
      "unboxes it (`data.valueOf()`). And where Ruby's String keeps its encoding through a " +
      "rewrite — `b_value_encode(unquote(s), charset)` (mail/encodings.rb:174) — the TS " +
      "re-tags the rewritten bytes with the address's encoding (`tagged(...)`).",
  },
  {
    name: "awaited-load",
    permanent: true,
    reason:
      'A synchronous Ruby file read that CLAUDE.md ratifies as an awaited load at boot ("A ' +
      "boot-time file load is an awaited step\"): `File.open(filename, 'rb') { |f| " +
      "Marshal.load f.read }` (mail/multibyte/unicode.rb:356) reads the bytes " +
      '`Mail.loadPath["mail/multibyte/unicode_tables"]` seated. Scoped to the cited seats ' +
      "(AWAITED_LOAD_SEATS).",
  },
  {
    name: "awaited-memo-peek",
    permanent: true,
    reason:
      "A sync Rails reader calls a memoizing method whose load is async in trails, so the reader " +
      "peeks at the memo the awaited method fills: `@options ||= deep_transform(config)` " +
      "(activesupport/encrypted_configuration.rb:112-114) reads `this._config`, since `options` " +
      "is the sync target of `delegate_missing_to`. Ratified by the operator on 2026-12-07 " +
      "(trails#11230). Scoped to the cited sites (AWAITED_MEMO_PEEKS).",
  },
  {
    name: "module-mixin-receiver",
    permanent: false,
    reason:
      "Receiver passed as a leading parameter where Ruby writes `self`. Converges by rewiring " +
      "to the `this`-typed mixin idiom, not by renaming. Never baseline it.",
  },
  {
    name: "burndown",
    permanent: false,
    reason:
      "A local or parameter simply not carrying its Rails name (`opts` for `options`), plus " +
      "the recorder-shape minority. Free fidelity: rename it. Never baseline it.",
  },
];

/**
 * Ruby's ivar reflection accessors. A TS call site reads or writes the field
 * itself, so the recorded TS identifier is the ivar's own name whatever it is —
 * the class keys on the RUBY side alone.
 */
export const IVAR_REFLECTION_ACCESSORS = new Set([
  "instance_variable_get",
  "instanceVariableGet",
  "instance_variable_set",
  "instanceVariableSet",
]);

/**
 * Ruby identifiers whose call site passes a block that trails spells as a
 * plain callback argument named `block`. Kept as an explicit, cited list
 * rather than keying on the TS spelling alone: a Ruby parameter that merely
 * happens to be named `block` is ordinary burndown, and the safe direction for
 * a permanent class is to under-match.
 *
 *   - `instance_exec` — `owner.instance_exec(&block)`, belongs_to_association.rb:47
 *   - `modelClass`    — `model_class.unscoped { yield }`, locator.rb:223, whose
 *                       receiver the recorder records as the argument
 */
export const BLOCK_IDIOM_RUBY_REFS = new Set(["instance_exec", "instanceExec", "modelClass"]);

/**
 * Ruby ivars whose class also defines a method of the ivar's `_`-prefixed
 * name, so trails' `_` ivar spelling is taken and the field carries a second
 * underscore. Kept as an explicit, cited list: a `__` field on its own proves
 * no collision, and the safe direction for a permanent class is to under-match.
 *
 *   - `value_for_database` — `@value_for_database` beside `_value_for_database`,
 *                            attribute.rb:55-60 and :165
 */
export const IVAR_METHOD_COLLISION_RUBY_REFS = new Set(["value_for_database", "valueForDatabase"]);

/**
 * One-off pairs, each the JS builtin or ruby-compat spelling at one cited call
 * site. Keyed `ruby/ts` (the recorder's spelling: a plain Ruby identifier
 * arrives camelCased, `public_send` as `publicSend`) and valued by the sites,
 * `<package> <tsFile>`, where the pair is permanent. The same pair anywhere
 * else stays burndown until its site is added here.
 *
 *   - `count/length`    — `track_writes(entries.count)` on an Array, solid_cache/store/entries.rb:61
 *   - `toJson/toJSON`   — `last_build_path.write to_json`, vite_ruby/build.rb:69, and
 *                         `write key(feature, gate), Typecast.to_json(thing.value)`, flipper/adapters/pstore.rb:103
 *   - `tr/replaceAll`   — `name.sub(/^HTTP_/, "").tr("_", "-")`, rack/proxy.rb:136
 *   - `day/days`        — `default: 1.day`, solid_cable.rb:22 (`alias :day :days`, numeric/time.rb:40)
 *   - `second/seconds`  — `interruptible_sleep(1.second)`, solid_queue/supervisor.rb
 *                         (`alias :second :seconds`, numeric/time.rb:16)
 *   - `action/dasherize` — `filename_with_extensions(action)`, erb/{controller,mailer}
 *                         generators: a view file is kebab-case (CLAUDE.md, "Casing is translated")
 *   - `server/jsModName` — `server.to_s.demodulize`, commands/server/server_command.rb
 *   - `name/symbolToS`  — `column.name` on a Symbol, arel/select_manager.rb:82
 *   - `reject/{if,unless}Conditions` — `if_conditions(branch).reject { Conditions.constant(it) == true }`,
 *                         diagram/introspection.rb:71-72: it drops Ruby-source strings that are a
 *                         literal, and a condition string is never Ruby source here
 */
export const CITED_NO_JS_PAIRS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["count/length", new Set(["solid-cache store/entries.ts"])],
  ["toJson/toJSON", new Set(["vite-assets build.ts", "flipper adapters/pstore.ts"])],
  ["tr/replaceAll", new Set(["rack-proxy proxy.ts"])],
  ["day/days", new Set(["solid-cable solid-cable.ts"])],
  ["second/seconds", new Set(["solid-queue supervisor.ts"])],
  [
    "action/dasherize",
    new Set([
      "trailties generators/tse/controller/controller-generator.ts",
      "trailties generators/tse/mailer/mailer-generator.ts",
    ]),
  ],
  ["send/methodConflictMessage", new Set(["state-machines state.ts"])],
  ["server/jsModName", new Set(["trailties commands/server.ts"])],
  ["name/symbolToS", new Set(["arel select-manager.ts"])],
  ["reject/ifConditions", new Set(["state-machines-diagram diagram/introspection.ts"])],
  ["reject/unlessConditions", new Set(["state-machines-diagram diagram/introspection.ts"])],
]);

/**
 * Duration settings handed to a Float sink whose callee calls `to_f` itself,
 * which the TS spells `.toF()` at the call site:
 *
 *   - `processHeartbeatInterval` — solid_queue/processes/registrable.rb:41
 *   - `processAliveThreshold`    — solid_queue/supervisor/maintenance.rb:11
 *   - `shutdownTimeout`          — solid_queue/worker.rb:62
 */
export const DURATION_TO_F_RUBY_REFS = new Set([
  "processHeartbeatInterval",
  "processAliveThreshold",
  "shutdownTimeout",
]);

/**
 * Ruby reads CLAUDE.md ratifies as an awaited load, keyed by the Ruby
 * identifier and valued by the module seat the load fills.
 *
 *   - `read` — `f.read` in `UnicodeDatabase#load`, mail/multibyte/unicode.rb:356
 */
export const AWAITED_LOAD_SEATS: Record<string, string> = { read: "_unicodeTables" };

/**
 * Sync readers ratified to peek at an async method's memo, keyed by
 * `<ruby>/<ts>` and valued by the `<package> <tsFile>` sites.
 *
 *   - `config` — `EncryptedConfiguration#options`, activesupport/encrypted_configuration.rb:113
 */
export const AWAITED_MEMO_PEEKS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["config/_config", new Set(["activesupport encrypted-configuration.ts"])],
]);

/**
 * Ruby constructs whose TS spelling is the JS builtin doing the same work,
 * keyed by the RUBY name and valued by every TS spelling that counts as it.
 */
export const NO_JS_EQUIVALENT: Record<string, string[]> = {
  /** `$!` is the binding of the `catch` it is read in: `fail!(:invalid_ticket, $!)` (omniauth/strategies/saml.rb:71). */
  "!": ["e"],
  class: ["constructor"],
  /** `Module.new` is a plain object (docs/porting/modules.md, "A Ruby module is a JS object or a JS class"): core.rb:340, encryptable_record.rb:110. */
  "Module.constructor": ["defineProperty"],
  collect: ["map"],
  /** `Hash.new` is a prototype-less plain object, `Object.create(null)`: thor base.rb:484. */
  constructor: ["create"],
  count: ["size"],
  compact: ["filter"],
  detect: ["find"],
  /** ruby-compat's `rbObjDig` (ruby-compat/lib/hash.ts): `node.dig(:selector, :tokens)` (sanitize/css.rb:427). */
  dig: ["jsObjDig"],
  downcase: ["toLowerCase"],
  /** `Array#dup` on an Array is a shallow copy: `pixels.dup` (chunky_png/canvas.rb:206). */
  dup: ["slice"],
  /** `Enumerable#find_all` is `select`: `ancestors.find_all` (nokogiri/xml/node.rb:1182). */
  find_all: ["filter"],
  drop: ["slice"],
  first: ["at"],
  flatten: ["flat"],
  gsub: ["replaceAll", "replace"],
  httpdate: ["toUTCString"],
  inject: ["reduce"],
  /** `__FILE__` is the module's own path, `decodeURIComponent(new URL(import.meta.url).pathname)`. */
  __FILE__: ["decodeURIComponent"],
  inspect: ["toString", "inspectError"],
  last: ["at", "pop"],
  length: ["size"],
  /** CLAUDE.md's native table: `h.merge!(other)` on a plain object is `Object.assign(h, other)`. */
  "merge!": ["assign"],
  mtime: ["mtimeAsync"],
  now: ["instant"],
  object_id: ["this"],
  /** `$PROGRAM_NAME` is ruby-compat's `rbProgname()`: thor base.rb:773. */
  PROGRAMNAME: ["jsProgname"],
  read: ["readFile", "readAsync"],
  size: ["length"],
  strip: ["trim"],
  sub: ["replace"],
  to_f: ["parseFloat", "Number"],
  to_i: ["parseInt", "Number"],
  /** ruby-compat's `@nativeForm` for `Array#to_h` (ruby-compat/lib/array.ts). */
  to_h: ["fromEntries"],
  to_s: ["toString", "String"],
  /** `Object#to_json` with ActiveSupport loaded is `ActiveSupport::JSON.encode(self, options)`: rails/v8.1.4.1/activesupport/lib/active_support/core_ext/object/json.rb:36-44. */
  to_json: ["encode"],
  tr: ["replace", "replaceAll"],
  unicode_normalize: ["normalize"],
  upcase: ["toUpperCase"],
};

/**
 * The {@link NO_JS_EQUIVALENT} pairs CLAUDE.md's native tables ("Hash calls on
 * a plain object", "Array, String and Enumerable calls on a native value")
 * allow only on an Array or a plain object, keyed by the Ruby name and valued
 * by the Ruby receiver kinds (extract-ruby-api.rb#receiver_kind) that rule the
 * native form out: `self` or a constant (a `Hash` / `Map` subclass, a
 * `Range`), or a proven value of another class. An unproven `local` / `ivar` /
 * `expr` receiver is read as the port's plain value, as enumerable-idioms.ts's
 * `uncreditedKinds` reads it: Ripper cannot tell a ruby-compat `Hash` held in
 * one from a plain object. An unqualified `merge!(x)` records `self`; a bare
 * `vcall` / `fcall` records no kind and is never credited.
 */
const NOT_AN_ARRAY: ReadonlySet<string> = new Set([
  "self",
  "const",
  "class",
  "hash",
  "string",
  "symbol",
  "regexp",
  "numeric",
]);
const NOT_A_HASH: ReadonlySet<string> = new Set([
  "self",
  "const",
  "class",
  "array",
  "string",
  "symbol",
  "regexp",
  "numeric",
]);
export const NATIVE_RECEIVER_KINDS: Record<string, ReadonlySet<string>> = {
  flatten: NOT_AN_ARRAY,
  dup: NOT_AN_ARRAY,
  find_all: NOT_AN_ARRAY,
  "merge!": NOT_A_HASH,
};

/**
 * {@link NO_JS_EQUIVALENT} keyed by the camelCased Ruby name as well. The
 * recorder camelCases a Ruby `ref:` argument that is a plain identifier
 * (`object_id` reaches the artifact as `objectId`, `to_i` as `toI`) while
 * leaving a `?`/`!` one alone, so a snake_case-only lookup silently never fires
 * for the multi-word keys — `object_id`, `to_f`, `to_i`, `to_s`.
 */
const noJsEquivalentByCamelMemo = new WeakMap<Conventions, Map<string, string[]>>();
function noJsEquivalentByCamel(conventions: Conventions): Map<string, string[]> {
  const memo = noJsEquivalentByCamelMemo.get(conventions);
  if (memo !== undefined) return memo;
  const map = new Map(
    Object.entries(NO_JS_EQUIVALENT).map(([rubyRef, tsRefs]) => [
      snakeToCamel(rubyRef, conventions),
      tsRefs,
    ]),
  );
  noJsEquivalentByCamelMemo.set(conventions, map);
  return map;
}

/**
 * {@link RUBY_COMPAT_EXPORTS} keyed by the bare method name as the recorder
 * spells a Ruby `ref:` — `Kernel#Float` reaches the artifact as `float`,
 * `Regexp.escape` as `escape`. The table's own admission rule (a TS name
 * implausible as the port of any other method of that bare name) is what makes
 * dropping the receiver safe here.
 */
const rubyCompatExportByRefMemo = new WeakMap<Conventions, Map<string, string>>();
function rubyCompatExportByRef(conventions: Conventions): Map<string, string> {
  const memo = rubyCompatExportByRefMemo.get(conventions);
  if (memo !== undefined) return memo;
  const map = new Map(
    [...RUBY_COMPAT_EXPORTS].map(([mri, tsExport]) => {
      const name = snakeToCamel(mri.split(/[#.]/)[1], conventions);
      return [name.charAt(0).toLowerCase() + name.slice(1), tsExport];
    }),
  );
  rubyCompatExportByRefMemo.set(conventions, map);
  return map;
}

/**
 * Ruby call chains ONE ruby-compat export stands for, keyed by the chain's
 * outermost callee — the only link the recorder keeps — and valued by the
 * export. `first.class.name` (core_ext/array/conversions.rb:191) records as
 * `ref:name`; `rbObjClassname` (ruby-compat/lib/object.ts) answers the class NAME,
 * not the class, because a JS `number` is the seat for both `Integer` and
 * `Float` and only the value can say which, so `first.constructor.name` would
 * answer `Number` where Ruby answers `Integer`. The key alone would admit any
 * `.name`; the export on the TS side is what narrows it, since `rbObjClassname`
 * cannot be read as the port of any other `name`.
 */
export const RUBY_COMPAT_CHAIN_EXPORTS: Record<string, string> = {
  name: "rbObjClassname",
};

/**
 * A ruby-compat export in the spelling the recorder gives a TS `ref:`: it runs
 * the TS identifier through {@link snakeToCamel} too, whose token renames turn
 * an `rb` prefix into `js` (`rbObjClassname` records as `jsObjClassname`).
 */
function recordedExport(tsExport: string, conventions: Conventions): string {
  return RUBY_COMPAT_RECORDED_NAMES[tsExport] ?? snakeToCamel(tsExport, conventions);
}

/** The bare identifier behind a recorded `ref:` argument, or undefined. */
export function refName(arg: string): string | undefined {
  return arg.startsWith("ref:") ? arg.slice("ref:".length) : undefined;
}

/** Split a `kwargs{…}` body into its top-level `key=value` entries. */
function kwargEntries(descriptor: string, conventions: Conventions): Map<string, string> {
  const entries = new Map<string, string>();
  const body = descriptor.slice("kwargs{".length, -1);
  let depth = 0;
  let start = 0;
  for (let i = 0; i <= body.length; i++) {
    const c = body[i];
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (i === body.length || (c === "," && depth === 0)) {
      const pair = body.slice(start, i);
      const eq = pair.indexOf("=");
      if (eq !== -1) entries.set(snakeToCamel(pair.slice(0, eq), conventions), pair.slice(eq + 1));
      start = i + 1;
    }
  }
  return entries;
}

/**
 * Every (ruby, ts) identifier pair two argument lists differ on: a `ref:`
 * against a `ref:` at the same position, or under the same key of two
 * `kwargs{…}` at the same position.
 *
 * A `to_s` / `to_sym` against any identifier is not one: call-args.ts'
 * `refKeysEqual` already holds the two equal, so the pair only reaches here
 * riding a row some OTHER argument opened (sqlite3_adapter.rb:128-129,
 * `@config.merge(database: @config[:database].to_s, …)`).
 */
export function differingRefPairs(
  rubyArgs: string[],
  tsArgs: string[],
  conventions: Conventions = TRAILS_CONVENTIONS,
): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < Math.max(rubyArgs.length, tsArgs.length); i++) {
    const rubyArg = rubyArgs[i] ?? "";
    const tsArg = tsArgs[i] ?? "";
    if (rubyArg.startsWith("kwargs{") && tsArg.startsWith("kwargs{")) {
      const ts = kwargEntries(tsArg, conventions);
      for (const [key, rubyValue] of kwargEntries(rubyArg, conventions)) {
        pairs.push(...differingRefPairs([rubyValue], [ts.get(key) ?? ""], conventions));
      }
      continue;
    }
    const ref = refName(rubyArg);
    const t = refName(tsArg);
    if (ref === undefined || t === undefined) continue;
    const r = ref.replace(/^@/, "");
    if (r === t || (ref !== r && t === `_${r}`)) continue;
    if (RECEIVER_DROPPING_CONVERSIONS.has(r) && IDENTIFIER_STRING.test(t)) continue;
    pairs.push([r, t]);
  }
  return pairs;
}

/**
 * Is the Ruby name a `this`-typed function — the trails mixin idiom — under
 * either its own spelling or the ivar-underscore one the recorder may have
 * given it (`_view_paths` for `view_paths` at view-paths.ts)? The set is
 * package-wide rather than file-local because a mixin function is called from
 * the file it is assigned into, not the one it is defined in (relation.ts calls
 * timestamp.ts' `touchAttributesWithTime`).
 */
function isThisTypedFunction(
  rubyRef: string,
  thisTypedFunctions?: ReadonlySet<string>,
  conventions: Conventions = TRAILS_CONVENTIONS,
): boolean {
  if (thisTypedFunctions === undefined) return false;
  const camel = snakeToCamel(rubyRef, conventions);
  return thisTypedFunctions.has(camel) || thisTypedFunctions.has(camel.replace(/^_/, ""));
}

/**
 * Classify ONE differing identifier pair. Arm order is load-bearing:
 *
 * - Ruby `self` reaches the artifact already normalized to `this`, so the
 *   receiver arm runs FIRST — `this` is a keyword in both languages, and
 *   reading these rows as unconvergeable would baseline the one class that
 *   converges by rewiring.
 * - Ruby's ivar reflection accessors are read off the RUBY side alone: the TS
 *   counterpart is the field access itself, so its identifier is the ivar's
 *   name and carries no fixed spelling to match on.
 * - A name that is both a reserved word and a conventions rename is
 *   unconvergeable for the stronger reason, so the reserved arm precedes it.
 * - {@link NO_JS_EQUIVALENT} is read with `Object.hasOwn`: a Ruby name like
 *   `constructor` would otherwise pick a value off `Object.prototype`.
 * - The ivar-underscore arm runs only on a bare Ruby name, a method call or a
 *   local, whose `_` spelling is debt. A Ruby ivar keeps its `@` (call-args.ts
 *   records `@direction`), and its `_direction` spelling is the conventions
 *   table's own rename, so it falls through to that arm.
 * - `toS`/`toString` on the TS side alone is Ruby's implicit `to_s` made
 *   explicit, so that arm runs right after {@link NO_JS_EQUIVALENT} — which
 *   already answers `inspect` → `toString` for the stronger reason.
 * - `block` is a TS-side artifact of the block idiom, so that arm reads the TS
 *   spelling — but only against {@link BLOCK_IDIOM_RUBY_REFS}, the cited Ruby
 *   call sites that actually pass a block, so a Ruby parameter that merely
 *   happens to be named `block` stays burndown; `call` is one too, but a bare `ref:call` proves nothing on its
 *   own, so that arm additionally requires the Ruby name to BE a `this`-typed
 *   function — `thisTypedFunctions`, which the caller reads off the TS API
 *   manifest. Without that set the arm never fires and the row stays burndown,
 *   which is the safe direction for a permanent class.
 * - `rubyMethodToTsIgnoringSkip` answers every spelling the conventions table
 *   sanctions (`primary_class?` → `isPrimaryClass` / `primaryClass`); the
 *   leading-underscore ivar form is what it adds on top.
 */
export function classifyPair(
  rubyRef: string,
  tsRef: string,
  thisTypedFunctions?: ReadonlySet<string>,
  conventions: Conventions = TRAILS_CONVENTIONS,
  site?: string,
): NamingClass {
  if (rubyRef === "self" || rubyRef === "this") return "module-mixin-receiver";
  if (JS_RESERVED_WORDS.has(rubyRef)) return "js-reserved-word";
  if (IVAR_REFLECTION_ACCESSORS.has(rubyRef)) return "ivar-reflection";
  const noJsEquivalent = Object.hasOwn(NO_JS_EQUIVALENT, rubyRef)
    ? NO_JS_EQUIVALENT[rubyRef]
    : noJsEquivalentByCamel(conventions).get(rubyRef);
  if (noJsEquivalent?.includes(tsRef)) return "no-js-equivalent";
  if (site !== undefined && CITED_NO_JS_PAIRS.get(`${rubyRef}/${tsRef}`)?.has(site)) {
    return "no-js-equivalent";
  }
  const rubyCompatExport = rubyCompatExportByRef(conventions).get(rubyRef);
  if (rubyCompatExport !== undefined && recordedExport(rubyCompatExport, conventions) === tsRef) {
    return "no-js-equivalent";
  }
  const chainExport = Object.hasOwn(RUBY_COMPAT_CHAIN_EXPORTS, rubyRef)
    ? RUBY_COMPAT_CHAIN_EXPORTS[rubyRef]
    : undefined;
  if (chainExport !== undefined && recordedExport(chainExport, conventions) === tsRef) {
    return "no-js-equivalent";
  }
  if (
    (rubyRef === "b" && tsRef === "path") ||
    (rubyRef === "part" && tsRef === "from") ||
    (rubyRef === "read" && tsRef === "decode") ||
    (rubyRef === "encode" && tsRef === "file") ||
    (rubyRef === "data" && tsRef === "valueOf") ||
    (rubyRef === "unquote" && tsRef === "tagged") ||
    (rubyRef === "binread" && tsRef === "strNew")
  ) {
    return "encoding-tag";
  }
  if (Object.hasOwn(AWAITED_LOAD_SEATS, rubyRef) && AWAITED_LOAD_SEATS[rubyRef] === tsRef) {
    return "awaited-load";
  }
  if (site !== undefined && AWAITED_MEMO_PEEKS.get(`${rubyRef}/${tsRef}`)?.has(site)) {
    return "awaited-memo-peek";
  }
  if (
    tsRef === "toS" ||
    tsRef === "toString" ||
    (tsRef === "toF" && DURATION_TO_F_RUBY_REFS.has(rubyRef)) ||
    rubyRef === "toS" ||
    rubyRef === "to_s"
  ) {
    return "implicit-to-s";
  }
  if (!rubyRef.startsWith("@") && tsRef === `_${snakeToCamel(rubyRef, conventions)}`)
    return "ivar-underscore";
  if (
    IVAR_METHOD_COLLISION_RUBY_REFS.has(rubyRef) &&
    tsRef === `__${snakeToCamel(rubyRef, conventions)}`
  ) {
    return "ivar-method-collision";
  }
  if (tsRef === "call" && isThisTypedFunction(rubyRef, thisTypedFunctions, conventions)) {
    return "module-mixin-call";
  }
  if (
    (tsRef === "block" || (tsRef === "call" && rubyRef === "instanceExec")) &&
    BLOCK_IDIOM_RUBY_REFS.has(rubyRef)
  ) {
    return "block-idiom";
  }
  const ivar = rubyRef.startsWith("@");
  const bare = ivar ? rubyRef.slice(1) : rubyRef;
  const converted = rubyMethodToTsIgnoringSkip(bare, undefined, conventions);
  const camel = snakeToCamel(bare.replace(/[?!]$/, ""), conventions);
  const allowed = new Set([
    ...(Array.isArray(converted) ? converted : [converted]),
    camel,
    ...(ivar ? [`_${camel}`] : []),
  ]);
  return allowed.has(tsRef) ? "conventions-rename" : "burndown";
}

/**
 * Is the TS identifier the same name as the Ruby one, spelled by a rule the
 * repo already sanctions: the JS builtin doing the same work
 * ({@link NO_JS_EQUIVALENT}), the ruby-compat export that ports it, the
 * conventions table's spelling? call-args.ts reads
 * these as equal, so they never reach the gate as a `naming` row. The cited
 * one-off pairs, and the classes that keep a real difference (reserved words,
 * encoding tags, implicit `to_s`), stay rows.
 *
 * A {@link NATIVE_RECEIVER_KINDS} pair is not equal on a receiver kind that
 * rules out CLAUDE.md's native form, read off the Ruby site
 * (`call:merge!~const`, extract-ruby-api.rb#describe_arg): there the receiver
 * may be a `Hash`, a `Map`, an Enumerable or a `Range`, and the helper stays.
 * Nor is it equal where the TS extractor recorded `~other`: the checker did not
 * prove the port's receiver an Array or a plain object
 * (extract-ts-api.ts#nativeSpellingOnOtherReceiver). A `_` spelling is equal only for a Ruby ivar, passed with its `@`
 * (`@options` / `_options`); a bare `options` is a method call or a local, and
 * its `_options` spelling is debt. Adopted on the operator's request
 * (trails#11208).
 */
export function isEquivalentSpelling(
  rubyRef: string,
  tsRef: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
  receiverKind?: string,
  tsReceiverKind?: string,
): boolean {
  const cls = classifyPair(rubyRef, tsRef, undefined, conventions);
  const restricted = Object.entries(NATIVE_RECEIVER_KINDS).find(
    ([name]) => name === rubyRef || snakeToCamel(name, conventions) === rubyRef,
  );
  if (
    cls === "no-js-equivalent" &&
    restricted !== undefined &&
    NO_JS_EQUIVALENT[restricted[0]].includes(tsRef) &&
    (tsReceiverKind === "other" || receiverKind === undefined || restricted[1].has(receiverKind))
  ) {
    return false;
  }
  return cls === "no-js-equivalent" || cls === "conventions-rename";
}

/**
 * Classify a whole row by its differing pairs: a row is permanent only when
 * EVERY identifier it differs on is, so one convergeable pair keeps the row out
 * of any baseline. No differing `ref:` pair at all is recorder shape → burndown.
 */
export function classifyRow(
  rubyArgs: string[],
  tsArgs: string[],
  thisTypedFunctions?: ReadonlySet<string>,
  conventions: Conventions = TRAILS_CONVENTIONS,
  site?: string,
): NamingClass {
  const seen: NamingClass[] = [];
  for (const [r, t] of differingRefPairs(rubyArgs, tsArgs, conventions)) {
    seen.push(classifyPair(r, t, thisTypedFunctions, conventions, site));
  }
  if (seen.length === 0) return "burndown";
  const permanent = new Set(NAMING_CLASSES.filter((c) => c.permanent).map((c) => c.name));
  return seen.every((c) => permanent.has(c))
    ? seen[0]
    : (seen.find((c) => !permanent.has(c)) as NamingClass);
}
