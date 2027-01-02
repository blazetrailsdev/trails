# trailties — Claude guide

Rules that bind only inside `packages/trailties` (the Rails railties port) and
`packages/thor` (the Thor port, `@blazetrails/thor`, whose rules stay here). The repo-wide rules are in the root
[CLAUDE.md](../../CLAUDE.md), which keeps every heading below as a pointer so
code citations of the form `CLAUDE.md, "Section title"` resolve. The
alternatives tried for each decision are in
[docs/claude-md-decision-history.md](../../docs/claude-md-decision-history.md).

## Thor commands register through an explicit `methodAdded`

Thor registers a command whenever the VM fires `method_added` for a public
`def` (`vendor/thor/v1.5.0/lib/thor/base.rb:730-746`). `Thor.create_command`
(`vendor/thor/v1.5.0/lib/thor.rb:560-583`) consumes the pending `@usage` /
`@desc` / `@method_options` the preceding `desc` / `method_option` calls set,
and clears them. `inherited` (`base.rb:722-726`) registers every subclass in
`Thor::Base.subclasses` the moment it is defined.

JS has no hook when a method is defined, and none when a class is. A class's
`static {}` block runs after every prototype method exists. **The settled shape
is that the class body fires the hook itself, where Ruby's `def` would be:**

```ts
class MyScript extends Thor {
  static {
    this.desc("zoo", "zoo around");
    this.methodAdded("zoo");
    this.noCommands(() => this.methodAdded("helper"));
  }
  zoo() {}
  helper() {}
}
```

`methodAdded` is Thor's own `method_added`, ported line for line, so
`create_command` still consumes the pending `desc` state in declaration order.
Three consequences follow, and they are ratified here:

- **A Thor-private method is one that is never registered.** trails has no
  run-time visibility to read (docs/porting/visibility.md § "Method visibility is compile-time
  only"), so `rbModPublicMethodDefined` answers "defined" and the registration
  itself is the mechanism: a TS-`private` / `protected` method is not passed to
  `methodAdded`. `public_command` (`base.rb:607-612`) re-exposes the parent's
  method on the subclass prototype and calls `methodAdded`.
- **`no_commands` is ported verbatim** over `NestedContext` (`base.rb:531-543`).
  The `blazetrails/thor-command-registration` lint rule enforces the public
  half: every public method of a Thor class is either passed to `methodAdded`
  or declared inside `noCommands`, so a forgotten command cannot pass as a
  helper.
- **`inherited` is deferred.** Its `@no_commands = 0` is the own-property memo
  guard (docs/porting/class-model.md § "`inherited` is deferred to own-property memo guards").
  `register_klass_file` runs from `methodAdded`, where Thor also calls it
  (`base.rb:745`), and from `namespace(name)` when a namespace is set
  explicitly — a call Thor's `namespace` does not make, carrying an
  `@inventedArm registerKlassFile — PERMANENT` receipt. The one observable
  difference from Ruby is that a Thor subclass with no command and no explicit
  namespace is absent from `Thor::Base.subclasses`.

`register_klass_file`'s `caller`-file arm feeds only `subclass_files`, whose
one reader is the unported `Thor::Runner`; it is a scoped skip in
`parity/conventions.ts`.

This is a genuine language shortcoming, ratified repo-wide here. A new Thor
class is not a new decision to argue.

## Thor dispatch is async

Thor runs synchronously end to end: `Thor::Base.start`
(`vendor/thor/v1.5.0/lib/thor/base.rb:583-595`) → `dispatch` → `invoke_command`
(`vendor/thor/v1.5.0/lib/thor/invocation.rb:122-129`) → `Command#run`
(`vendor/thor/v1.5.0/lib/thor/command.rb:21-38`) → the command method, each
returning its value in line.

In trails three leaves of that tree need a promise: reading a line
(`$stdin.gets` behind `LineEditor#readline`), the file actions (the async
`getFs()` adapter the website's in-memory fs needs), and shell-outs (`system`).
A command body that awaits one returns a promise, and everything above it
follows. **The settled cascade is:**

`LineEditor#readline` → `ask` / `yes?` / `no?` / `file_collision` →
`CreateFile#force_on_collision?` → `on_conflict_behavior` → `invoke!` →
`action` → every `Thor::Actions` method → every command body → `Command#run` →
`invoke_command` / `invoke_all` / `invoke` / `invoke_with_padding` →
`dispatch` → `start`.

Three rules bound it:

- **`invoke_all` awaits each command in order.** Ruby's
  `all_commands.map { |_, command| invoke_command(command) }`
  (`invocation.rb:133-135`) is sequential, so the port is a `for` loop that
  awaits each `invokeCommand` before the next. A `Promise.all` would run a
  generator's steps concurrently.
- **Block-scoped state restores when the block's promise settles.** `inside`,
  `with_padding`, `mute`, `indent`, `with_output_buffer` and `FileUtils.cd` are
  `set; yield; ensure restore` in Ruby. Their ports go through `rbEnsure`, which
  defers the restore to the promise's settle.
- **Constructors stay synchronous.** `Thor::Base#initialize` (`base.rb:54-114`)
  and the `Invocation`, `Shell` and `Actions` initializers do no I/O, and a JS
  constructor cannot await.

This is a genuine language shortcoming, ratified repo-wide here: JS has no
synchronous await. A Thor method on the cascade returning a promise where Thor
returns a value is the designed shape, and a new command is not a new decision
to argue.

## Server blocks are awaited

Rails runs `server` blocks synchronously: `config.ru` calls
`Rails.application.load_server` (`railties/lib/rails/engine.rb:484-487`), which
calls `run_server_blocks`. `Rails::Railtie#run_server_blocks`
(`railtie.rb:287-289`) yields each registered block in turn, and
`Rails::Application#run_server_blocks` (`application.rb:584-587`) runs every
railtie's before its own. A block's I/O blocks the thread, so the server binds
only after every block has returned.

In trails a block that does I/O returns a promise. Dropping it would bind the
server before the block finishes and turn its failure into an unhandled
rejection. **The settled cascade is:**

`Trailtie#runServerBlocks` → `Application#runServerBlocks` →
`Engine#loadServer` → `trails server`.

Two rules bound it:

- **Each block is awaited before the next.** Ruby's `each` is sequential, so
  the port is a `for` loop, never `Promise.all`; railties' blocks settle before
  the application's.
- **`console` blocks are awaited the same way.** ActiveRecord's block
  `require`s `console_sandbox` (`active_record/railtie.rb:66-77`), an awaited
  `import()`, so `Engine#loadConsole` is async and `Console#start` awaits the
  load its constructor started. `runner` and `generators` blocks have no async
  caller yet; widening them is its own decision when one appears.

`trails server` reaches the blocks through `config.ts`, as Rails reaches them
through `config.ru` (`server_command.rb:32-41`): `Server#start` is `super()`,
`Rackup::Server#app` awaits `Builder.parseFile("config.ts")`, and the generated
`config.ts` awaits `loadServer()` before the handler binds. The blocks run
exactly once.

This is a genuine language shortcoming, ratified here: JS has no synchronous
await. A server-block runner returning a promise is the designed shape.

## The application loader is Zeitwerk (`Rails.autoloaders`)

RFC 0213 reversed the "no autoloader" ruling: Zeitwerk is vendored and ported,
and `Trails.autoloaders` holds `main` and `once`
(`railties/lib/rails/autoloaders.rb`). The directory scan is gone.

**Boot order.** Lookup is synchronous and a load is not, so `setup_once_autoloader`
ends with an awaited `eagerLoad`, and the `eager_load!` initializer eager loads
the main loader, whatever `config.eager_load` says. `config.eager_load` keeps its
Rails meaning for the rest of `eager_load!`
(`vendor/rails/v8.1.4.1/railties/lib/rails/application/finisher.rb:76-90`). The
load comes before the `before_eager_load` hooks, because Devise's hook draws the
routes, which read app constants synchronously.
Reading a constant under a `do_not_eager_load` path raises `NameError` until
`await loader.loadFile(path)` runs.

**`to_prepare` blocks run before the app's files load**, as in Rails, where
`setup_main_autoloader` loads nothing and `run_prepare_callbacks` comes before
`eager_load!` (`finisher.rb:46`, `:72-81`). A block may therefore patch an engine's
class before an app class extends it. A block that looks up an app constant awaits
the load itself, with `rbAutoloadLoad` or `eagerLoadDir`; a synchronous `constGet`
of it raises `NameError`. Ruled by the operator on 2027-01-01. Four consequences
follow on a reload, which keeps boot's order (unload, prepare, load, routes):

- `eager_load!` registers the main loader's `eagerLoad` as the last `to_prepare`
  block, where Rails registers `after_class_unload` under `config.eager_load`
  (`finisher.rb:83-87`). An `after_class_unload` or `to_run` block runs before the
  constants are back.
- `set_routes_reloader_hook`'s `to_run` block is an `after` one that runs after the
  `to_prepare` blocks, because a routes file reads app constants synchronously.
- With `config.reload_classes_only_on_change` off, the unload is the first `to_run`
  block too, where Rails unloads in `to_complete` (`finisher.rb:216-218`). Rails
  autoloads the next reference; here an unload between two requests would leave an
  overlapping one with no constants.
- `reloader.check` also answers true while the main loader is not eager loaded. A
  reload whose `to_prepare` block or app file raised is therefore run again by the
  next request, where Rails would autoload.

The reloader holds the unload lock until all four steps are done, as
`Reloader#run!` does, so no other request runs while the constants are unloaded.
`trails build` loads the app a second time for its table name prefixes, and runs
the `to_prepare` blocks before that load as well.

The forced eager load stays, ruled by the operator on 2026-12-09 (RFC 0286
open question 2, option (a)); the main loader's one exception is `config.deferBootEagerLoad`,
which `zeitwerk:check` sets (`tasks/zeitwerk.ts:31`).
Measured, it is about 50 ms of a twitter-clone test file's boot and about 0.4 s
of trailmap's (RFC 0286 § "`config.eager_load`"), and loading only at awaited
lookups would still leave a synchronous `constGet` of an unloaded constant
raising `NameError`. A Rails test that needs a constant to stay unloaded until
its first reference is parked as `it.skip` under a `PERMANENT-SKIP:` line
citing this section.

**File layout is a contract.** A file's path names its constant, and the file
exports that constant by name: `app/models/admin/user.ts` exports `User`, seated
as `Admin::User`. A default export has no constant name to check, and a file that
does not define its constant raises Zeitwerk's "expected file … to define
constant …". Two classes in one file, or a class under another name, fail at boot.

**`on_load` does what `inherited` did.** The loader seats the constant. The
finisher's `_registerAutoloaded` registers a loaded model with
`DescendantsTracker` and runs `ActionController::Railties::Helpers.inherited`
for a controller and `AbstractController::Railties::RoutesHelpers`' `inherited`
for a controller or a mailer, superclass first, since JS has no hook at `extends`. No
own-property guard can stand in: nothing runs on an empty subclass, and
`Helpers.inherited` is async where `_helpers` is a sync read. Ruled by the operator on 2026-11-02.

**`autoload_lib` follows `Application.register`.** It is async (`Loader#ignore`
is) and a `static {}` block cannot await, so `trails new` emits it as a top-level
`await` in `config/application.ts`.

It is about the application loader only: framework-internal call-time constant
resolution is docs/porting/constant-resolution.md § "Call-time constant resolution".

## An async `configure` block is awaited by its caller (`Railtie#configure`)

`configure` is `instance_eval(&block)`
(`vendor/rails/v8.1.4.1/railties/lib/rails/railtie.rb:254-256`) and answers the
block's value. `Loader#pushDir` is async, so a block that calls it, as
`zeitwerk_integration_test.rb:58-79` does in `config/environments/development.rb`,
is written `await Trails.application.configure(async function () { … })`, and the
awaited value is the block's promise. `configure` itself awaits nothing, and the
generated environment files stay synchronous: a user who needs an await there adds
both `async` and `await`. `addToEnvConfig` in the isolation harness does that rewrite
when the added text awaits. Ruled by the operator on 2026-12-13 (trails#11389).

## The development host may be Vite's module runner (`ServerCommand#perform`'s `require APP_PATH`)

`ServerCommand#perform` does `require APP_PATH`
(`vendor/rails/v8.1.4.1/railties/lib/rails/commands/server/server_command.rb:139`)
and hands the application to the rackup handler. Node's `import()` puts the
application's modules in Node's graph, where Vite never sees them. The operator
ruled on 2026-12-10 (RFC 0286, open question 1) that `trails server` may run
Vite in process in development.

**Server mode is opt-in.** The default is vite_rails' two processes:
`trails new` writes `bin/dev` and `Procfile.dev`, and `trails server` starts no
Vite. An application selects server mode with
`trails new --dev-server=in-process`. An existing one sets `server: true` in
`vite.config.ts`, deletes `bin/dev` and `Procfile.dev`, which would start a
second Vite, and runs `app:update`, which rewrites `bin/setup` to start
`bin/trails server`. `Procfile.dev` also ran the type check, so
`bin/trails build --watch` is then run beside the server. The way back is
`trailsPlugin()` and `app:update`, then the `vite: bin/vite dev` line in
`Procfile.dev`. Server mode is on where `vite.config.ts` says
`trailsPlugin({ server: true })`, the environment is `development`, and neither
`-u` nor `RACKUP_HANDLER` names another handler. The `require` then keeps its
position and loads `config/application` through the `ssr` environment's module
runner (`DevServer.load`). `Rackup::Server` parses `config.ts` where it always
does; that and the `config/environment` it imports go through the same runner,
so `config.ru`'s order, `-C` and the server blocks are unchanged. Every other
run takes Rails' arm. A development run with no other handler named reads the
application's Vite config to answer the question, where
`@blazetrails/vite-plugin-trails` is installed; `-u node` and `-e production`
import no Vite. The arm carries `@inventedArm if — PERMANENT`.

- The framework is external to the runner. Vite's default does that for an
  installed package; the plugin sets `resolve.external` where
  `@blazetrails/trailties` is workspace-linked, and raises if the runner
  evaluated a second copy.
- Reloading is Rails'. `config.fileWatcher` is a class with
  `FileUpdateChecker`'s interface that the plugin's `hotUpdate` feeds, so
  nothing else watches the autoload roots. Before `setup` builds the next
  generation, Zeitwerk asks the plugin to invalidate every module under the
  reloadable roots in Vite's module graph and in the runner, and the autoload
  table is imported again, so an added file is in it
  ([packages/zeitwerk/CLAUDE.md](../zeitwerk/CLAUDE.md)). An installed
  engine's models are external to the runner and are not invalidated.
- Views are precompiled by the server process. The plugin calls trails-tsc's
  `watchViews`, which `trails build --watch` also calls, and reports a changed
  `app/views` template to `config.fileWatcher` only after its module is written.
  The host's `import` loads the module under a fresh URL, outside the runner, so
  a view module must not import an application file. The plugin runs no `tsc`.
- `trails new --dev-server=in-process` generates server mode: no `bin/dev`, no
  `Procfile.dev`. `app:update` reads the mode back from `vite.config.ts`.
- `trails console`, `runner` and rake tasks load the application through Node.
- `DevServer` owns the HTTP server and Vite runs on it in middleware mode, with
  the HMR socket on the same server. A server Vite owns answers every path
  outside `base` with "did you mean /vite-dev/…" and binds where
  `vite-plugin-ruby` says; middleware mode does neither, so `-p` and `-b` hold
  and server blocks still settle before the bind.
- Client assets come from the same origin. `DevServer` sets `VITE_RUBY_HOST`,
  `_PORT`, `_HTTPS` and `_SKIP_PROXY`, which `vite-plugin-ruby` and
  `ViteAssets::Config` both read over `config/vite.json`, and writes the
  `tmp/vite-ruby-<mode>.json` that `ViteAssets#isDevServerRunning` reads, since
  `vite-plugin-ruby` writes it only where Vite owns the server. With a `base`
  other than `/`, Vite sees only requests under it and Rack gets the rest, as
  `DevServerProxy` divides them.
- HTTPS is out of scope in server mode. `trails server` binds plain HTTP, so
  `VITE_RUBY_HTTPS` is `false` whatever `config/vite.json` says: its `https`,
  like its `host`, `port` and `skipProxy`, describes a Vite process of its own.
  TLS in development is a proxy in front of `trails server`, and the tags carry
  no origin, so they follow it.
- `vite-plugin-ruby`'s own middleware ends the response for `/index.html` and
  then calls `next()`. The plugin passes an ended response over: its body is
  already drained, so the Rack handler would hold one of its five threads on it
  for good.
- The HMR server is handed over by a `post` plugin, because `vite-plugin-ruby`'s
  `config()` deletes null properties inside the `server.hmr` it is given. That
  plugin also drops the `clientPort` it sets, so the browser opens the socket
  on the page's own origin.
- `DevServerProxy` is deleted from the application's middleware by the plugin;
  `vite_trails.proxy` is unedited, and runs as in Rails with server mode off.

**`vite build` for Node is opt-in.** `trailsPlugin({ target: "node" })` makes
`vite build`, and so `assets:precompile`, build the `ssr` environment after the
client one. The plugin runs `buildAutoload`, which writes `.trails/` as
`trails build` does, and `config/environment` imports
`.trails/autoload/install.generated.js`, so the bundle holds the autoload
imports, the manifests and the compiled views.

- `dist/` mirrors the application's tree, one file per module
  (`preserveModules`), so a class keeps its name and `import.meta.dirname` its
  depth. Dependencies are external, including a package-shipped engine's files,
  which the generated tables reach by relative path. `dist/` is therefore run
  where it was built, beside `node_modules`. `noExternal` on the `ssr`
  environment bundles the packages it names, by string or RegExp, and `true`
  bundles every dependency.
- The entry is `config.ts`, written as `dist/server.js` with its constant also
  exported as `Server`, the name rackup reads: `rackup dist/server.js`. It is
  not `dist/config.js`, because `Application.find_root` would take `dist` for
  the application root. `entry: "electron/main.ts"` names another file, which
  keeps its path under `dist`; any entry that imports `config/environment`
  boots from the bundle.
- The application's directories must exist at run time, since the manifest's
  digest covers the autoload roots. No source file in them is loaded.
- The generated `Dockerfile` does not use it (RFC 0286, open question 7).

**A one-bundle target has no file system.** `target: "cloudflare-worker"`
builds `worker/index.ts` as one `dist/worker.js` and the `.wasm` files it
imports, and
`target: "serverless-lambda"` builds `serverless/lambda.ts` as
`dist/handler.mjs` and its chunks. Nothing but Node's built-ins is external.
The bundle's `.trails/boot.generated.js` and `config/application` import the module that
mounts the application's file list (`mountApplication`) over the `fs` adapter, so `find_root` and the manifest
digest get their answers without the files, and each package's
`import.meta.dirname` names a directory of its own. Those helpers and the
fetch-to-Rack bridge are `@blazetrails/vite-plugin-trails/runtime`, which
imports no `vite`.

- `trailties/all` names its optional engines by computed specifiers, which no
  bundler follows. The plugin writes each one as a literal `import()` where the
  engine is installed. Where a package's dynamic import, or a static import of
  the file it names, does not resolve, the plugin writes a promise rejected
  with `ERR_MODULE_NOT_FOUND`, the failure Node gives, so `rails/all`'s
  `rescue LoadError` and Active Storage's optional services behave as they do
  unbundled. The build warns for each, naming the package that is missing.
- A package's top-level `await import()` goes through a facade module that only
  re-exports its target. Rollup gives such a target a chunk of its own when it
  is in an import cycle, and the cycle's chunks then read each other before
  they are initialized; a facade is in no cycle.
- The Lambda target writes `wasm-vips`' Node build, `vips-node.mjs`, and its
  `.wasm` files beside `handler.mjs` unbundled, because libvips' threads load
  that module by its own URL. In the Worker target `wasm-vips` counts as not
  installed, and `ActiveStorage.VIPS_AVAILABLE` is false: every build of it
  needs threads, and workerd has no `Worker`. vips is unavailable in workerd,
  ruled by the operator on 2026-12-14.
- workerd compiles no WebAssembly at run time, and `libxml2-wasm` compiles its
  inline binary and one adapter module per callback signature. The Worker target
  writes each as a `.wasm` file the bundle imports (`precompiledLibxml2`), so
  Nokogiri's extension loads there. A callback signature that is not in
  `LIBXML2_CALLBACKS` raises.
- `mini-magick` loads in the Worker target, but a command raises: workerd starts
  no process. Its `/tmp` reports mode 0666 and is private to one request, so
  ruby-compat's `File.stat` answers 01777 for that one path and `Dir.tmpdir` accepts it.
- The boot table holds each `config/locales` file, the application's and every
  installed engine's: a `.ts` or `.js` one as its import, any other as its text.
  Only a one-bundle build writes them (`buildAutoload`'s `locales`), so an
  application run from its files still re-reads an edited locale.
- The templates of `DebugView` and of trailties' own controllers are in the
  bundle.
- A package above the application root, such as one in a monorepo's hoisted
  `node_modules`, resolves to a path clamped at `/` when the bundle is mounted
  less deep. The mounted `path` adapter answers `relative` for it with the
  build-time path, which the manifest digest covers.

## A package-shipped engine's root is its package root (`Engine.find_root`)

Rails' `Engine.find_root` (`vendor/rails/v8.1.4.1/railties/lib/rails/engine.rb:374-376`)
is `find_root_with_flag "lib", from`: it walks up from `called_from` to the
first directory holding `lib/`, which for a gem is the gem's root. An npm
package has `src/` and `dist/`, never `lib/`, so the walk from an engine's
`dist/` either finds nothing and raises, or, under `node_modules`, climbs into
the host application and takes the application's `lib/` for the engine's root.

**`Engine.findRoot` stops at the nearest ancestor holding `lib/` or
`package.json`**: a `lib/` there is Rails' answer, and a `package.json` with no
`lib/` is the package root. Anything else falls through to Rails'
`findRootWithFlag("lib", from)` and its error. A `package.json` beside an
application's `config.ts` is not an engine's root: that is a framework engine
bundled into the application, whose `called_from` is the bundle's own
directory, and `findRoot` answers `called_from` itself, so the engine does not
claim the application's `config/routes.ts`. An engine registers with
`Engine.register(this, import.meta.url)`, the `called_from` Rails reads off
`caller_locations` (`engine.rb:353-365`). A per-engine `findRoot` override was
rejected because every package-shipped engine would carry the same one.

The same package ships its code in `dist/`, so `Engine#config` points a
package-root engine's `paths["lib"]` at `called_from` when the root holds no
`lib/`. `set_load_path` (`engine.rb:570-575`) then puts that directory on
`LOAD_PATH`, as RubyGems puts a gem's `lib`, and `Generators.lookup` finds the
package's `generators/` there. `paths["lib/tasks"]` points at its `tasks/`
the same way, so `run_tasks_blocks` loads a published package's
`lib/tasks/*.rake` (solid_cache's `solid-cache:install`). Ruled by the operator on 2026-11-11 (trails#10012).

This is a genuine runtime difference, ruled by the operator on 2026-10-23
(trails#9280). `findRoot` carries `@inventedArm loop` / `if — PERMANENT`
against this section. `Engine#config`'s `lib` arm is not a compared
declaration, so this section is its receipt.

## `Rails::Command::Base.inherited` runs at a subclass's first `methodAdded`

`Base.inherited` adds a named subclass not ending in `Base` to
`Rails::Command.subclasses`
(`vendor/rails/v8.1.4.1/railties/lib/rails/command/base.rb:57-63`). JS has no hook
at `extends` (docs/porting/class-model.md § "`inherited` is deferred to own-property memo guards"),
so `Base.methodAdded` registers the class with `DescendantsTracker` the first time
it adds a command, and `Base.namespace(name)` when it names its namespace. Either
runs `Base[inherited]` once. That second seat registers a class that defines no command
of its own (`RakeCommand` calls `namespace "rake"`,
`vendor/rails/v8.1.4.1/railties/lib/rails/commands/rake/rake_command.rb`) and
answers through `printing_commands` / `perform`. A subclass that does neither is
never seated, which loses nothing: `find_by_namespace` has nothing to dispatch.

## `TestUnitReporter` has no `Minitest::StatisticsReporter` superclass (`test_unit/reporter.rb:6`)

`trails test` hands off to Vitest (RFC 0212 open question 1, trails#9567), so
`Rails::TestUnitReporter < Minitest::StatisticsReporter`
(`vendor/rails/v8.1.4.1/railties/lib/rails/test_unit/reporter.rb:6`) has no
superclass here, and its `super` calls have nothing to reach.
`test-unit/vitest-reporter.ts` is the sole reporter of a `trails test` run. Its
`VitestReporter` stands in for Minitest's reporter calls, and carries the
`@noRailsEquivalent PERMANENT` receipt against this section.

Vitest reports no assertion count, so `autorun`'s `afterEach` records each
test's `assertions` in the task's `meta`, and the adapter's closing lines are
`Minitest::SummaryReporter`'s `statistics` and `summary`
(`vendor/minitest/v6.0.6/lib/minitest.rb:939-966`), built from the results it
recorded. The
`executable` default is `bin/trails test`, where `reporter.rb:10` says
`bin/trails test`, because generated applications ship `bin/trails`.

## `TestUnit::Runner.run` launches Vitest (`test_unit/runner.rb`'s `run`)

Rails' `Runner.run`
(`vendor/rails/v8.1.4.1/railties/lib/rails/test_unit/runner.rb:55-63`) requires
`active_support/testing/autorun`, sets `load_test_files`, and leaves Minitest to
run the files at exit in the same process. Minitest parses the remaining
options and filters through `CompositeFilter`.

A trails test file imports `vitest`, and a file that does only loads inside a
Vitest worker, so requiring it into the CLI's process raises. Vitest has its own
CLI, which parses its options and selects tests. **`run` hands the files to
`vitest run` and exits with its status.** `rejectUnknownOptions` stands in for
Minitest's option parser, and `nameFilter` and `testLocations` for the name and
line arms of `CompositeFilter`, translated to `-t` and `path:line` arguments.
`load_tests`, `compose_filter` and `CompositeFilter` keep their Rails bodies.

`run`'s `@inventedArm rbFSystem` and `@inventedArm if` receipts are `PERMANENT`
against this section. There is no story to run tests in the CLI's process.
Ruled by the operator on 2026-12-17.

Minitest runs a plugin's test files one after another in that process, so the
plugin generator's `test` step also writes a `vitest.config.ts` with
`fileParallelism: false`. Without it Vitest runs the files in parallel workers
against the dummy app's one SQLite database. An application's
`test/global-setup.ts` calls `parallelize` instead, as Rails' `test_helper.rb`
does, which gives each worker its own database.

## `SourceAnnotationExtractor.enumerate` is async (`begin require "prism"`)

`source_annotation_extractor.rb:3-9` requires Prism at load, rescuing
`LoadError`. ESM has no synchronous `require` for an optional peer, and a
top-level `await` is barred from a package's root import graph
(`scripts/test-deps/yaml-optional-dependency.test.ts`), so `enumerate` awaits
the `typescript` import, the shape of packages/activerecord/CLAUDE.md § "An adapter file is loaded by
an awaited step".

## `TestParser` reads TypeScript, so its Ripper fallback is not ported

`test_unit/test_parser.rb` has two arms: the Prism arm (`:10-44`) and, for a
Ruby without Prism, `class TestParser < Ripper` (`:52-133`), which parses Ruby
through Ripper's event callbacks. A trails test file is TypeScript, read
through the compiler API in the Prism arm's `ranges`, so no Ripper event
exists to handle. The fallback's nineteen members are a scoped skip in
`parity/conventions.ts`, permanent and receipted against this section.

## `runner` evaluates its code argument (`RunnerCommand#perform`'s `eval`)

`RunnerCommand#perform` evals a code string or stdin at `TOPLEVEL_BINDING`
(`vendor/rails/v8.1.4.1/railties/lib/rails/commands/runner/runner_command.rb:37,48`).
JS has no such binding, so `evalToplevel` in `commands/runner.ts` builds a
sloppy-mode async function with `with (TopLevel)`, where constants resolve.
packages/actionview/CLAUDE.md § "Templates are precompiled" keeps eval out of what serves production; a
CLI command evaluating the string its own operator passed is not that. Ruled by
the operator on 2026-11-02 (trails#9630).

## A `require` in the `Application` class body runs after the class (`add_to_config`)

Ruby's class body is ordinary code, so `add_to_config`
(`vendor/rails/v8.1.4.1/railties/test/isolation/abstract_unit.rb`) can put a
`require "foo"` there (`test/application/initializers/load_path_test.rb:27-43`),
and it resolves because `Application.inherited` has already run
`add_lib_to_load_path!` (`railties/lib/rails/application.rb`). The generated
`config/application.ts` holds its configuration in a `static {}` block, which
cannot `await`, and `Kernel.require` is an awaited step (packages/activerecord/CLAUDE.md § "An
adapter file is loaded by an awaited step"). So `addToConfig` inserts a string that awaits at
module top level directly after the class, before `autoloadLib` (the
template's first top-level `await`): the same point
in load order, after `Application.register` has put `lib` on `LOAD_PATH`. Such
a string has no `this` and imports what it names with `await import(...)`. A
string that does not await goes into the `static {}` block, as before.

## `method_missing` definers in this package

Class-specific rules under docs/porting/dispatch.md § "Ruby protocol methods with a different JS
mechanism"; its cross-table rules and
[docs/method-missing-definers.md](../../docs/method-missing-definers.md) apply too.

- `rails/engine/lazy_route_set.rb`'s `method_missing_module` is a plain-object
  module the constructor prepends onto `namedRoutes`' url and path helper
  modules, where `initialize` prepends it (`lazy_route_set.rb:74-79`), so every
  includer receives `methodMissing` and `respondToMissing` through `include()`.
  `ProxyUrlHelpers` is a
  plain-object module prepended onto the generated module's statics, reaching
  `super` through `rbCallSuper`. The trap is a bare `Object.create(parent)`
  Proxy above the generated module's static chain, with no carrier copied into
  it. It asks `respondToMissing`, which reloads in line; a name the reload
  defined is read off the receiver, and any other name it answers is handed to
  `methodMissing`, which re-sends after a reload (`lazy_route_set.rb:136-162`).
  A class that includes the generated module gets the same trap above its own
  prototype, spliced in once by the module's `appended` hook, which also fires
  for a class that gets the helpers through another module, so a view rendered
  before the routes load still answers `userPath`. Both arms act only on a
  name ending in `Path` or `Url`, Rails' `end_with?("_path", "_url")` guard.
- `RoutesReloader#execute_unless_loaded` runs synchronously because ESM has
  no synchronous `load`. `set_routes_reloader_hook`, `reload_routes!` and the
  `to_run` block first await `prefetchBang`, which `rbFLoad`s each routes file
  while recording the blocks it hands a route set's `draw`. `load_paths`
  replays those blocks in line. `execute_if_updated` prefetches when a file
  changed, and concurrent prefetches share one load. Ruled by the operator on
  2026-11-15. Two consequences follow:
  - A lazy, non-eager app imports its routes files at boot, where Rails
    defers the `load` (`finisher.rb:179`). Drawing is still deferred to the
    first reload.
  - Only the reloader's own `route_sets` record. A `draw` on any other route
    set runs during the prefetch.

## A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)

A trails app ships through npm and pnpm, so Rails' Gemfile, Bundler and
gemspec surface (`vendor/rails/v8.1.4.1/railties/lib/rails/generators/app_base.rb`'s
`GemfileEntry`, `gemfile_entries`, the `*_gemfile_entry` builders,
`exec_bundle_command`, `add_bundler_platforms`; `plugin_generator.rb`'s gemspec;
`benchmark_generator.rb`'s `add_ips_to_gemfile`) is ported onto this mapping.
Ruled by the operator on 2026-11-19.

| Ruby                                                                                                                                                                                                                                                                                                                                                                                                                                     | Node                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Gemfile / `GemfileEntry` / `gemfile_entries`                                                                                                                                                                                                                                                                                                                                                                                             | `package.json` dependencies; one entry is one `name: specifier`                                                                    |
| `bundle install` / `exec_bundle_command` / `after_bundle`                                                                                                                                                                                                                                                                                                                                                                                | `pnpm install`, callbacks in the same order                                                                                        |
| gemspec                                                                                                                                                                                                                                                                                                                                                                                                                                  | the plugin's `package.json`                                                                                                        |
| `.ruby-version` / `ruby_version`                                                                                                                                                                                                                                                                                                                                                                                                         | `.node-version`                                                                                                                    |
| devcontainer Ruby base image, `ruby_version` build arg, Ruby features                                                                                                                                                                                                                                                                                                                                                                    | `mcr.microsoft.com/devcontainers/javascript-node` image, `NODE_VERSION` from `.node-version`, Node features                        |
| solid_queue / solid_cache / solid_cable gems                                                                                                                                                                                                                                                                                                                                                                                             | `@blazetrails/solid-queue` / `solid-cache` / `solid-cable`                                                                         |
| rubocop (`--skip-rubocop`, binstub, `lint` CI job)                                                                                                                                                                                                                                                                                                                                                                                       | eslint                                                                                                                             |
| `bin/importmap audit` (`scan_js` CI job)                                                                                                                                                                                                                                                                                                                                                                                                 | `pnpm audit`                                                                                                                       |
| `bundle exec X`                                                                                                                                                                                                                                                                                                                                                                                                                          | `pnpm exec X`                                                                                                                      |
| foreman (jsbundling-rails `bin/dev` runs `foreman start -f Procfile.dev`)                                                                                                                                                                                                                                                                                                                                                                | the generated `bin/dev` starts each `Procfile.dev` line itself and stops them all when one exits or on SIGINT / SIGTERM            |
| `tailwind_gemfile_entry` / tailwindcss-rails (`--css tailwind`)                                                                                                                                                                                                                                                                                                                                                                          | `@tailwindcss/vite` in `vite.config.ts` plus `@import "tailwindcss"`; `app-base.ts`'s `tailwindcss:install` call converges onto it |
| `bundle lock --add-platform`, bundler binstub, bootsnap, thruster (`--skip-thruster`, `bin/thrust`; trailties' unused `skipThruster` option is deleted), brakeman (`--skip-brakeman`, binstub, `scan_ruby` CI job), benchmark-ips (`add_ips_to_gemfile`), `Bundler.with_original_env`, jbuilder (`--skip-jbuilder`), dartsass-rails, cssbundling-rails, jsbundling-rails, rdoc (`doc:app`), Gemfile-only gems with no trails npm package | permanent: not ported                                                                                                              |
| Gemfile text with no `package.json` field: `add_source`'s per-source block, a `gem` / `gem_group` `comment:`, one `gem` per line, the newline before a block or after a Gemfile with no trailing newline (`actions_test.rb:49-76`, `:99-133`, `:175-193`, `:256-296`; ruled by the operator on 2026-11-24)                                                                                                                               | permanent: not ported                                                                                                              |

- **A plugin's Gemfile-only gems are `devDependencies`.** The plugin's
  `package.json` is its gemspec and its Gemfile. `dependencies` hold what the
  gemspec's `rails` stands for; the database driver and the asset pipeline, which
  Rails lists only in the Gemfile, are `devDependencies`. So is
  `@blazetrails/trails-tsc`, the compiler, which no Rails Gemfile lists. Under
  `--skip-gemspec` the file is the Gemfile alone and lists them all in
  `dependencies`. The driver and `@blazetrails/vite-trails` are also named under
  `bundler.default`, the counterpart of the `gem` lines after `gemspec`:
  `Bundler.require` loads a group's names there, so the dummy application has
  them in production.
- **"Gemfile" is spelled "package".** trails code never says "gemfile". A port
  of `GemfileEntry` and its builders keeps the rest of each Rails name, with
  the token translated: `TS_CLASS_RENAMES` (`parity/conventions.ts`) makes
  `GemfileEntry` `PackageEntry`, and `PHRASE_RENAMES`
  (`packages/app-parity/lib/conventions.ts`) makes `gemfile_entry` `package_entry` and `gemfile_entries` `package_entries`.
  So `gemfile_entries` is `packageEntries`, `rails_gemfile_entry` is
  `trailsPackageEntry`, and the plugin generator's `gemfile_entry` builder is
  `packageEntry`. Each body writes the mapped Node artifact. Ruled by the
  operator on 2026-11-20 (trails#10382).
- **A ported test reads the mapping.** A Gemfile assertion asserts the mapped
  `package.json` entry. A test on a permanent row is parked as `it.skip` under
  a `PERMANENT-SKIP:` line citing this section.
- **Puma is not ported.** `trails server` always serves through rackup's
  `Handler::Node` (`node:http`). `web_server_gemfile_entry`, `config/puma.rb`,
  `--using puma` and `Server::Command`'s Puma recommendation are not ported,
  and a test asserting on Puma is parked `PERMANENT-SKIP:` citing this
  section. Clustered serving on `node:cluster` is a separate post-launch RFC.
  Ruled by the operator on 2026-11-19.
- **web-console is a separate RFC.** `app_generator_test.rb`'s `test_web_console`
  (`:789`) and `test_skip_dev_gems` (`:1032`), and `api_app_generator_test.rb:47`'s
  web-console assertion, belong to the post-launch web-console RFC
  (`web-console-railtie-and-app-generator-entry`); RFC 0248 neither ports nor
  waits for them.

## A new app formats what `trails generate` writes (`apply_rubocop_autocorrect_after_generate!`)

Rails ships the call commented out
(`vendor/rails/v8.1.4.1/railties/lib/rails/generators/rails/app/templates/config/environments/development.rb.tt:92`),
and its templates pass the generated RuboCop config as written. The generated
`bin/eslint` also runs Prettier, which breaks any line over 100 columns. Whether
a generated line fits depends on the resource's name, so no template is right for
every name. So `config/environments/development.ts` makes the call unless the app
skips ESLint. A developer who does not want it deletes the line.
It formats scripts, stylesheets and Vue components. Prettier reads a `.svelte`
file only with a plugin the app does not install, so those are left alone.

`bin/eslint` takes RuboCop's `--fail-level=E`, which the callback passes as Rails
does (`vendor/rails/v8.1.4.1/railties/lib/rails/configuration.rb:138`): an offense
that cannot be corrected does not fail `trails generate`, and a file that does not
parse does.

## Ruby version managers are not ported (`version_manager_ruby_version`)

`AppBase#version_manager_ruby_version` reads rbenv's `RBENV_VERSION`, rvm's
`rvm_ruby_string`, `RUBY_ENGINE` and `Gem.ruby_version`
(`vendor/rails/v8.1.4.1/railties/lib/rails/generators/app_base.rb:773-783`;
`vendor/rails/v8.1.4.1/railties/test/generators/generator_test.rb:46-111`).
None has a Node source, and the generated version file is already
`.node-version` (§ "A Gemfile is a package.json"), so the method is not ported
and its five tests are parked `PERMANENT-SKIP:` citing this section. Ruled by
the operator on 2026-12-04.

## Tests run under Vitest through package.json scripts, not `bin/rake test` or a bare interpreter

A generated trails app runs its tests with `bin/trails test` and its
`package.json` scripts. It has no `bin/rake` and no `test` rake task, so a test
of the rake front-end (`TEST=`, `TESTOPTS=`, `rake test:*` chaining, rake's
exit status, `DEFAULT_TEST_EXCLUDE` through rake,
`vendor/rails/v8.1.4.1/railties/test/application/test_runner_test.rb:1063-1355`)
is parked `PERMANENT-SKIP:` citing this section. A test file runs only under
Vitest, so a test that runs one with a bare interpreter
(`running with ruby …`, `test_runner_test.rb:1104`, `:1121`) is parked the
same way. Ruled by the operator on 2026-12-04.

An isolated test (`Isolation::Subprocess#run_in_isolation`) runs in a child
process. Off CI the child loads the framework from `dist`, 3 to 4 times faster
than from source, and the run first builds `dist` and its templates, or stops on
the compiler's errors. `ISOLATION_DIST=0` runs the children on source. With `CI`
set the default is source, and a job that has run `pnpm build` sets
`ISOLATION_DIST=1`.

## Config files are TypeScript modules (`config_for`, `ActiveSupport::ConfigurationFile`)

Rails' `Application#config_for` (`vendor/rails/v8.1.4.1/railties/lib/rails/application.rb:286-310`)
reads `config/<name>.yml` through `ActiveSupport::ConfigurationFile.parse`,
which runs ERB and rescues `Psych::SyntaxError`. A trails app's config files
are TypeScript modules: `configFor` loads `config/<name>.ts` / `.js` and reads
its default export, and never reads YAML. Its miss arm names the `.ts` path
(`Could not load configuration. No such file - <path>.ts`), where Rails'
`application.rb:309` names the `.yml` one. The YAML-only arms (ERB evaluation,
the "YAML syntax error occurred while parsing" message, a patched
`YAML.load` dropping `symbolize_names`) have no counterpart, so a Rails test
asserting one (`railties/test/application/configuration_test.rb:2752`,
`:2763`, `:2788`) is parked as `it.skip` under a `PERMANENT-SKIP:` line citing
this section. Ruled by the operator on 2026-11-25.

A generator that writes a config file writes the `.ts` module too. solid_cable's
install generator
(`vendor/solid_cable/v3.0.12/lib/generators/solid_cable/install/install_generator.rb:8`,
`template "config/cable.yml"`) writes `config/cable.ts`, which actioncable's
engine reads, and its `template` call carries `@missingRailsArgs template —
PERMANENT`. Ruled by the operator on 2026-12-01.

The database configuration is the exception: it keeps Rails'
`config/database.yml`
(`vendor/rails/v8.1.4.1/railties/lib/rails/application/configuration.rb:418`)
beside the module. `paths["config/database"]` lists `config/database.ts` (or
its compiled `.js`) first and `config/database.yml` second, and
`databaseConfiguration` / `loadDatabaseYaml` read the first that exists, the
`.yml` through `ActiveSupport::ConfigurationFile.parse`. Psych answers a
ruby-compat `Hash`, and `_toPlainObject` turns it into the plain object root
CLAUDE.md, "A Ruby Hash is a plain object unless it needs a `Hash` feature",
gives every configuration hash. `trails new` still
writes `config/database.ts`. Keys are the camelCase ones `HashConfig` reads
in either file (`migrationsPaths`, `idleTimeout`), so a `database.yml` copied
from a Rails app has its snake_case keys renamed by hand; nothing translates
them. Ruled by the operator on 2026-12-14.

## A sqlite `db:drop` in a read-only directory fails upstream too (`dbs_test.rb`'s bad permissions)

`test "db:drop failure because bad permissions"`
(`vendor/rails/v8.1.4.1/railties/test/application/rake/dbs_test.rb:251-259`)
expects `Couldn't drop`, but SQLite opens the database in WAL mode, which needs
to write `-wal` / `-shm` beside it, so connecting in a `chmod 0555` directory
raises `SQLite3::ReadOnlyException` before `drop` runs. Rails 8.0.5.1 fails the
test the same way as a non-root user, and its `Process.uid == 0` guard skips it
only as root. The test is parked as `it.skip` under a `PERMANENT-SKIP:` line
citing this section. Ruled by the operator on 2026-11-25.

## A generated file is TypeScript (`assert_file`'s Ruby text)

A trails generator or rake task writes TypeScript where Rails writes Ruby
(`app/controllers/application-controller.ts`, `db/schema.ts`). A Rails assertion
on the Ruby text of such a file is ported as the same assertion on the
TypeScript text: `class ApplicationController < ActionController::Base` is
`export class ApplicationController extends ActionController.Base {`, and a `#`
comment is a `//` comment. Its expected-value token can never match the Rails
one, so the assertion carries a receipt citing this section. Ruled by the
operator on 2026-12-03.

## A framework package is not stubbed per app (`add_gem_stub`)

`add_gem_stub` (`vendor/rails/v8.1.4.1/railties/test/isolation/abstract_unit.rb`)
puts a fake gem first on the app's load path, so the framework's own
`require "mini_magick"` loads the fake. A trails framework package imports its
dependencies from its own `node_modules`, not the app's, so an app cannot
replace the copy activestorage loads. The two `engine_integration_test.rb`
tests that stub mini_magick 5.0.1 (`:37`, `:47`) are parked as `it.skip` under
a `PERMANENT-SKIP:` line citing this section. Ruled by the operator on
2026-12-07.

## A ported gem's Rails-version probe reads the mirrored version (`Trails.RAILS_VERSION`)

`Rails::VERSION` (`vendor/rails/v8.1.4.1/railties/lib/rails/gem_version.rb:9-16`)
ports as `Trails.VERSION`, trails' own npm version (`0.1.0-alpha…`). A gem that
probes the Rails version to pick an arm (devise's
`vendor/devise/v5.0.4/test/rails_app/config/boot.rb:11-21` and
`lib/generators/active_record/devise_generator.rb:86`) is asking which Rails
API it runs against, and trails' own version answers every `>= 7` probe
`false`. So a probe in a ported gem keeps its Rails body and reads
`Trails.RAILS_VERSION`, the `MAJOR` / `MINOR` / `TINY` / `PRE` / `STRING` of
the Rails tree trails mirrors: `Rails::VERSION::MAJOR` is
`Trails.RAILS_VERSION.MAJOR`, `Rails.version` is `Trails.RAILS_VERSION.STRING`
and `Rails.gem_version` is `new Gem.Version(Trails.RAILS_VERSION.STRING)`.
`Trails.VERSION`, `Trails.version()` and `Trails.gemVersion()` stay trails' own
version, for trails' own banners and generated files.
`packages/trailties/test/version.trails.test.ts` holds the constant to the
vendored `rails` ref. Ruled by the operator on 2026-12-09.

## A framework's load hooks have run by the end of boot (`ActiveSupport.on_load`)

In Rails an `on_load` block runs when its framework class is first referenced,
because Zeitwerk or `autoload` evaluates the class body at that moment, and that
can be after boot: `ActiveJob::Base`'s options are read at its first reference
(`vendor/rails/v8.1.4.1/activejob/lib/active_job/railtie.rb`), and both
`on_load(:action_view)` blocks that clear `DetailsKey`
(`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch.rb:160`,
`vendor/rails/v8.1.4.1/actionmailer/lib/action_mailer.rb:110`) run inside the first
request. trails loads a framework class by an ES import, so
`runLoadHooks("active_job", Base)` has run before the initializers do, and an
`onLoad` block runs where it is registered. No `on_load` block of a framework
class waits for a first reference after boot, and trails adds no lazy loader to
make it wait.

A Rails test that turns on that later moment ("ActiveJob::Base.retry_jitter can
be set by config",
`vendor/rails/v8.1.4.1/railties/test/application/configuration_test.rb:3615-3621`;
"template digests are cleared before a request",
`vendor/rails/v8.1.4.1/railties/test/application/per_request_digest_cache_test.rb`)
is parked as `it.skip` under a `PERMANENT-SKIP:` line citing this section.

So is a test that turns on an `on_load` block reading what `config/initializers`
set. `active_record.set_filter_attributes` and `action_dispatch.configure`
register a plain `onLoad`, which runs before those files do, so
`filter_parameters` and `default_headers` reach `Base.filterAttributes` and
`Response.defaultHeaders` only when `config/application.ts` or an environment
file sets them. "filter_attributes include filter_parameters" and
"config.action_dispatch.default_headers can be set in an initializer and is
applied to responses" are parked. Deferring the two blocks to the autoloader's
setup was rejected by the operator on 2026-12-17.

So the application generator writes Rails' `filter_parameter_logging.rb` list
(`vendor/rails/v8.1.4.1/railties/lib/rails/generators/rails/app/templates/config/initializers/filter_parameter_logging.rb.tt`)
into `config/application.ts`, and the generated
`config/initializers/filter-parameter-logging.ts` holds only a comment saying
so. In the initializer the list would not reach `Base.filterAttributes`, and
inspecting a record would print its password and token columns. Ruled by the
operator on 2026-12-17.

## A generated Ruby module is its directory (`wrap_in_modules`, `module_namespacing`)

Rails wraps generated code in `module Foo … end`
(`vendor/rails/v8.1.4.1/railties/lib/rails/generators/rails/plugin/plugin_generator.rb:405-412`,
`vendor/rails/v8.1.4.1/railties/lib/rails/generators/base.rb:294-310`). A value-bearing
`export namespace` is not erasable syntax, and a generated app sets
`erasableSyntaxOnly`. So the module is the file's directory, as Zeitwerk names it:
`wrapInModules` and `wrapWithNamespace` emit the code unwrapped, and the files sit
under the namespace's directory (`lib/bukkits/engine.ts` defines `Bukkits::Engine`).
A reader names the module with `constGet(TopLevel, "Bukkits")`. Ruled by the operator
on 2026-12-18.

A plugin's `lib/<name>.ts` sets up `Registry.loaderForPackage` for its package,
ignores `lib/assets`, `lib/generators` and `lib/tasks`, and eager loads the rest of
`lib/`, which creates `Bukkits` from `lib/bukkits/` before `engine.ts` reads it. Its
`require`s of `version` and `engine` go through `Kernel.require`, so they reach
the loader's module instances under any host. `bin/trails` loads only `ENGINE_PATH`, as Rails'
`bin/rails.tt` does, so `engine.ts` opens its module itself: `rbDefineModule("Bukkits")`
(`rb_define_module`, `vendor/ruby/v3.3.11/class.c:1087`) answers the module the loader made, or
makes it, and `constSet` seats `Engine` on it. The loader then descends into the module it finds.

`requireApplicationBang` loads `ENGINE_PATH` with `Kernel.require` and `APP_PATH` with `loadIseqEval`, where
Rails `require`s both (`vendor/rails/v8.1.4.1/railties/lib/rails/command/actions.rb:14-15`). `Kernel.require`
imports a file under a URL of its own. `lib/<name>.ts` requires the engine the same way and gets that instance,
but `config/environment.ts` imports `./application.ts` statically, so a required `APP_PATH` would evaluate and
register the application twice.

## A non-isolated engine's generated class reads its parent through the loader (`ApplicationController` in a `--full` plugin)

In a non-isolated engine, `class DashboardController < ApplicationController`
(`vendor/rails/v8.1.4.1/railties/lib/rails/generators/rails/controller/templates/controller.rb.tt`)
names a constant the engine does not define: Rails' autoload resolves it in the host
application (`vendor/rails/v8.1.4.1/railties/test/plugin_helpers.rb:39-42`). A relative
`import` cannot name a host the engine does not know. So where `ENGINE_ROOT` is set
and the generator is not namespaced, the controller, scaffold controller and model
templates read the parent from Zeitwerk with `constGet(Object, "ApplicationController")`,
typed as the framework base (`ActionController.Base`, `ActiveRecord::Base`). The host's
`app/` is eager loaded with the engine's, as the same main loader's roots. The job and
mailer generators need no such arm: they write `application-job.ts` /
`application-mailer.ts` into the engine when it is missing, as Rails does
(`vendor/rails/v8.1.4.1/activejob/lib/rails/generators/job/job_generator.rb:24-25`,
`vendor/rails/v8.1.4.1/actionmailer/lib/rails/generators/mailer/mailer_generator.rb:16-17`).

`bin/trails test` hands off to Vitest workers (§ "`TestUnit::Runner.run` launches
Vitest"), which do not inherit the `ENGINE_ROOT` `bin/trails` set. `Runner.run` passes it
in the environment and `test-help` seats it before `maintain_test_schema!`, so
`load_schema!` runs `bin/trails db:test:prepare` from the engine root
(`vendor/rails/v8.1.4.1/activerecord/lib/active_record/migration.rb:776-784`), as Rails' in-process Minitest does.

## Rails API-doc tooling is not ported (`Rails::API::Task`, `RDoc::Generator::API`)

`railties/lib/rails/api/task.rb` and `api/generator.rb` build the Rails
repository's own API documentation with SDoc and RDoc. They ship inside
railties but document the Rails repo, not an application. trails' API docs
are built by its own TypeDoc pipeline (`packages/website`), which is not a
mirror of either class. Both files' unported-files rows are permanent, as
Trilogy's are.

## CI holds trailties at 100% parity (`parity-ratchet.json`)

CI's "Trailties 100% parity gate" step (`pnpm parity:test:ratchet --package
trailties`, `packages/parity/lib/test-compare/package-ratchet.ts`) reads
`{ "complete": true }` in `packages/trailties/parity/parity-ratchet.json` and
fails when any of these holds:

- `parity:test` reports a Miss, a Desc (wrong describe) or a Move (wrong file),
  or a Rails test file with no trails file;
- `parity:api` reports a Miss, a file with no trails file, a misplaced file,
  or an inheritance or arity mismatch;
- a skipped or todo test or suite under `packages/trailties/test` (`it.skip`,
  `test.skip`, `describe.skip`, their `.each` forms, `it.todo`, `it.fails`,
  `xit`, `ctx.skip()`, `it.skipIf(true)`, `it.runIf(false)`) has no
  `PERMANENT-SKIP:` line, or one that cites no document section by name.
  `BLOCKED: <story-id>` is refused too: port the test;
- a row that takes part of trailties out of the comparison has no `PERMANENT:`
  in its reason: an `unportedFiles` row, a global or scoped skip, an arity
  override, or a class in `inheritanceSkipClasses` or `rubyOnlyClasses`. A global
  skip counts for each name trailties defines and does not score, so its
  `method_missing` and module-hook definitions stay scored (`hookDefinition`).

A runtime condition, `it.skipIf(<condition>)` or `ctx.skip(<condition>)`, is a
lane gate, not a skip, and passes.

The web-console tests of `app_generator_test.rb` are `PERMANENT-SKIP` here and
belong to RFC 0250, which un-skips them when it ports the gem.

Run the step locally after `pnpm parity:api` and `pnpm parity:test`, which write
the outputs it reads.

The receipt is read as `parity:test` reads it (`skipReceipt`,
`extract-ts-core.ts`): upward past blank lines and one-line `it.skip(...)`
siblings to the nearest comment block. So a one-line skip added below a
receipted run inherits that run's receipt. Give every new skip its own comment
line.

A Rails bump that adds methods or tests raises Miss, which no bump ledger
covers, so its flip PR ports them.
