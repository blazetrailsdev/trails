# flipper — Claude guide

Rules that bind only inside `packages/flipper`. The repo-wide rules, the fidelity
standard and the pre-PR checklist are in the root [CLAUDE.md](../../CLAUDE.md).
The scope below is the Non-goals section of RFC `0407-flipper-gem-port`.

## The root entry loads no optional peer

Upstream publishes 12 gems from one `lib/flipper`, so that an app installs only
the client libraries it needs. Here they are one package: it requires
`ruby-compat`, `date` and `rack`, and every other `@blazetrails` package is an
optional peer. A file that imports an optional peer is reached by its own
subpath (`@blazetrails/flipper/adapters/active-record`), never from
`lib/flipper.ts`. `test/optional-peers.trails.test.ts` checks this. The one exception is
`registerRailtie(() => import("./engine.js"))`, Ruby's `require "flipper/engine" if
defined?(Rails)`: only a booting trails app runs it.

`Configuration#statsd=` requires the subscriber file, which needs activesupport. So it is
`await config.setStatsd(client)`, and it requires the file by its path in this package,
not through an `import()` a bundler would follow. In a bundle, import
`@blazetrails/flipper/instrumentation/statsd` and set `StatsdSubscriber.client`.

## An expression needs the root entry (`TopLevel.Flipper`)

`expression.rb` requires `expressions/*.rb` itself. In trails the `Expressions`
namespace is a static of `Flipper`, and `Expression` and `Builder` read it through
`TopLevel.Flipper` when called, because an import would close a cycle through
`include(Constant, Builder)`. So `@blazetrails/flipper/expression.js` is not usable
alone: import `@blazetrails/flipper` before you build an expression.

## Checking a flag is async (`Instrumenters`)

Every method that reads or writes an adapter returns a promise, and an
instrumenter wraps those calls. So `Memory#instrument` and `Noop.instrument` are
async: `Memory` awaits its block inside the `rescue` and `ensure`, and records the
event when the block settles.

## `Feature#inspect` leaves out the state

Upstream's `inspect` reads the state and the enabled gates from the adapter. That
read is async here and `inspect` is not, so it shows the name and the adapter only.

## `Feature#expression` reads the adapter once

Upstream calls `expression_value` twice, as the condition and as the argument to
`Expression.build`. An `await` separates the two calls here, so a disable between
them would hand `build` a `nil`, which raises. The port reads the value once.

## Features under evaluation follow the async call chain (`FeatureEnabled`)

Upstream keeps the set that breaks a cycle of `FeatureEnabled` expressions on
`Thread.current`. One trails `Thread` can have several checks in flight, and
they would see each other's entries. So each call runs in `Thread.forkLocal` and
sets a copy of its caller's set there, the rule in
[docs/porting/promises.md](../../docs/porting/promises.md#a-thread-local-block-stack-forks-per-async-block-isolatedexecutionstatefork).

`Strict.adding` and `Strict.withSyncMode` do the same: a check in another chain
stays strict while one feature is added. `ActorLimit.withSyncMode` does it too.

## `Sync` is built with an awaited `new`

`Sync#initialize` syncs once before it returns. So it is `await Sync.new(local, remote)`,
the rule in
[docs/porting/promises.md](../../docs/porting/promises.md#every-promise-has-an-owner-async-initialize-is-an-awaited-static-new-rfc-0234).
A `config.adapter` block is synchronous: build the adapter first and return it from
the block.

`IntervalSynchronizer` starts `@last_sync_at` at 0 in Ruby, where the monotonic clock
counts from boot, so the first call always syncs. In JS it counts from the start of the
process, so the port starts one interval before 0.

## A read in flight does not refill the memo (`Memoizable`)

In Ruby nothing runs between an adapter read and the write to `cache`. Here a flag
can change while the read is awaited, and the old value would stay memoized. So
each expiry counts up `_expirations`, and a read stores its value only if the
count has not moved since it started.

## The adapters, features and the DSL need the root entry (`TopLevel.Flipper`)

`adapter.rb` requires `exporter`, `feature` and the synchronizer, which lead back
to it. So `Adapter` reads `Exporter`, `Feature`, `Adapters::Sync::Synchronizer` and
`isReservedKey` through `TopLevel.Flipper` when called: import
`@blazetrails/flipper` before you use an adapter. `Feature`, `DSL` and
`Configuration` read `Flipper` the same way.

## `method_missing` definers in this package

`Types::Actor` answers `respond_to?` itself and forwards a missed name to the
wrapped actor only when that actor answers it. A name `Kernel` defines
(`KERNEL_METHODS`, `then` among them) is never forwarded, so awaiting a wrapped
actor does not call the actor's `then`. An actor may answer `flipperId` as a
reader (`Flipper::Actor`) or a method (`Identifier`); `Types::Actor` takes both.

`Adapters::Memoizable` forwards every missed name to its adapter through
`methodMissingPrototype`, which keeps `then` silent.

`Flipper` itself answers the camelCase spelling of each configured name
(`cross_app` is `Flipper.crossApp`), and the name keeps its Ruby spelling everywhere
else: `Flipper.named("cross_app")`, `envKey`, the environment variables. A name whose
camelCase spelling `Flipper` already answers is rejected, JS built-ins (`name`, `then`)
included. An unconfigured name reads as `undefined`, where Ruby raises. If two names
have one spelling (`app_2` and `app2`), `Flipper.app2` is the first one configured;
`Flipper.named` tells them apart. `NamedProxy` forwards to the thread's DSL through
`methodMissingPrototype`.

Ruby's `require "flipper/cloud"` inside a method has no sync form in ES modules. The
engine awaits `import("./cloud.js")` when `FLIPPER_CLOUD_TOKEN` is set, and otherwise
after the app's initializers, for the named instances they configure with `cloud`. Until
then, and anywhere outside an app, such an instance raises `LoadError` when it is used.
It never falls back to its local adapter. A file that uses one that early, such as an
initializer that checks a flag, imports `@blazetrails/flipper/cloud` first.

## `flipper:setup` loads the Active Record adapter itself (`Flipper::Adapters::ActiveRecord`)

Upstream asks `defined?(Flipper::Adapters::ActiveRecord)`, which is true once Bundler has
required the `flipper-active_record` gem. Here the adapter is a file of this package that
the app has not imported yet: the initializer this generator writes is what imports it. So
`setup-generator.ts` imports the adapter when `ActiveRecord::Railtie` is defined, and then
asks what upstream asks.

## `TestHelp` has no RSpec branch

trails has no RSpec. `test_help.rb`'s ActiveSupport branch is ported: it hooks
`ActiveSupport::TestCase`.

## The `flipper` command prints through thor's shell (`CLI#ui`)

Upstream prints with Bundler's `UI::Shell`, a wrapper around thor's shell that trails
does not have. `cli.ts` keeps the four calls it makes (`info`, `error`, `trace`,
`addColor`) in a private `UI` class. `trace` prints only when `DEBUG` is set, as
Bundler's does. The `cloud` command comes with `flipper-cloud-migrate`.

## The `value` column is read from an awaited schema cache (`value_not_text?`)

`column_for_attribute` queries the table in Ruby. Here it reads the schema cache, so
the adapter awaits `schemaCache.columnsHash` first. That call also raises for a
missing table, as Ruby's does.

## `PStore` checks its directory on first use (`Adapters::PStore#initialize`)

`PStore.new` is async in ruby-compat, because it looks at the directory and the file.
A `config.adapter` block needs a synchronous constructor. So the adapter builds its
store without that look and takes it before the first transaction: the "directory …
does not exist" error is raised there, not in the constructor.

## `RedisCache` stores trails Marshal data

The cached values are Marshal dumps of trails objects, which Ruby cannot load as its
own. So a Ruby app and a trails app must not share a cache prefix: give each its own
`prefix:`. `Adapters::Redis` stores plain hashes and sets, and the two can share it.

`Redis#initialize` reads `sadd_returns_boolean` from the client class in Ruby through a
borrowed connection. Borrowing is async here, so the port reads it from the `Redis`
class directly.

## The UI's version check is off by default (`version_check_enabled`)

Upstream defaults it to `true`: the page asks flippercloud.io for the latest version of
the Ruby gem, which says nothing about this package. Here it is `false`, a deliberate
difference. The `Content-Security-Policy` header is upstream's either way.

## UI assets are byte-for-byte copies (`lib/ui/public`)

The layout sends the integrity hashes in `lib/ui/sources.json`, so a reformatted file
would not load in a browser. Prettier, ESLint and git's line-ending conversion skip
the directory.

## A decorated feature's `compareTo` is async (`Decorators::Feature#<=>`)

It compares states, and reading a state is async. So the class does not include
`Comparable`, and a caller reads the states before it sorts.

## `Poll` does its first sync on a `Thread` (`Adapters::Poll#initialize`)

Upstream's constructor blocks: it reads the local adapter, syncs the poller if the
adapter is empty, and starts the poller. All three are async here, and `Flipper.instance`
builds its adapter synchronously (RFC 0407, Open question 3). So the constructor does
that work on a `Thread`, and every read and write joins the thread first. Once that
work has succeeded, nothing joins it again. If reading the local adapter raises, Ruby's
constructor raises and the next `Flipper.instance` tries again. Here the read that joined
the thread raises, and the next one starts the work again.

## A poller that has never synced polls at once (`Poller#run`)

`synced_at` is 0 until the first sync. Ruby's monotonic clock counts from boot, so 0 is
more than an interval ago. In JS it counts from the start of the process, so `run` reads
0 as never.

The worker does not hold the process open while it sleeps (`holdsProcess = false`), and
the `at_exit` hook calls the async `stop` on a `Thread`.

## Memory reads fill on a `Thread` (`Cloud::Configuration#memory_adapter`)

`memory_adapter` fills the shared memory from the local adapter, and
`MemoryAdapter.new` refreshes it once, before `Flipper.instance` returns. Both are
async here (RFC 0407, Open question 3). So the fill runs on a `Thread` that `Poll`'s
first sync joins (its `after` option), and every read and write joins that. `sync`
joins it too: otherwise a fill still in flight could put the flags it read back over
the ones `sync` wrote. `memory_adapter` builds its adapter with a plain
`new MemoryAdapter(...)`, whose refresh runs on the first read. Elsewhere it is
`await MemoryAdapter.new(...)`, as `Sync` is.

A configuration fills memory once. Ruby fills it at each `memory_adapter` call that
finds it empty, but here a second fill could run while a read, a write or `sync` is in
flight and put old flags over theirs. If the local adapter is down during that one
fill, memory gets its flags from Cloud.

`poller` starts the poller on a `Thread`, because `Poller#start` is async.

## The HTTP client names its own host (`client-language`)

Upstream sends `client-language: ruby`, the Ruby version and `RUBY_ENGINE`. The port
sends `typescript`, the version of the JS runtime and `node` or `bun`, so that the
server is not told it is talking to Ruby (RFC 0407, Open question 5). The Rails entry of
`client-framework` is `trails=<version>`, where upstream sends `rails=<version>`.

## Telemetry posts at exit from a child process (`Telemetry#initialize`'s `at_exit`)

`at_exit { stop }` blocks the exit in Ruby until the last metrics are posted. A Node
exit hook cannot wait for a promise, and `stop` is async. So the hook takes the stored
metrics and the batches still queued in the pool, and hands them to `Submitter#callSync`
and `Client#postSync`, which post them once from a `spawnSync` child. The child is
killed after `shutdownTimeout` seconds. The request goes through its stdin, so the token
is in no argument list. An error or a status `Submitter#submit` would raise for is
instrumented and logged as a last attempt, with no retry. A replaced
`telemetry.submitter` is async and cannot run in the hook, so then the hook logs an
error and posts nothing. A post that is in flight or waiting to retry when the process
calls `exit` is lost: an app that shuts down in its own code should `await
telemetry.stop()` first. As in Ruby, a stopped telemetry posts nothing.

The child posts with `fetch`, so `postSync` picks its proxy by
`URI::Generic#find_proxy`'s rules, from `http_proxy` for https too, as `Net::HTTP` does.
It does not resolve the host name, so a `no_proxy` address range does not match one. An
executable that is not `node` or `bun` (a single-executable build, Electron) could start
the app again when run with `-e`, so there the hook logs an error and posts nothing.

The pool's worker does not hold the process open while it waits to retry
(`holdsProcess = false`).

`initialize` calls `startBang` itself, not `start`, whose mutex makes it async. Nothing
else can hold the mutex yet.

## `RedactedDebugOutput#<<` is `write`

`Net::HTTP` writes its debug output with `<<` in Ruby and with `write` in ruby-compat
(`HttpDebugOutput`). So `write` is the method that redacts, where Ruby's `write` would
go through `method_missing` unredacted.

## The Mongo, Moneta, Sequel and Rollout adapters are not ported

trails has no port of their client libraries. `adapters/mongo.rb`,
`adapters/moneta.rb`, `adapters/sequel.rb`, `adapters/rollout.rb`,
`model/sequel.rb`, the `sequel_migration.rb` template and the entry files
`flipper-mongo.rb` and `flipper-sequel.rb` are unported, with permanent
`unportedFiles` rows for the ones `parity:api` reads and for their tests. An app
can still write its own adapter.

## Gem packaging and Rack 2 are not ported

`gemspec_spec.rb`, `cloud_gemspec_spec.rb` and `readme_spec.rb` check Ruby
packaging: the gemspecs and the gem's README. `api/rack_2_compatibility_test.rb`
runs the API under Rack 2, and trails ships rack 3. All four have permanent
`unportedFiles` rows.

## The Active Record spec runs on one server database per lane (`ARCONN`)

Upstream's `active_record_spec.rb` skips a database it cannot reach. Here the SQLite
contexts always run, and the `mysql2` and `postgresql` contexts run when `ARCONN` names
them, so a lane whose database is down fails. The spec is `FLIPPER_TESTS` in
`scripts/ci/sql-lanes.mjs`. It creates and drops `flipper_test` itself.

The specs that `load` the adapter's files again use `loadIseqEval`: Ruby's `load` reopens
`Flipper::Adapters::ActiveRecord`, but `rbFLoad` would seat the file's `ActiveRecord` export
on `TopLevel`, over the framework's. "models honor table name prefixes and suffixes" reads
the reloaded models from each file's exports. An ES import is cached, so
a reloaded `feature.ts` still extends the first `Model`. That does not change the table
name: `Model` holds no prefix and reads it from `Base` when asked.

"builds before anything else has loaded ActiveRecord::Base" builds the adapter in a new
process but does not check `ActiveRecord.autoload?(:Base)`. The adapter's models extend
`Base`, and an ES `import` loads it with them, so there is no unloaded state to check.

`test/fixtures/ruby-written/` holds a database the gem wrote and the answers the gem gives
for it. `ruby packages/flipper/test/fixtures/ruby-written/active-record.rb` regenerates both.
