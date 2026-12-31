# Out of scope

## RubyGems is not ported (`Gem::Deprecate`)

RubyGems is Ruby's package manager; trails ships through npm, so a gem body's
RubyGems machinery has no port. `RQRCodeCore::QRCode`'s
`extend Gem::Deprecate` and its `deprecate` call
(`vendor/rqrcode_core/v2.1.0/lib/rqrcode_core/qrcode/qr_code.rb:157-159`) are
omitted, and the method is a plain port, as `Mail::CheckDeliveryParams`' were
until mail 2.9.0 removed that module. ruby-compat keeps only the `Gem::Deprecate.skip`
state `Gem::Version` reads.

## Core extensions are not installed on native prototypes (`config.active_support.bare`)

Rails' `active_support/railtie.rb` requires `active_support/all` unless
`config.active_support.bare`, which reopens `Array`, `String` and the other core
classes (`[1, 2, 3].sample`, `"hello".exclude?`). trails installs nothing on
`Array.prototype`, `String.prototype` or any other native prototype: a core
extension is a free function the caller imports. So `active_support.bare` has
no observable arm, and a Rails test that asserts a core-ext method is present
or absent on a native value
(`vendor/rails/v8.1.4.1/railties/test/application/initializers/frameworks_test.rb:186-201`)
is parked as `it.skip` under a `PERMANENT-SKIP:` line citing this section.

For the same reason a framework is loaded by an ES import, not by a load path:
`use_frameworks`' `$:.reject!`
(`vendor/rails/v8.1.4.1/railties/test/isolation/abstract_unit.rb:558`) has no
port, and a test asserting a framework constant is undefined in a process that
imports it (`frameworks_test.rb:212-216`) is parked the same way.

## Ruby pattern matching has no port (`assert_pattern`, `deconstruct_keys`)

Ruby's `case`/`in` and rightward `=>` pattern matching
(`vendor/ruby/v3.3.11/compile.c`, `iseq_compile_pattern_each`) are syntax: a
pattern binds and destructures through `deconstruct` / `deconstruct_keys` and
raises `NoMatchingPatternKeyError` on a miss. JS has no pattern syntax, and a
pattern written as data or a predicate is a new mini-language Rails readers
would not recognise. **trails does not port Ruby pattern matching**: Minitest's
`assert_pattern` / `refute_pattern` have no trails counterpart, and the
`deconstruct_keys` members already ported (`Date`, `GlobalID`, `URI::GID`,
ruby-compat's `Hash`) stay as plain methods. A Rails test
whose assertions are patterns (`PatternMatchingTestCases`,
`vendor/rails/v8.1.4.1/actionview/test/template/test_case_test.rb:488-515`) is
parked as `it.skip` under a `PERMANENT-SKIP:` line citing this section.

## importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)

A Rails 8 app serves JavaScript through importmap-rails and assets through
propshaft (`railties/lib/rails/generators/app_base.rb`'s `javascript`
default of `importmap`), and an older one through Sprockets
(sprockets-rails). trails ports none of the three. Sprockets was ruled out of
scope by the operator on 2026-11-19; the heading keeps its original wording so
citations resolve. Vite fills both roles,
through ports of the `vite_ruby` and `vite_rails` gems
(`vendor/vite_ruby/v3.11.1/`): `ViteRuby::Config` reads
`config/vite.json`, `ViteRuby::Manifest` resolves entries,
`ViteRuby::DevServerProxy` proxies to the Vite dev server, and
`ViteTrails::TagHelpers` renders the tags. The npm `vite`,
`vite-plugin-ruby`, `@hotwired/turbo-rails` and `@hotwired/stimulus` are
dependencies, not ports.

- The app generator's `--javascript` default is `vite`, and `runJavascript`
  calls `vite:install`. This is a deliberate deviation from
  `app_base.rb`. `importmap` is not offered.
- actionview's `AssetUrlHelper` and `AssetTagHelper` stay faithful and do not
  know about any pipeline. Nothing in actionview names Vite. All Vite
  knowledge lives in `@blazetrails/vite-assets` (the `vite_ruby` port) and
  `@blazetrails/vite-trails`.
- `@blazetrails/vite-assets` and `@blazetrails/vite-trails` handle only the
  app's browser assets, and remain ports of their gems.
  `@blazetrails/vite-plugin-trails` is the one package that hosts a trails
  application in Vite; it may import both. No framework package depends on it
  or imports it statically: for server mode, `trailties/lib/vite-handler.ts`
  finds the copy the application installed and loads it by path. The website
  build imports none of the three. A vitest config imports
  neither port; a generated app's `vite.config.ts` and this repo's
  `vitest.config.ts` import `vite-plugin-trails`, for the application's
  import graph. An ESLint `no-restricted-imports` boundary enforces this.
- `@blazetrails/turbo` and `@blazetrails/stimulus` (the turbo-rails and
  stimulus-rails ports) stay Vite-free. Their `turbo:install` and
  `stimulus:install` port only the non-importmap (jsbundling) branch, and that
  branch targets the vite_rails entrypoint layout: the generated
  `config/vite.json` sets `sourceCodeDir: "app/javascript"`, so the
  templates write `app/javascript/entrypoints/application.js` (one changed
  path segment, receipted).
- trails apps use pnpm. The generated app is a pnpm project
  (`pnpm-lock.yaml`), and the install templates' hard-coded `yarn add`
  becomes `pnpm add`, a receipted one-token change. yarn is not used. The
  templates hard-code pnpm, rather than reusing vite_ruby's lockfile
  detection, so a trails app always gets pnpm and does not depend on which
  lockfile is present. vite_ruby's detection is still ported as written for
  `vite:install`, and it resolves to pnpm in a generated app. The bun arm
  fires only in an app the user has moved to bun (`bun.lockb` present). It
  is kept so the port stays faithful, and a generated app never takes it. `turbo:install` and
  `stimulus:install` pick bun when `using_bun?` is true and node otherwise,
  as upstream does with the importmap arm removed.
- The npm package is `@hotwired/turbo-rails`, as `turbo_with_node.rb` adds
  it. stimulus-rails' node branch is ported verbatim, `Stimulus::Manifest`
  included, so `controllers/index.js` is a static manifest and not an
  `import.meta.glob`.
- `stimulus:install` appends `import "~/controllers"` to the entrypoint
  where `stimulus_with_node.rb:10-12` appends `import "./controllers"`: from
  `entrypoints/`, `./controllers` does not resolve, and vite-plugin-ruby's
  `~` alias names `sourceCodeDir`.
- `trailsPlugin` and `DevServer` (the Rackup handler `vite`) live in
  `@blazetrails/vite-plugin-trails` as supported API, not test
  infrastructure. By default the generated `vite.config.ts` adds
  `trailsPlugin()` with no options, so it supplies the application's import graph under vitest and
  leaves how `trails server` runs unchanged.
- Package and identifier names follow the `rails` → `trails` token rename
  in `docs/ruby-ts-conventions.md`, compound names included: `vite_rails`
  is `@blazetrails/vite-trails` and `ViteRails::*` is `ViteTrails::*`.
  turbo-rails and stimulus-rails drop the suffix and become
  `@blazetrails/turbo` and `@blazetrails/stimulus`, as `bcrypt-ruby` is
  `@blazetrails/bcrypt`. vite_ruby is `@blazetrails/vite-assets`. The Rails
  spelling survives only where text quotes the Ruby side.
- Vite covers CSS as it covers JavaScript: cssbundling-rails is not ported.
  `runCss` keeps `app_base.rb:728-738`'s dispatch, and in a vite app its
  `css:install:<css>` arm (one per `CSS_OPTIONS` entry) is defined by
  `@blazetrails/vite-trails` (`lib/tasks/css.rake.ts`), which adds the npm
  packages Vite needs and imports the stylesheet from the entrypoint.
- In development, `trails server` serves the Rack app through rackup's Node
  handler and does not start Vite; the generated `bin/dev` runs
  `Procfile.dev` (`web:` plus `vite: bin/vite dev`), as Rails 8's jsbundling
  layout runs it through foreman, and `vite_trails.proxy` inserts
  `DevServerProxy` at position 0 when `ViteAssets.isRunProxy()`
  (`vite_rails/engine.rb:6-8`). This is the default. An application may
  instead turn on the server mode of `@blazetrails/vite-plugin-trails`
  (`trailsPlugin({ server: true })`, which
  `trails new --dev-server=in-process` generates): `trails server` then runs
  Vite in process, loads the application through Vite's module runner and
  mounts it as dev-server middleware, so one process serves the Rack app and
  its assets
  ([packages/trailties/CLAUDE.md](../../packages/trailties/CLAUDE.md#the-development-host-may-be-vites-module-runner-servercommandperforms-require-app_path)).
  Both topologies are supported and tested (`scripts/generated-app-smoke.sh`).
  A built application never loads Vite.
- `@blazetrails/vite-trails` also does propshaft's part for a file under
  `app/assets` that no entrypoint names (`lib/assets.ts`): `stylesheetLinkTag`,
  `imageTag` and the other asset helpers resolve it through Vite's manifest or
  the dev server, and `config/trails-vite.json` lists the directories. The
  `app/assets` of every engine is served the same way: `vite_trails.engine_assets`
  hands the directories to the Vite build, where `trailsPlugin` adds their files
  as inputs and records each logical name's file in `manifest-load-path.json`,
  which production reads. `config.railtiesOrder` decides whose file wins, which
  by default is the application's. An app
  made with `--skip-javascript` depends on both packages too, for its
  stylesheets; one made with `--skip-asset-pipeline` as well has neither.
- dry-cli is not ported. `bin/vite` (`ViteRuby::CLI`) is built on
  `@blazetrails/thor`, with the gem's command class names and `call`
  bodies unchanged and one receipt on the base class and option DSL.
- importmap-rails', propshaft's and Sprockets' unported-files rows are
  permanent, as Trilogy's are, and so are railties' asset-pipeline test files
  (`application/sprockets_assets_test.rb`, `assets_test.rb`,
  `asset_debugging_test.rb`), each of which boots an app on Sprockets or
  Propshaft. A Rails test arm that exists only for importmap or propshaft
  is dropped. `vite_hanami`, `vite_padrino` and `vite_plugin_legacy` are not
  ported.

## dalli's wire layer is memjs

`@blazetrails/dalli` is a wrapper over npm `memjs`, which speaks memcached's
binary protocol and owns the socket framing. dalli's own wire layer, the meta
protocol and its pipelining, is not ported (operator ruling, 2026-12-21).

- Not ported, under `vendor/dalli/v5.5.0/lib/dalli/`: `socket.rb`,
  `protocol/meta.rb`, `protocol/connection_manager.rb`,
  `protocol/request_formatter.rb`, `protocol/response_processor.rb`,
  `protocol/response_buffer.rb` and `pipelined_{getter,setter,deleter}.rb`,
  with their unit tests. The members of `protocol/base.rb` and
  `client.rb` that drive meta pipelining or build those objects are scoped
  skips. Both lists are in `packages/dalli/parity.config.ts`.
- `protocol/connection-manager.ts`, `protocol/response-buffer.ts` and
  `protocol/held-replies.ts` were ported before the ruling and stay.
- The code that stands in for the wire layer over memjs carries
  `@noRailsEquivalent PERMANENT`: in `protocol/base.ts`, the members that
  answer for `protocol/meta.rb` (`Base#get`, `Base#set`, `Base#stats`) and the
  frame helpers beside them; in `protocol/connection-manager.ts`, `nextOpaque`,
  which numbers a binary request, and `SocketError`, which marks a failure of
  memjs's socket; in `client.ts`, `pipelinedGets`,
  `pipelinedGetsWithMetadata`, `pipelinedSets` and `pipelinedDeletes`, which
  answer for `PipelinedGetter#process` and `#process_with_metadata`,
  `PipelinedSetter#process` and `PipelinedDeleter#process`, and `keyGrouping`,
  which builds the `KeyGrouping` host they share.
- These `Dalli::Client` methods need the meta protocol or its pipelining
  upstream. RFC 0398 ports each under its Rails name, emulated over memjs's
  binary operations:

  | Method                                                                  | Emulation                                                                                                |
  | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
  | `append`, `prepend`                                                     | the binary append and prepend commands                                                                   |
  | `gat`                                                                   | the binary get-and-touch command                                                                         |
  | `get_multi`, `get_multi_cas`, `set_multi`, `delete_multi`               | keys grouped per server through `Ring`, with the operations issued together                              |
  | `quiet`, `multi`                                                        | the binary quiet opcodes; a `noop` at the end of the block reads and discards the error replies          |
  | `drain_deferred_responses`                                              | reads the replies `quiet` left pending under the `defer_drain` option                                    |
  | `fetch_with_lock`                                                       | a stub taken with `add` under the key itself                                                             |
  | `get_with_metadata`, `get_multi_with_metadata` and their `_result` pair | the value and cas; `hit_before`, `last_access` and `ttl_remaining` are `null`, as only meta reports them |
  | `with_deadline`                                                         | a timer per request, set to the time the deadline has left, fails the memjs socket when it fires         |

- `fetch_with_lock`, and `vivify_ttl` on `get_with_metadata`, read the key and,
  on a miss, `add` an empty stub under it that lives for `lock_ttl` or
  `vivify_ttl`. The client whose `add` succeeds has won; one whose `add` fails
  reads the key again. A reserved bitflag marks the stub, as only meta reports
  that a win was already sent. As upstream, every reader sees the stub as `""`
  with `miss: false`, and a `set`, `delete` or `delete_multi` of the key ends the
  race. Three differences from upstream follow:
  - `recache_threshold` and `recache_ttl` are validated but have no effect: the
    binary protocol does not report an item's remaining TTL, so a value is
    regenerated on expiry, not before it.
  - No client is served a stale value: an expired or deleted item is gone.
  - Under a `namespace`, `fetch_with_lock` stores the value under the key it
    read. Upstream applies the namespace a second time
    (`vendor/dalli/v5.5.0/lib/dalli/client.rb:1115`), so it never reads the
    value back. The difference is permanent (operator ruling, 2026-12-23).
- `p_token` and `l_token` are never sent. Upstream writes them as the meta `P`
  and `L` flags, for a proxy in front of memcached to route on, and the binary
  protocol has no field for them. Every method that takes `req_options`
  upstream accepts them, and rejects a bad one with the upstream
  `ArgumentError`, but a proxy cannot see them.
- A negative TTL is sent as a Unix time long past, because the binary protocol's
  expiry is unsigned and memcached would keep the item. The item expires at once,
  as upstream.
- memjs opens plain TCP sockets only. `socket.rb`'s `Dalli::Socket::UNIX` and
  `Dalli::Socket::SSLSocket` have no counterpart, so connecting to a Unix-socket
  server, or with an `ssl_context`, raises `NotImplementedError`.
- Tombstones (`delete` with `invalidate`) have no emulation: the binary
  protocol cannot express meta's `I` flag, nor the `x` flag of `drop_value`,
  which empties an item and keeps its TTL. The options are validated as
  upstream. A valid `invalidate` or `drop_value` raises `NotImplementedError`,
  so that neither silently becomes a plain delete.
- A request fails once `socket_timeout` passes with no part of a reply to it
  received and none of it sent. memjs drops a reply whose opaque it does not know,
  so such bytes do not extend the wait.
- `Rack::Session::Dalli`
  (`vendor/dalli/v5.5.0/lib/rack/session/dalli.rb`) reads memcached when the
  app first touches the session. A memjs read is async, and rack-session's
  `SessionHash` reads synchronously, so `sessionClass` returns
  `AsyncSessionHash`: `SecureSessionHash` with each reader and writer
  awaiting the load first. An app writes `await session.get("counter")`, as it
  does on ActionDispatch's session.
  - The inherited TypeScript types still read as synchronous. Await the
    predicates too: `isKey`, `isInclude`, `hasKey` and `isEmpty` answer a
    Promise even once the session is loaded, so `if (session.isInclude("x"))`
    compiles and is always true.
  - `toHash` answers a Promise. `update`, `mergeBang` and `replace` on an
    `AsyncSessionHash` await it, and so does `Persisted#prepareSession`. A
    synchronous `SessionHash` cannot: pass it `await other.toHash()`.
  - `ensure_connection_pool_added!` (`dalli.rb:237`) requires the gem when a
    pool option is given. A constructor cannot await an import, so an app that
    passes `poolSize` or `poolTimeout` runs `import
"@blazetrails/connection-pool"` first. Without it the constructor warns
    that connection_pool is not installed, though it may only be unimported,
    and raises `LoadError`.
- An assertion that only the meta wire can satisfy (a request line, a meta
  flag, a pipeline's state) is a `PERMANENT-SKIP` that cites this section. A
  behavior memjs can produce is ported, not skipped.

## tzinfo's zoneinfo reader is not ported (`ZoneinfoDataSource`)

tzinfo reads zones either from the tzinfo-data gem (`RubyDataSource`) or from
the operating system's zone files (`ZoneinfoDataSource`). trails ships the
generated tzinfo-data with `@blazetrails/tzinfo`, so
`DataSource.createDefaultDataSource` always answers a `RubyDataSource`, and the
reader is not ported: `zoneinfo_data_source.rb`, `zoneinfo_reader.rb` and
`posix_time_zone_parser.rb` under
`vendor/tzinfo/v2.0.6/lib/tzinfo/data_sources/`, and `transition_rule.rb` and
`annual_rules.rb` beside them, which model the POSIX-TZ tail of a TZif file for
those three alone.

- `createDefaultDataSource` raises `DataSourceNotFound` when tzinfo-data is
  absent, as the gem does when it finds no zoneinfo directory either.
- `DataSource.set("zoneinfo")` raises `NotImplementedError`.
- A `tc_data_source.rb` test that needs a `ZoneinfoDataSource` is parked as
  `it.skip` under a `PERMANENT-SKIP:` line citing this section.

## Trails installs published versions only (`--edge`, `--main`, `--master`)

`rails new --edge`, `--main` and `--master` write a Gemfile that points at a
branch of the Rails repository
(`vendor/rails/v8.1.4.1/railties/lib/rails/generators/app_base.rb:470-481`).
Bundler finds each gem inside that repository and loads its source. A
`@blazetrails/*` package cannot be installed that way: the repository commits no
`dist`, its packages depend on each other through `workspace:*`, and npm has no
specifier for a directory of a repository. trails does not publish packages from
`main` either. So `trails new` and `trails plugin new` refuse the three flags before they write a
file, and the error names `--dev`, which runs a local checkout.

- `edge_branch`, `GemfileEntry.github` and the "Bundle edge Rails instead"
  comment have no port. `rails_prerelease?` reads `--dev` alone.
- The four tests of the flags in `app_generator_test.rb` are parked as
  `it.skip` under a `PERMANENT-SKIP:` line citing this section.
- Ruled by the operator on 2026-12-30 (RFC 0468).
