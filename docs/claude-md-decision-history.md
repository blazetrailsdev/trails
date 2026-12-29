# CLAUDE.md decision history

The ratified sections of [CLAUDE.md](../CLAUDE.md) and the package files under
`packages/<pkg>/CLAUDE.md` state each decision and its consequences for a
porter. This file keeps what was cut from them in the 2026-10 prune: the
alternatives that were tried, the measurements, and the PRs that settled each
one. Nothing here changes a rule; it explains how the rule was reached. Headings
match the CLAUDE.md section they belong to.

## Override arity (Ruby does not check it; TypeScript does)

The TS2416 error in full:

```text
TS2416: Property 'fetchTypeMetadata' in type 'SchemaStatements' is not
assignable to the same property in base type 'SchemaStatements'.
  Target signature provides too few arguments. Expected 4 or more, but got 1.
```

Every route around it was tried and each one loses more fidelity than it buys:

- **An overload set** compiles, because TypeScript checks the override against
  the WHOLE list, but the only arrangement that type-checks makes
  `PostgreSQLAdapter` publish a 1-argument signature its body never answers.
- **Optional parameters** on the override (`sqlType?: string`) satisfy the
  arity check by declaring parameters Rails declares as required, and force
  `undefined` narrowing into a body that is otherwise line-for-line.
- **Defaults** on the override are worse still: they invent values Rails has no
  counterpart for.
- **Breaking the inheritance edge** (porting the override as a `this`-typed
  module function, or as a class property) does not help: the check follows any
  inheritance path, `override` keyword or not.

## Call-time constant resolution (Ruby autoload → ES imports)

**The "ESM has no equivalent" premise was corrected on 2026-10-22** (RFC 0205,
ruled by the operator). The section had read "Every `import` is eager and
evaluated before the importing module's body, so naming a constant in a method
body still costs a module-eval edge", and the second half does not follow from
the first: an ESM import binding is live and is read when the expression runs,
so a binding named inside a method body is resolved at call time — what
Zeitwerk's autoload buys Rails — and stays correct inside a cycle, because the
method runs after both module bodies finish. Only a read evaluated _while the
module body runs_ (an `extends` clause, a top-level call, a top-level `new`)
can TDZ.

On that premise the namespace read had become the house style for every
cross-module reference, and `rbModConstSet` the seat spelling: **790 seat call
sites in 407 files, up from 15 four weeks earlier**, against **18 `const_set`
sites in the whole vendored Rails tree**. Nothing caught the growth, because an
added call is invisible to both call gates — they flag what Rails does and the
port omits, never the reverse (§ "Before you open the PR"). Measured at the
time of the ruling: **631 of 686 namespace reads were inside a function or
method body**, and of the 55 at module-eval time, 8 were erased TypeScript type
positions and ~35 were `extends Migration.Current` migration fixtures, leaving
fewer than ten genuine framework sites. arel is the proof case: direct imports
put 65 of its 92 modules in one cycle cluster, and 278 of its 287 reads are
still plain imports, `nodes/node.ts`'s `new Nodes.Not(this)` among them.

Two shapes were rejected on the way. Converging the seat onto a plain
`Owner.Name = Klass` assignment and keeping every read going through the
namespace was the operator's first reading of the problem and was rejected as
a relabeling: the 790 calls become 790 assignments, the import graph still says
nothing about where a class comes from, and the reader still cannot tell
("I only want the namespace seating when necessary, I want to lean on ES
imports / exports"). Deriving a class's Ruby path at run time by walking the
namespace objects looked attractive because **all 39 namespace objects across
the 13 `packages/*/src/namespaces.ts` files already carry their own
fully-qualified path in `name`** (`{ name: "Arel::Nodes" }`), so 39 facts would
have replaced 790 registration calls. It was rejected once the reads became
imports: a class reached by a plain import is not seated on a namespace at all,
so there is nothing left to walk. The path comes instead from a table generated
out of `rails-api.json`, which already holds every class's `fqn` and defining
file and is already matched to its TS counterpart by `parity:api` — verified by
CI rather than by hand.

Deferring the subclass edges instead (a slot per `extends` site) looks smaller
and does not work: nothing then loads the subclass modules at all, so their
self-registration never runs. A `globalThis` seat for top-level constants was
rejected because a `declare global` in a published `.d.ts` puts `Trails` and
`ActionDispatch` in every consumer's global scope. The slots that have since
converged onto namespace seats broke these cycles: `base.ts` importing every
`self == Base` reader; `class SingularAssociation` / `CollectionAssociation
extends Association` reaching `reflection.ts`; `class AssociationRelation
extends Relation`; `V8_0 = Current`; the `schema-statements.ts -> join-table.ts
-> model-schema.ts -> connection-handling.ts -> … -> abstract-adapter.ts` chain;
and `query-cache.ts -> connection-pool.ts -> abstract-adapter.ts`. The
`queryTransformers()`, `disablePreparedStatements()`, `lazilyLoadSchemaCache()`
and `asyncQueryExecutor()` seats left their slot for the `ActiveRecord` module
in `active-record.ts`, which holds the Rails default itself.

## A Ruby module is a JS object or a JS class

The `Module` fallback was removed from the rule on 2026-10-22 by the repo
owner: "A ruby module should be a js class, or a js object. no ruby-compat
modules." The section had closed by saying a module whose methods are defined
after it is included "is ported so that its definitions exist before the
include, or is left on a `Module` until its own story settles it" — and the
second clause was doing the work, with 61 `new Module` sites outstanding across
six packages when the clause was struck. ruby-compat's `Module` is a carrier
trails invented, not a shape Ruby has; the remedy for an awkward definition
order is to fix the order. `pnpm parity:modules` held the line, only-shrink
with every mark's destination 0, until the class was deleted (trails#11215);
the gate and its last mark file were retired with it (trails#11223).

## Method visibility is compile-time only

A side table in ruby-compat (`rbModPrivate` / `rbModProtected` recording
`(klass.prototype, mid) → visibility`, read by `basicObjRespondTo` and
`rbFPublicSend`) shipped in #8113 and was removed:

- **Cost on a hot path.** `rbFPublicSend` walked the whole prototype chain a
  second time, with a `WeakMap` lookup per level, before dispatching. Measured
  on the built `ruby-compat` (8-level chain, 2M iterations, best of 5): `rbFSend`
  626 ns/op, `rbFPublicSend` 1,063 ns/op, about 70% over `send`.
  `ActiveModel::AttributeAssignment#_assign_attribute`
  (`attribute_assignment.rb:67-76`) is a `public_send` per mass-assigned
  attribute, so every `new Post({...})` / `update` paid it.
- **Almost nothing used it.** The only production registration was five names on
  `ActionDispatch::Request`.
- **It could not deliver the behaviour.** `topic.title` is a plain property read
  with no caller context, so it cannot raise while `send(:title)` succeeds.
- **Completing it is worse.** Full fidelity means registering every Rails-private
  method at module load and keeping a second source of truth in sync with the TS
  `private` keyword.

## Records are not Proxies (`method_missing`)

#7222 removed `[key: string]: unknown` from `ActiveModel::Model`, which is what
makes `topic.mumbo` a compile-time error. The Proxy cost, measured best-of-5
over 200k iterations on #7208, on every ActiveModel instance:

| trap | operation              | slowdown |
| ---- | ---------------------- | -------- |
| get  | attribute read         | 3.7×     |
| get  | internal `_field` read | 64×      |
| set  | attribute write        | 1.5×     |
| set  | construction           | 1.7×     |

Identity must be the object callers hold, or `errors.base`, `association.owner`,
WeakMap-keyed state and `has_secure_password`'s ivars land on a second object,
so the Proxy would have to be returned from the constructor standing in for
`self`. Tests mirroring the Rails `NoMethodError` arms port the assertions that
do not depend on the hook (e.g. the first four of
`#undefine_attribute_methods undefines alias attribute methods`).

## Ruby Strings are JS string primitives

The carrier that was considered: a ruby-compat class holding the character
data, with `<<` / `concat` / `replace` / `dup` / `freeze` and `toString` /
`valueOf` / `Symbol.toPrimitive`, returned by `Type::String#cast_value` in
place of the primitive. It was rejected:

- **Blast radius.** Every `:string` / `:text` attribute read in activemodel and
  activerecord comes out of that cast, so every one of them would change type.
  A carrier is an object: `a.title === b.title` compares identity and is false
  for equal content, `typeof` is `"object"`, a `Map` / `Set` / object key no
  longer finds the entry stored under the primitive, and every bind, quote and
  serialize arm that turns on `typeof x === "string"` (197 sites in
  `activemodel/lib` and `activerecord/src`, tests excluded) falls through to
  its non-string branch. The same holds for every line of user code that reads
  an attribute, where trails cannot sweep.
- **It still would not be a String.** `title.length`, `title.startsWith(…)`,
  `title[0]` and every other `String.prototype` member would have to be
  re-declared on the carrier or reached through an unwrap at each call site.
- **Cost on the read path.** Measured on Node 24, best of 5 over 2M iterations,
  primitive against a minimal carrier, cast included: `JSON.stringify` 120 →
  235 ns/op (2.0×) and template interpolation 7 → 30 ns/op (4.1×), each paying
  a `toJSON` / `Symbol.toPrimitive` call per value. The cast itself measures
  1.1× only because the benchmark's carrier never escapes; one stored on an
  `Attribute` does, so every string read also allocates.
- **What it would buy** is eight ActiveModel tests.

## Serialization's dual sync/async hash

The rejected alternative, `serializableHash` / `asJson` returning `Promise`
unconditionally the way RFC 0063 made `isValid()` return `Promise<boolean>`,
propagates like this: `asJson` is the recursive dispatcher at
`activesupport/lib/core-ext/object/json.ts:256`, standing in for Ruby's
`as_json` method lookup, with ~19 `asJson` definitions feeding it.
`Array.asJson` recurses per element back through that dispatcher (`:125-137`)
and `Enumerable.asJson` delegates to `Array.asJson` (`:85-89`), so any
collection containing a model goes async. `JSONGemEncoder#jsonify`
(`activesupport/lib/json/encoding.ts:40`, Rails'
`activesupport/lib/active_support/json/encoding.rb`) recurses through `asJson`
for every nested node, so the encoder goes async; `Encoding#encode`
(`encoding.ts:19`) and its call sites follow, and `to_json` returns a Promise
where Rails' returns a String
(`activesupport/lib/active_support/core_ext/object/json.rb:35-43`). It does not
even buy the simplification: `jsonify` would still need a synchronous path for
the `JSON.stringify` case, so the same sync/async split survives, relocated out
of one contained Proxy and duplicated across every `asJson` definition.

On the `JSON.stringify` path, trails' `toJSON`
(`activesupport/lib/core-ext/object/json.ts:47-60`, the port of
`ActiveSupport::ToJsonWithActiveSupportEncoder#to_json`) returns
`this.asJson()` from inside the synchronous call with only the property key, so
there is no `include:` to load and nothing to await. It is a fixable coupling,
not a wall.

## `Relation` is evaluated by an async query

`Relation#toSql` is read from sync paths that have nothing to do with
construction: the relation `==` (`other.toSql() === this.toSql()`) and the
query-cache key (`computeCacheKey`). Rails' `to_sql`'s two arms are the
`eager_loading?` arm through `apply_join_dependency` and the other through
`model.with_connection { |conn| conn.unprepared_statement { conn.to_sql(arel) } }`.

The operator ruled on 2026-12-28 that `loadAsync` stays synchronous and
`FutureResult` stays thenable. The alternative was an `async` `loadAsync`, whose
disabled arm is Rails' `return load`. It changes the return type at about 40 call
sites, and it does not remove the in-flight handle: `load` on a scheduled
relation clears `_futureResult` before its first await, so without the handle a
second concurrent `load` returns before the records are set.

The shared load on a collection association was ratified the same day. Removing
it fails five trails tests on concurrent loads and on a replace that lands during
a load.

## Schema reflection peeks at a warm cache

The alternatives each lose more than they buy:

- **Making every reader async** propagates through `columns_hash`,
  `attribute_types`, `type_for_attribute`, Arel type-casting and
  `Relation#to_sql`, which are synchronous Rails-facing API, the same cascade
  the serialization section rejects for `as_json`.
- **Blocking on the query** is not available: JS has no synchronous await.
- **Answering a cold column read with an empty column set** makes a cold model
  silently attribute-less where Rails would have reflected it.

The `permanent_connection_checkout = :disallowed` flag was armed by #7781.
Rails' `active_record.define_attribute_methods` initializer is taken only under
the guard at `railtie.rb:172`
(`!check_schema_cache_dump_version && app.config.eager_load && !Rails.env.local?`);
trails' boot-time warm ignores the `eager_load` / `check_schema_cache_dump_version`
arms because in trails first touch IS a cold `new` in every env.

This section once refused to ratify the synchronous lease behind a peek, and the
receipts on `withConnectionSync` and `acquireConnectionSync` waited for the
callers to go async. The operator ruled on 2026-12-28 that the leases stay,
because `arel`, `toSql`, the sanitizers and `loadAsync` keep their synchronous
signatures. The monitor in `SchemaReflection#cache` and the late unique-index
check in `in_batches` were ratified the same day.

## The adapter lock defaults to a monitor, not `NullLock`

The alternatives were tried:

- **Porting `self.lock_thread = nil` verbatim** reds all three tests named in
  `abstract-adapter-null-lock-breaks-concurrent-async-statements`.
- **An adapter-local statement queue** (SQLite's former statement lock, since
  retired onto `withRawConnection`) does not cover it: it wrapped only
  `performQuery`, not `withRawConnection`'s `connectBang` (three concurrent
  opens) nor the post-`rawExecute` `_lastInsertRowid` read, and it existed on
  one adapter only.
- **Leasing per flow** can key on an async-context scope opened at
  `with_connection`, which tells apart flows that enter the lease separately.
  It cannot tell apart sibling promises started under one open lease (a
  transaction, a sticky lease, a pinned connection), because nothing fires when
  a promise is created. Those siblings still share one adapter, so the lock
  stays a monitor. The design and its measurements are in
  [docs/infrastructure/per-flow-connection-lease.md](infrastructure/per-flow-connection-lease.md),
  which the operator accepted on 2026-12-28.

## `inherited` is deferred to own-property memo guards

The alternatives lose:

- **A lazy reset at the child's first schema read** would clobber memos written
  to the child before that read (`applyColumnsHash`, attribute declarations),
  which Rails' definition-time reset runs ahead of by construction.
- **A decorator or explicit registration step** on every model (`@model class
Post`, `Post.register()`) would fire at the right moment, but it is invented
  surface imposed at a Rails-facing API on every trails user.

## A create path awaits its block before saving

The alternatives lose:

- **Passing the block straight through**, as Rails does, is the race the section
  describes: the block's query can land after the INSERT, and its writes after
  the record is persisted.
- **Awaiting inside the build** would make `new` / `build` async, and a JS
  constructor cannot await.

## Thor commands register through an explicit `methodAdded`

The alternatives lose:

- **Scanning the prototype** at first `commands` read cannot interleave with
  `desc`: every method exists before any `static {}` runs, so the pending
  `@usage` / `@desc` would attach to the wrong method, and `Thor::Group`'s
  definition order (`group.rb:263-266`) and `invoke_from_option`'s
  declaration-point command would be lost.
- **`desc(name, usage, description)`**, naming the command, changes a
  Rails-facing arity, and `desc for:` already means "amend an existing command".
- **A decorator per command** (`@desc("zoo", "zoo around") zoo() {}`) replaces
  Thor's DSL with one no Rails generator body is written in.
- **Treating an unregistered public method as an implicit non-command** leaves
  nothing to tell a forgotten command from a helper.
- **A registration step per class** (`MyScript.register()`) for `inherited` is
  invented surface on every Thor class.

## Thor dispatch is async

The alternatives lose:

- **Keeping the synchronous `fs` path** breaks the website's generators, which
  run over an in-memory fs reachable only through the async adapter.
- **A synchronous stdin read** blocks the event loop under a running `run`, and
  no browser adapter can serve one.
- **A synchronous `invoke_all` that drops the promises** runs a generator's
  steps interleaved, and loses each step's exception.

## `ActiveRecord::Promise` is the native promise

A complete port was written, reviewed twice, and dropped on the maintainer's
decision (trails#8342, 2026-10-01). The reasons:

- **`value` cannot be ported.** It blocks until the query completes, and JS has
  no synchronous await. What is left of the class is `then`, `pending?` and
  `inspect` over a value only an `await` can reach.
- **JS unwraps it.** `FutureResult#then` (`future-result.ts`) is a native
  thenable, so a JS promise resolving to a `FutureResult` unwraps it. And an
  `async function` unwraps any thenable it returns, so `pluck`, `pick` and
  `calculate` cannot hand back a promise object of their own.
- **There is nothing to tell apart.** In Rails `pluck` answers an Array and
  `async_pluck` a Promise. In trails both are awaited, so
  `@async ? Promise::Complete.new(result) : result` has one arm.

The `Promise::Complete` sites in Rails: `calculate`'s `none` arms
(`relation/calculations.rb:224,227`), `pluck` (`:299,308`), `pick` (`:360`) and
`ids` (`:387`) on a loaded relation, `StatementCache#execute`'s
`Promise::Complete.new([])` (`statement_cache.rb:159`), and `FutureResult#then`
(`future_result.rb:22,82`).

## An action's name is its method's name

trails#8573 briefly made `action_name` the Rails (underscored) spelling and
mapped it to the method; the operator reversed it. The reasoning: an
application names its own methods and should not have to name them in a
spelling they do not have, and two spellings for one action with a conversion
between them somewhere was the alternative.

## A record is built with `new Klass` only

A static `new` beside the constructor was tried on trails#8659 and rejected by
the operator. Both variants were built on that PR: one where the bare `new`
skipped the abstract check and the STI dispatch, and one where the constructor
re-entered the static method through a marker and ran twice.

## Trilogy is out of scope

Decided by the operator on trails#8579 (2026-10-06); the
`activerecord-port-trilogy-adapter` story is closed, not blocked.

## An adapter file is loaded by an awaited step

Ratified by the operator on 2026-10-08. Three alternatives were measured
first. An async `resolve` makes `adapter_class` a promise under its synchronous
readers (`quoted_table_name`, `quoted_primary_key`, `disallow_raw_sql!`).
Importing every built-in adapter eagerly fails for an application that installs
one driver, since `postgresql-adapter.ts` imports `pg` and `mysql2-adapter.ts`
imports `mysql2/promise`. Moving each driver import into the adapter's
`connect` would make the built-ins importable but leaves a third-party adapter
registered by path unloadable, and drops `resolve`'s two `LoadError` arms.

## Ruby idioms that do not translate literally: Hash calls on a plain object

RFC 0129 put the hash helpers (`hasKey`, `hashDelete`, `mergeBang`, `eachPair`,
`hashAref`, `hashAset`) on every option-hash site on purpose. `key?` and
`has_key?` had sat in `NO_JS_CALL_FORM`, because `in` was "a shape the gate
cannot tell from a dropped guard", and a helper call gave the call gate a
callee to see. RFC 0190 § "What the helpers are" (tasks repo,
`rfcs/0190-native-js-hash-forms/README.md`) measured that on 2026-10-10 at
trails `ddd629745a`: lines calling each helper name in `packages/*/src/**/*.ts`
with `hash.ts` excluded, which came to about 336 helper call sites in source
once member calls on ported classes were taken out.

The operator ruled on 2026-10-10: "I don't want things to use hash or
hashwithindifferentaccess unless specific features are necessary." RFC 0190
then taught the TS extractor to mark each native form (`@in`, `@delete`,
`@assign`, `@spread`, `@entries`) with its receiver's name, and the comparator
to credit the Ruby call only where the body carries the form on the receiver
Rails names. That receiver match is what an exemption could not give: a dropped
`options.key?(:public)` still flags.

Putting the names in `NO_JS_CALL_FORM` was rejected for that reason. A native
form for `fetch` was rejected because `h.k ?? d` replaces a stored `nil`.
`in` for every key was rejected because it walks the prototype chain, which is
why a computed key is `Object.hasOwn`. By the same count, 76 of the 94
`hashDelete` call lines use the removed value and 18 are a bare statement, so
the helper stays there, and the RFC reports that residual instead of promising
zero helper calls.

## Ruby idioms that do not translate literally: a Ruby Symbol is a JS string

The colon form dates from 2026-08-03 (trails#6004), the port of
`I18n::Backend::Base#localize`. Its `Symbol === format` arm looks the format up,
and its String arm uses the format as it is, so the port needed a way to tell
the two apart. The same file already spelled the Symbols of `default` and
`resolve` as JS symbols. trails#6004 chose `":short"` over that for three
reasons: a Rails dev does not read a JS `Symbol` as a Ruby one, no other package
used one, and the colon is how the value already renders through `inspect`. JS
symbols were kept for private keys and brands.

The values considered were literals in source code. Text that a user typed was
not. A string can hold any text, so a colon test on data reads `":)"` or
`":admin"` as a Symbol, and no pattern for the name mends that: `:admin` is a
valid Symbol name and also a valid title. The fault was fixed one call site at a
time: `update_all` dropped a leading colon from the value it stored
(trails#7085), and `toS` dropped one from data (trails#11416). The cause stayed.
The audit for RFC 0466 (2026-12-27) found it also in Builder's markup, Active Job
arguments, YAML, request parameters, `to_xml` and `redirect_to`.

The operator ruled on 2026-12-27 that in a data position a Ruby Symbol is
`Symbol.for("name")` and a string is always a String. trails#11959 put the rule
in CLAUDE.md with Builder as its first port. Two package rules were replaced:
msgpack's of 2026-11-16 (a `:`-prefixed string packs as a Symbol) and hashie's of
2026-12-17 (a Symbol key keeps its colon).

Two things did not change. The colon form stays in code-only positions, where a
developer writes the value and `beforeAction(":requireLogin")` cannot be user
text. RFC 0149's option hash keys stay bare camelCase, and `symbolizeKeys` still
answers `":name"` keys for the cases that RFC lists.

The alternatives were rejected in RFC 0466 (tasks repo,
`rfcs/0466-ruby-symbols-in-data-positions/README.md`). `Symbol.for` for every
Ruby Symbol changes almost every line of an app, and a misspelled option value
would type-check. The closest alternative was a JS symbol wherever Ruby tells the
types apart, which needs no line between code and data. It touches about 12,650
literals in 1,535 files and makes common calls such as `beforeAction` and
`includes` longer, so code-only positions keep the colon. An interned `Sym` object needs a registry of ours, and
`structuredClone` turns it into a plain object without an error. Dropping the
Symbol arm would leave a job argument or a YAML value unable to be a Symbol.

## A translation lookup is synchronous; the load is an awaited step

Ratified by the operator on 2026-10-21, after `i18n-backend-cache`
(RFC 0193) was filed to port `I18n::Backend::Cache` and twice failed to find a
shape.

The blocker is that `I18n.translate` is synchronous in Ruby while every
`ActiveSupport::Cache` store's `read` / `write` is async
(`packages/activesupport/lib/cache/store.ts:250`, `:352`), so `Cache#_fetch`
(`vendor/i18n/v1.14.8/lib/i18n/backend/cache.rb:93-99`) has no port that keeps
both halves.

**Prewarm and peek was ruled out on 2026-10-20.** The design seated an
in-process copy of the store's `i18n/<namespace>/` entries behind an awaited
warm, answered `_fetch`'s `read` from the copy, and started the store `write`
without awaiting it. Two differences from Rails were accepted in the story and
rejected by the owner: an entry another process wrote after the warm is not
seen, and a failed store write cannot reach the `translate` caller. It is also
the invented lazy machinery the owner has pushed back on elsewhere.

**An async `translate` was measured and rejected on 2026-10-21.** The call
sites are what this command lists, run from the repo root:

```bash
grep -rnE 'I18n\.(translate|localize|t|l)\(' packages/*/src --include='*.ts' \
  | grep -v '\.test\.ts:' | grep -v '^packages/i18n/'
```

30 sites in 17 files across actionpack (1), actionview (12), activemodel (6),
activerecord (1) and activesupport (10). The reviewer of trails#9180 got 30
from an independent pattern; an earlier hand-built count said 31 because
`html-safe-translation.ts:28` carries `Parameters<typeof I18n.translate>[1]`,
a type reference and not a call. The trailing `\(` is what excludes it.

Every member those sites sit in is synchronous. Two are constructors
(`activemodel/validations.ts:339`, `activerecord/validations.ts:29`), which
cannot await at all; two more are getters (`Error#message`, `#full_message`).
So the change would not make i18n async; it would make ActiveModel's error
messages and ActiveSupport's string helpers async, where Rails returns a
String. packages/activemodel/CLAUDE.md § "Serialization's dual sync/async hash" had already refused
that trade in the same direction for `as_json`.

The member count is deliberately not stated as a number in the ratified
section: resolving a call's enclosing member by text is a heuristic — it reads
a nested call such as `assertValidKeys(...)` as a declaration unless the
pattern excludes it — so a hardcoded count is a figure a reader cannot check
from the section. The command above is checkable, and the claim that carries
the ruling is that every one of those members is synchronous.

**A dual-shape return was rejected as impossible, not merely costly.**
`thenableHash` works because a Hash can be a Proxy; a Proxy cannot be a string
primitive, so a thenable translation breaks `` `Name ${error.message}` `` and
`error.message.length`.

What made the sync answer cheap is that trails had already put the asynchrony
at the load: `setLoadPath`, `reloadBang` and `eagerLoadBang` are async
(`packages/i18n/lib/i18n.ts:127`, `:139`, `:144`), converged there by
`i18n-async-reload-chain` and `i18n-backend-async-read-path` under RFC 0074,
against Ruby's lazy `init_translations unless initialized?` inside
`Backend::Simple#lookup`
(`vendor/i18n/v1.14.8/lib/i18n/backend/simple.rb:93-94`). i18n reports 100% on
methods, files, inheritance, arity and params and 307/307 tests on that split.

Settled by trails#9180, which also records why the parked
`translate caching backend` test keeps an empty body: the Rails body names
`I18n::Backend::Cache`, so a kept body would not type-check.

## Constant lookup and the autoloader: two reversals

The operator reversed two rulings on 2026-10-30, in RFC 0213.

- **"Constant lookup is an import or a registry" (2026-10-28).** It kept
  `constantize` out of Rails bodies in favour of `registerX` read sides. That
  cannot do what `constantize` does: trails#9466 gave each `registerX` a
  name → class map and had to park three `reflection_test.rb` tests, because a
  model registry finds no non-model constant and reaches no `const_missing`.
  Lookup now walks the namespaces; an import is still right for a known name.
- **The former no-autoloader ruling.** Its premise was that Zeitwerk is not vendored,
  so a port would have no Ruby source to mirror. Vendoring v2.7.2, the version
  Rails 8.0.2 locked (2.8.1 at `vendor/rails/v8.1.4.1/Gemfile.lock:676`), removes that, and
  only `Module#autoload` lacks a JS form. The application scan in
  `packages/trailties/lib/application/finisher.ts` was an invented loader with
  no file contract and no reload.

## A class's own method reaches an included module with `rbCallSuper`

docs/porting/modules.md § "A module's `initialize` is inlined into the constructor", under
"A module included by an open set of classes binds `super` at include time".
trails#11008 took `ActiveModel::SecurePassword::InstanceMethodsOnActivation`
off the ruby-compat `Module` carrier. The carrier had sat in the prototype
chain above the model, so a model's `set password(v) { ...; super.password = v }`
(`vendor/rails/v8.1.4.1/activemodel/test/models/user.rb:19-23`) reached the
module's writer. Without it JS `super.password = v` finds no setter and writes
an own property: the digest is never set and nothing raises.

Considered:

- **Inline the module body in the model**, the rule for a closed set of
  framework includers. The includers are every application model, and the
  ActiveModel test `User` would have run a copy of the writer in place of the
  library's.
- **Read the displaced module with `displacedIncludedMembers`** and apply its
  accessor to `this`. A diagnostic used as a dispatch mechanism, flagged in
  review as an invented shape.
- **Keep `InstanceMethodsOnActivation` on the carrier.** Leaves the carrier
  RFC 0266 is deleting.
- **Seat the module's method beneath the class's own at `include()`**, so the
  class writes `rbCallSuper(this, own, ...)`. Chosen by the operator on
  2026-12-02: it is the include-time binding the section already ratifies,
  extended from a copied method to a displaced one.

A plain JS `super.foo()` over such a module still skips it silently at run
time. The operator chose a lint rule to make it loud (2026-12-03):
`blazetrails/no-super-over-seated-member` reports `super.<name>` in a class
that seats `<name>` through `hasSecurePassword` (either spelling, in the
static block or on the class by name) or `include(K, X)` with `X` an object
literal in scope, and names `rbCallSuper`. An imported module is not resolved. A runtime trap on the superclass and a type-level error were the
alternatives.

## Methods defined on a module after the include (RFC 0266)

RFC 0266 found sites where a member is defined on a module after a class
includes it, beyond the route set and ActionText ones already ratified. The
operator ruled on 2026-12-03:

- **One owner** (question 1): option A, one rule for every site, over ruling
  each site separately. A module with one owner, created and included by one class and
  included by no other, writes later members through to that class's prototype, with
  `super` seated by `rbSeatSuper`.
- **Many includers** (question 2): option B, fix the set before the include
  and record a later `Renderers.add` / `register_detail` / Mime registration /
  `format_version=` as a permanent limit, over widening the includer list
  (option A). For `GeneratedRelationMethods`, option C: stop generating and
  answer through the Relation Proxy's miss path, measured by
  `scripts/bench/activerecord-relation-delegation.mts` (trails#11000) at about
  1.7 µs per delegated call, about 0.12% of a `/feed` request.

## Reopenable modules replace the per-module includer lists (RFC 0275)

On 2026-12-04 the operator adopted RFC 0275's opt-in rule (question 1,
option A). It replaced the dated includer-list paragraphs in "A Ruby module is
a JS object or a JS class": `RoutesHelpers.with` (2026-10-29), its widening to
`NamedRouteCollection`'s helper modules and `MountedHelpers` (2026-11-10), to
ActionText's reopen of `FormHelper` / `FormBuilder` (2026-11-17), and the
one-off for rails_autolink's reopen of `TextHelper` (2026-12-04). Each site had
its own `_includers` set and loop, and they drifted: the `FormHelper` hook
recorded a re-including subclass, so its write-through could shadow a
superclass override. The same day the operator marked
`AbstractController::Collector` reopenable, reversing RFC 0266 question 2's
fixed set for that one site (`respond_to_test.rb:334-337`). The route set keeps
its list for `clear!`'s removal and the `supportsPath` split, which the generic
record does not cover.

## importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`): one process or two

Whether `trails server` starts Vite was ruled three times.

- **2026-11-13** (RFC 0235, trails#10053): never. `trails server` had run the
  Rack app inside Vite through `trailsPlugin`. The ruling moved it to rackup's
  Node handler with Vite in a process of its own, because that is the
  vite_rails topology and the faithful port: a Rails developer finds `bin/dev`,
  `Procfile.dev` and `DevServerProxy` where they expect them. trails#10406
  implemented it and left `trailsPlugin` and `server/dev-server.ts` as
  `@internal` test infrastructure.
- **2026-12-10** (RFC 0286, open question 1, option (a), trails#11337): yes,
  in process, with no `bin/dev` or `Procfile.dev` generated. Node's `import()`
  keeps application modules out of Vite's graph, so the plugin loads them
  through Vite's module runner instead, which gives one process and one
  origin, reloads driven by `hotUpdate`, and the same plugin for the build
  targets. The spike RFC 0286 required first had failed no gating point. The
  options passed over were (b) the plugin for `vite build` only, and (c) no
  change.
- **2026-12-11**, amending that: server mode is a second supported topology,
  and the two-process one stays the default. The ruling was recorded without
  reasons. The RFC's own case for leaving the development server as it was
  names these: it is the faithful port, development and production load code
  the same way, and booting does not depend on Vite's Environment API. An
  application that wants one process opts in, and
  `scripts/generated-app-smoke.sh` boots both. trails#11404 added `trails new --dev-server=in-process`.

The plugin has its own package (open question 4). `@blazetrails/vite-trails`
is the `vite_rails` port and would have carried it as extra surface, and a
`@blazetrails/trailties/vite` subpath would put `vite` one import away from a
production boot. It was named `@blazetrails/vite-server-trails` on 2026-12-10
and renamed `@blazetrails/vite-plugin-trails` on 2026-12-11 (trails#11384),
after Vite's convention for a Vite-only plugin; with server mode opt-in, its
always-on part is the import graph, which "server" no longer describes.

## Ruling dates

When the operator ratified each rule of the root CLAUDE.md, and the PR where there is one. They were cut from the rules themselves so that the rules read as instruction only. Each entry names the section and, where the section holds several rulings, the rule.

- **Fidelity is the job**: 2026-11-18.
- **Ruby idioms that do not translate literally**:
  - Native first (RFC 0194): 2026-10-19.
  - An optional positional before trailing options or a block: 2026-10-20.
  - A Ruby Symbol in a data position is `Symbol.for("name")`: 2026-12-27 (trails#11959, RFC 0466).
- **Workflow**:
  - The tooling and site trees stay out of `no-freeform-comments`: 2026-12-28.
- **A Ruby module is a JS object or a JS class**:
  - A Ruby module is a JS object or a JS class: 2026-10-22.
  - A reopenable module: 2026-12-04.
- **A module's `initialize` is inlined into the constructor (`@inlinedFrom`)**:
  - A module installed at run time is inlined behind a guard: 2026-10-19.
  - A segment is tagged where no framework class includes the module: 2026-11-18.
  - A module included by an open set of classes binds `super` at include time: 2026-10-20.
  - The copy seats the module's method beneath the class's own (`rbCallSuper`): 2026-12-02 (trails#11008).
- **A `?` or `_` in a name (RFC 0208)**:
  - snake_case in a declaration name: 2026-12-08.
  - The section as a whole: 2026-10-26.
- **Override signature on the static side**: 2026-11-16 (trails#10171).
- **Every promise has an owner; async `initialize` is an awaited `static new` (RFC 0234)**:
  - An `initialize` async on only some engines answers `T | Promise<T>`: 2026-11-22.
  - The section as a whole and its `parity:promises` gate: 2026-11-12 (RFC 0234).
- **A block that may return a promise is checked inline (`instanceof Promise`)**: 2026-12-28.
- **Method visibility is compile-time only (`Module#private`, `basic_obj_respond_to`'s `pub`)**: trails#8750.
  - A route constraint named after a private `Request` method is kept: 2026-12-28.
- **A String has no encoding tag either**: 2026-10-21.
- **A Ruby `::Date` value is a `Temporal.PlainDate` (`Date.parse`, `Date.today`, `to_date`)**: 2026-12-28.
- **Runtime facts Node does not expose**:
  - Cumulative GC time: 2026-12-01.
  - A regex match timeout: 2026-12-04.
  - Ruby's parser warnings: 2026-12-04.
  - A `self.new` that answers `nil` or `false`: 2026-10-14.
  - `eval` of generated Ruby: 2026-11-11.
  - A Marshal blob written by Ruby: 2026-11-19.
  - A constant's source location: 2026-12-14.
  - A JS thread blocked in a synchronous engine call: 2026-11-23.
  - The VM's arity check: 2026-11-23.
  - `sqlite3_interrupt` on a binding that does not expose it: 2026-11-27.
  - A user-defined function on a binding that cannot register one: 2026-11-27.
  - Turning DQS off on bun:sqlite: 2026-11-29.
- **A class and a method of one name are a callable class (`ChunkyPNG.Dimension`)**: 2026-12-08 (trails#11275).
- **RubyGems is not ported (`Gem::Deprecate`)**: 2026-11-12 (trails#10021).
- **Core extensions are not installed on native prototypes (`config.active_support.bare`)**: 2026-11-09.
- **A framework's load hooks have run by the end of boot (`ActiveSupport.on_load`)**: 2026-12-13 (trails#11389).
- **Ruby pattern matching has no port (`assert_pattern`, `deconstruct_keys`)**: 2026-10-21.
- **A dispatch by name is spelled directly (`send`, `public_send`)**: 2026-10-20.
- **A private generator may stand in for a block (`find_routes`, `match_route`)**:
  - Only a private or `@internal` method may be a generator: trails#9053.
  - The builder gem's blocks are plain trailing functions: 2026-10-22.
- **A revived object copies a constructed instance (`init_with` / `marshal_load`'s `initialize`)**: 2026-10-16.
- **importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)**:
  - `stimulus:install` appends `import "~/controllers"`: 2026-11-18.
  - Vite covers CSS as it covers JavaScript: 2026-11-20.
  - The section as a whole: 2026-11-13.
  - The development topology and the `vite-plugin-trails` boundary: 2026-12-10, amended 2026-12-11 (RFC 0286).
- **racc's grammar compiler is not ported (`bin/racc`, `Racc::Grammar`)**: 2026-11-23.
- **Rails API-doc tooling is not ported (`Rails::API::Task`, `RDoc::Generator::API`)**: 2026-11-19.
- **An adapter file is loaded by an awaited step (`ConnectionAdapters.resolve`'s `require`)**: 2026-11-24 (trails#10721).
- **A `direct` block may be async (`CustomUrlHelper#call`)**:
  - An async `resolve` block raises: 2026-12-28. The alternative was for
    `polymorphicPath`, `linkTo` and `redirectTo` to answer a promise.
- **A template's bare names (`method_missing`, constant lookup)**: 2026-12-28.
- **A camelCase tag name is written in kebab-case (`TagBuilder#method_missing`)**: 2026-12-28.
