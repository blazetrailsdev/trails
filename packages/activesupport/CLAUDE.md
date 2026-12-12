# activesupport — Claude guide

Rules that bind only inside `packages/activesupport`. The repo-wide rules are in
the root [CLAUDE.md](../../CLAUDE.md), which keeps every heading below as a
pointer so code citations of the form `CLAUDE.md, "Section title"` resolve.

## `Class#subclasses` is seated on a class's first own write (`Callbacks::ClassMethods#set_callbacks`)

Rails' `DescendantsTracker#descendants`
(`activesupport/lib/active_support/descendants_tracker.rb:107-110`) is
`subclasses.concat(subclasses.flat_map(&:descendants))` over Ruby's native
`Class#subclasses`, so `__update_callbacks`
(`activesupport/lib/active_support/callbacks.rb:688-693`) reaches every subclass
with no registration step. JS keeps no subclass list, and the missing
`inherited` hook (root § "`inherited` is deferred to own-property memo guards")
means nothing can build one at definition time.

A subclass that has never written its own `__callbacks` reads its parent's
through the prototype chain, so it needs no edge. The first own write is where
it starts to diverge, so `setCallbacks` (`activesupport/lib/callbacks.ts`)
registers the class and its superclass chain with
`DescendantsTracker.registerSubclass` there, a call `set_callbacks` does not
make. Without it Rails' `ResetCallbackTest` "reset impacts subclasses" is red.
An extra call has no JSDoc receipt shape, so this section is its receipt.

## Call-time constant resolution (activesupport, actionview, actionpack)

The activesupport inventory for root CLAUDE.md § "Call-time constant
resolution", which also covers the actionview and actionpack namespace objects
shaped the same way.

A seat below is a plain `Owner.Name = Klass` assignment, and the inventory is
of reads that happen **at module-eval time**. A read inside a function or
method body is a plain ES import, correct even inside a cycle, so it is not
listed here and does not need a namespace — see root CLAUDE.md
§ "Call-time constant resolution". `constSet` appears only where the Rails
body calls `const_set`, and a class's qualified Ruby path is a ruby-compat internal, read only to produce a name (root CLAUDE.md
§ "Constant lookup is an import or a registry"), not the seat.

- `activesupport/lib/namespaces.ts`, `actionview/lib/namespaces.ts`,
  `actionpack/lib/namespaces.ts` hold the `ActiveSupport`, `ActionView` and
  `ActionDispatch` namespace objects. Autoloaded and seated there:
  `ActionView.Base` (`action_view.rb:37`; read by `handlers/erb.rb:88`,
  `log_subscriber.rb:59`, `digestor.rb:39`); `ActionDispatch.Request`
  (`action_dispatch.rb:63`; read by `http/headers.rb:55`,
  `content_security_policy.rb:46`, `permissions_policy.rb:42`,
  `middleware/cookies.rb:722`); `ActionController.TestRequest`
  (`action_controller.rb:69-73`; read by `testing/assertions/routing.rb:323`),
  which breaks `assertions/routing.ts -> test-case.ts -> assertions.ts`, whose
  `mod.include(RoutingAssertions)` reads `RoutingAssertions` in TDZ when
  routing.ts is the entry module. Required rather than autoloaded, so seated
  with no `autoload` call: `ActiveSupport.BroadcastLogger` (`active_support.rb:30`,
  read at `logger.rb:21`) and `Attribute.UserProvidedDefault` on the class Rails
  nests it in (`attribute_registration.rb:5`).
- A namespace object is seated on `TopLevel` with `constSet(TopLevel,
"ActiveSupport", ActiveSupport)`, and a nested constant on its owner with
  `constSet(Owner, "Name", Klass)`; there is no full-path `"A::B"` seat, so
  `constantize` walks one segment at a time. A class the generated table names
  needs no seat for its name.
- `TopLevel` in `ruby-compat/lib/object.ts` is Ruby's top-level `Object`,
  for a constant the reading gem does not depend on the defining gem for, or
  `::Rails` itself. The defining gem seats it: `TopLevel.Trails = Trails`
  (`trailties/lib/trails.ts`), `TopLevel.ActionDispatch` /
  `TopLevel.ActionController` (`actionpack/lib/namespaces.ts`), and
  `TopLevel.BCrypt` (`bcrypt/lib/index.ts`; an unseated `BCrypt` is
  `has_secure_password`'s `LoadError` arm, `secure_password.rb:129-134`). A
  reader names it at call time: `TopLevel.Trails!.env` (`engine.rb:591`),
  `new TopLevel.ActionDispatch!.Request(env)` (`shard_selector.rb:56`,
  `database_selector.rb:64`), `TopLevel.ActionController!.Parameters` and
  `TopLevel.ActionDispatch!.Routing.PolymorphicRoutes.HelperMethodBuilder`
  (`routing_url_for.rb:92,109`). A read carries a guard only where Rails has a
  `defined?`: `TopLevel.Trails?.logger` (`deprecation/behaviors.rb:27`,
  `testing/tagged_logging.rb:23`, `log_subscriber.rb:94`) and
  `TopLevel.Trails !== undefined` (`action_controller/log_subscriber.rb:40`).
- `ActionView::RoutingUrlFor#url_for`'s `super` (`routing_url_for.rb:80-136`)
  is a real `super`: the `on_load(:action_controller)` hook (`railtie.rb:109-113`)
  includes UrlFor as a live `Module` whose link is spliced into
  `RoutingUrlFor`'s ancestry, because `include()` flattens a plain-object module
  beneath the class's own methods.

## `active_support/message_pack` is loaded by an awaited step at boot (`SerializerWithFallback`'s `require`)

Rails loads `active_support/message_pack` in line, from two synchronous
methods in each of `messages/serializer_with_fallback.rb` and
`cache/serializer_with_fallback.rb`: `[]` requires it when a `message_pack`
format is asked for (`:9-15`), and `available?` requires it under
`silence_warnings` and a `rescue LoadError` (`:134-140`). Their callers are
synchronous constructors and readers: `Cache::Store#initialize`
(`cache.rb:311`), `Messages::Codec#initialize` (`messages/codec.rb:17`) and
`SerializedCookieJars#serializer`
(`actionpack/lib/action_dispatch/middleware/cookies.rb:582`).

ESM has no synchronous load, and `message-pack.ts` cannot be imported eagerly
because `@blazetrails/msgpack` is an optional peer. This is the shortcoming
[packages/activerecord/CLAUDE.md](../activerecord/CLAUDE.md#an-adapter-file-is-loaded-by-an-awaited-step-connectionadaptersresolves-require)
records for an adapter file, and the answer is the same: **the `require` is
`await TopLevel.ActiveSupport!.loadPath["active_support/message_pack"]()`, run
before the synchronous reader.** As a consequence:

- `get` peeks `ActiveSupport.MessagePack` and raises `LoadError` while it is
  unseated, and `isAvailable` answers whether it is seated. `get`'s
  `@missingRailsCall require` and `isAvailable`'s
  `@missingRailsCall silence_warnings` (the block that wraps its `require`)
  are `PERMANENT`.
- A booted application awaits the load in trailties. `initialize_cache`, the
  first initializer to look a serializer up, makes `available?`'s silenced,
  rescued attempt once for every application (the seated constant is its
  `@available` memo). `dumped?` is synchronous and cannot start the load at
  its first call, so the attempt cannot stay lazy. So a
  MessagePack payload is detected wherever the peer is installed, and makes
  `[]`'s raising load when the cache store names the format.
  `active_support.set_default_message_serializer` and
  `action_dispatch.configure` make the raising load in a
  `config.after_initialize` block, Rails' position (`railtie.rb:165-171`),
  when `active_support.message_serializer` or
  `action_dispatch.cookies_serializer` names it, so a serializer set in
  `config/initializers` is loaded at boot: `finisher_hook` awaits each
  promise an `after_initialize` hook returns, which `run_load_hooks` hands
  back. With the peer absent the
  raising load prints `message_pack.rb:3-10`'s warning and raises.
- Code outside a booted application awaits the load itself, or imports
  `@blazetrails/activesupport/message-pack`.

## A thread-owned lock is owned by the Fiber (`ThreadMonitor`)

Rails' `ThreadMonitor` records `Thread.current` as its owner
(`vendor/rails/v8.1.4.1/activesupport/lib/active_support/concurrency/thread_monitor.rb:28-50`),
and its `@mutex` is owned by the Fiber, as Ruby 3's `Mutex` is. Ruby runs one
flow per Thread, so the Fiber that locks the mutex is the one whose exit
unlocks it. JS can start two flows on one Thread, and `ExecutionWrapper.wrap`
runs each on its own Fiber (story `executor-wrap-concurrent-flows-on-one-thread`).
A Thread owner then shares one count between those Fibers, and the last exit
unlocks the mutex from a Fiber that does not hold it.

**`mon_try_enter`, `mon_enter` and `mon_exit` compare and record
`Fiber.current`.** A Fiber nested under the owner waits for the lock where
MRI's would re-enter. `ThreadError`'s message stays Rails' "current thread not
owner". ruby-compat's `Monitor#enter` is owned by the Fiber as well, as MRI's
is (`vendor/ruby/v3.3.11/ext/monitor/monitor.c:76-85`). Ruled by the operator on 2026-11-04 (trails#9706). Do not converge it back to `Thread`.

## `Isolation::Forking` runs where the process can fork

`isolation.ts` includes `Forking` where `Process.fork` exists and `Subprocess`
elsewhere, as Rails does. `Minitest::Test#run`, which `Isolation#run` calls in the child,
also runs `setup` and `teardown`, so `autorun.ts` runs a suite's `beforeEach`,
`afterEach` and `onTestFinished` in the child and not in the parent, whose
state every later fork would inherit. `Process.fork` needs the worker flags root § "Runtime
facts Node does not expose" names; `vitest.config.ts` sets them under
`ISOLATION_DIST=1`, which loads the framework from `dist/` and so needs a
`pnpm build` first. `NO_FORK=1` forces `Subprocess`. Ruled by the operator on 2026-12-12.

## `Isolation::Subprocess#run_in_isolation`'s child

A runtime fact Node does not expose (root § "Runtime facts Node does not
expose").

Rails' child ends with
`exit!(0)` and answers `Minitest::Result.from(self)`
(`vendor/rails/v8.1.4.1/activesupport/lib/active_support/testing/isolation.rb:83-87`).
A Vitest child hands its result back and lets the runner finish, so
`isolation.ts` calls neither, and dumps the test itself. Both are `PERMANENT`
receipts. Ruled by the operator on 2026-11-01 (trails#9561).

## A name ported on two receivers is exported once from the barrel (`compact_blank`, `to_fs`, `to_xml`)

Ruby tells `Enumerable#compact_blank` and `Hash#compact_blank`
(`vendor/rails/v8.1.4.1/activesupport/lib/active_support/core_ext/enumerable.rb:184-186`,
`:222-224`) apart by receiver. Each ports as a free function at its Rails name
in its own module (`enumerable-utils.ts`, `hash-utils.ts`), and one flat ESM
namespace cannot hold both. The barrel `index.ts` exports at most one of them,
under its Rails name, and never a suffixed alias (`compactBlankObj`,
`toFsArray`). A caller wanting the other imports it from its module's subpath
(`@blazetrails/activesupport/hash-utils`,
`@blazetrails/activesupport/core-ext/array/conversions`), registered as
§ "Call-time constant resolution" and the root `vitest.config.ts` require.

## Minitest members kept in `testing/assertions.ts` carry `PERMANENT` receipts

trails does not port the minitest gem, and `vendor/minitest/` stays out of
`parity:api` (`compareApi: false` in `vendor/sources.ts`). The slice of
Minitest that ported Rails bodies call (`assert`, `assertPredicate`,
`assertIncludes`, `Reportable`, the `Minitest` module) lives in
`lib/testing/assertions.ts`, whose mapped Ruby file,
`active_support/testing/assertions.rb`, does not define those names, so each
carries `@noRailsEquivalent PERMANENT`. A new one is not a new decision. Ruled
by the operator on 2026-08-14 and reaffirmed on 2026-12-01.

## A sync reader peeks at an async memo (`EncryptedConfiguration#options`)

`EncryptedConfiguration#options` is `@options ||= deep_transform(config)`
(`vendor/rails/v8.1.4.1/activesupport/lib/active_support/encrypted_configuration.rb:112-114`),
and `config` reads and decrypts the file (`:85-87`). In trails that read is
async (`EncryptedFile#read`), so `config()` is async, while `options` stays the
sync target of `delegate_missing_to`, as Rails' sync credential readers
(`secret_key_base`, the Active Record encryption keys) require. So `options`
reads the `@config` memo `this._config` that the boot step's awaited
`credentials.config()` fills (`packages/trailties/lib/application.ts`), and
answers `nil` before that. The call-args naming class `awaited-memo-peek`
(`AWAITED_MEMO_PEEKS` in `packages/parity/lib/api-compare/naming-taxonomy.ts`)
admits this one site, which carries `@missingRailsName config — PERMANENT`.
Ruled by the operator on 2026-12-07 (trails#11230).
