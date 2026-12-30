# actionpack — Claude guide

Rules that bind inside `packages/actionpack`, and the action-name rule that
actionview and trailties follow from here. The repo-wide rules are in the root
[CLAUDE.md](../../CLAUDE.md), which keeps every heading below as a pointer so
code citations of the form `CLAUDE.md, "Section title"` resolve.

## `ParamsWrapper::ClassMethods#inherited` runs at a subclass's first `_wrapper_options` read

Rails' `inherited` (`actionpack/lib/action_controller/metal/params_wrapper.rb:244-251`)
runs when a controller subclass is defined: when the inherited options' `format`
is non-empty it dups them, sets `klass` to the subclass and assigns them. The
own-property guard (docs/porting/class-model.md § "`inherited` is deferred to own-property memo
guards") is `deferInherited` (`metal/params-wrapper.ts`), which wraps the
`_wrapperOptions` class reader on `Base` and `API`: a subclass's first read runs
`inheritedParamsWrapper`, the ported body, once.

One ordering differs. A subclass defined while its parent's `format` is empty,
and first read after the parent calls `wrap_parameters`, gets its own dup, where
Rails' definition-time call was a no-op and leaves it on the parent's options. A
subclass read before the parent enables wrapping stays on the parent's options,
as in Rails. `params-wrapper.trails.test.ts` pins both.

## An action's name is its method's name (`AbstractController::Base#action_methods`)

In Rails the action IS the method: `def next_bundle` defines the action
`next_bundle`, and one string names both in a route, a test, a callback's
`only:` list and a log line. A JS method is camelCase, so the method is
`nextBundle`, and the port has to choose which spelling an action goes by.

**The action goes by its method's name, and only that.** `action_methods`
answers the method names as they are declared, `process` records the name it is
given and looks up the method of exactly that name, and nothing on the dispatch
path converts a spelling. So `to: "stories#nextBundle"`, `get("nextBundle")`,
`only: "nextBundle"` and `action_name === "nextBundle"`. The underscored name
`next_bundle` names no action unless a method is literally called that. The
operator set this (reversing trails#8573, which had made `action_name` the
Rails spelling): an application names its own methods, and two spellings for
one action with a conversion between them was rejected in favour of one rule.

**A non-action helper is `_`-prefixed or `#private`.** Rails' `action_methods`
is `public_instance_methods(true) - internal_methods`
(`actionpack/lib/abstract_controller/base.rb:77-108`), so a `private def` helper
is never an action. TypeScript's `private` keyword leaves nothing at run time
(docs/porting/visibility.md, "Method visibility is compile-time only"), so a `private` method is
listed by `actionMethods()` and dispatchable through a dynamic `:action`
segment. A controller's helper is written `_setPost()`, which a callback can
still name (`beforeAction(":_setPost")`), or as an ES `#setPost()` method, which
is not on the prototype at all; `actionMethods()` and `isAvailableAction()` skip
both (`abstract-controller/base.trails.test.ts`).

**A mixed-in module's `protected` and `private` methods are not actions.** The
two sections of a `defineModule` body stand for Ruby's `protected` and `private`,
and `actionMethods()` leaves their names out, as `public_instance_methods` does.
So `GET /posts/authorize` finds no action in a controller that includes
`Pundit::Authorization`. The cost: a controller that overrides such a name still
has it left out, although a Ruby override written under `public` would be an
action, so an action cannot be named after one (`authorize`, `policies`). The
operator accepted this on 2026-12-23 (RFC 0416).

**What lives in a file is kebab-case.** A template's file name and a
lazy-lookup locale key are the action's name in kebab-case: the action
`nextBundle` renders `next-bundle.html.tse` and scopes `t(".title")` by
`controller.next-bundle.title`, matching the kebab-case file names of a trails
application throughout (`stories-controller.ts`). The operator set this too.
The name is converted with `dasherize(underscore(name))` only where an action
name becomes a file name or a locale key, and each site carries
`@inventedArm underscore — PERMANENT` and `@inventedArm dasherize — PERMANENT`:

- `ImplicitRender#defaultRender` and `#methodForAction`
  (`action-controller/metal/implicit-render.ts`; `implicit_render.rb:38-64`)
- `EtagWithTemplateDigest#pickTemplateForEtag`
  (`action-controller/metal/etag-with-template-digest.ts`)
- `ActionView::Rendering#_processRenderTemplateOptions`
  (`actionview/lib/rendering.ts`), which covers `render action:` and the action
  name used as a partial's name
- `AbstractController::Translation#translate`'s lazy-lookup scope
  (`abstract-controller/translation.ts`)
- `RouteInfo#viewPath` (`trailties/lib/commands/unused-routes.ts`)
- `ActionMailer::Base#collectResponsesFromTemplates`
  (`actionmailer/lib/base.ts`; `base.rb:1002-1013`), which also dasherizes the
  default `mailer_name` directory, as `localPrefixes` does

The DIRECTORY a controller's templates are looked up in is kebab-case too.
`ViewPaths::ClassMethods#localPrefixes` (`actionview/lib/view-paths.ts`; Rails'
`local_prefixes`, `view_paths.rb:75-77`) returns the controller path dasherized,
namespaces kept: `Admin::StoryPagesController` renders from `admin/story-pages/`.
It carries `@inventedArm dasherize — PERMANENT`. `controller_path` itself stays
underscored: it names the controller in routes and URL generation, where a
hyphen is not legal. Three more sites follow that directory: the scaffold's view
generator (`trailties/lib/generators/tse/scaffold/scaffold-generator.ts`) writes
to the dasherized `controllerFilePath()` while `controllerFilePath` and
`controllerI18nScope` stay underscored; `partialPath`
(`actionview/lib/renderer/abstract-renderer.ts`) dasherizes the directory part
of a record's `to_partial_path` and leaves the partial's own name alone
(`line_items/line_item` is found at `line-items/_line_item`), carrying
`@inventedArm dasherize — PERMANENT`; and `_impliedLayoutName`
(`actionview/lib/layouts.ts`; `layouts.rb:345-347`) returns the controller path
dasherized, so the implied layout is `layouts/admin/story-pages`. That last one
carries no `@inventedArm` receipt and must not be given one: the arm-throw gate
does not compare that declaration and fails a tag on it as stale. This paragraph
is its record until story
`invented-arm-receipt-is-rejected-on-declarations-the-comparison-omits` makes
the pair comparable. Because the implied name is dasherized,
`_writeLayoutMethod` tests Rails' `/\blayouts/` (`layouts.rb:286`) against the
name underscored again: a `-` ends a word where the `_` it stands for does not,
so the dasherized `render-action-with-both-layouts/basic` would read as already
under `layouts` and drop the prefix. A layout the application names itself is
looked up as written.

`trails-tsc`'s view compiler follows the same rule when it works out which
template a controller's `render` call names (`trails-tsc/lib/build-views.ts`):
the enclosing method's name, or a literal `action:`, in kebab-case; a literal
`template:` as written. The conversion sits at these call sites and not inside
the template resolver, because the resolver is also handed names an application
wrote out in full (`render template: "shared/line-item"`), which are looked up
as written.

Consequences for a ported test: where Rails' test says `get :hello_world`, the
port says `get("helloWorld")`, the fixture it renders implicitly is
`hello-world.html.erb`, and an assertion on a string that embeds the action
name (a log line, a generated URL) expects the method's spelling. A template
named explicitly (`render template: "test/hello_world"`) is looked up as
written.

This is ratified repo-wide here by the operator.

## A `null` positional keeps its url-helper slot (`UrlHelper#handle_positional_args`)

Rails' `handle_positional_args`
(`actionpack/lib/action_dispatch/routing/route_set.rb:290-316`) removes every
`inner_options` key from `path_params`, then merges `inner_options` over the
positional values. In Ruby, `product_path(nil, "id" => "url-tested")` still
fails generation, because the String key `"id"` is not the Symbol `:id` the
positional `nil` fills
(`actionpack/test/dispatch/routing_test.rb:5101-5104`).

A Ruby Symbol is a JS string (§ "A Ruby Symbol is a JS string, never a JS
`Symbol`" in the root CLAUDE.md), so trails has one key `id` for both. One of
the two Ruby calls has to lose. The operator ruled on 2026-10-14 (trails#8906)
that **only a `null` positional is kept**: it claims its slot, and an option of
the same name does not override it. A non-null positional behaves as in Rails.
The cost is that `productPath(null, { id: "1" })` raises where Rails' Symbol-key
`product_path(nil, id: "1")` answers `/products/1`.

`handlePositionalArgs` carries `@inventedArm block — PERMANENT` against this
section. This is ratified here by the operator.

## System testing runs on Vitest (`SystemTestCase`, `SystemTesting::*`)

Rails' system-testing files (`action_dispatch/system_test_case.rb`,
`action_dispatch/system_testing/**`) hand driver, server, session and
screenshot state to a third-party browser-session library. **trails does not
port that library, vendor it, or use any of its names, registries or
environment variables.** The operator ruled this on 2026-10-15 (RFC 0166).
It is an operator ruling, not a TypeScript language shortcoming.

Each call into that library is ported onto the Vitest, Vite or Playwright
mechanism that holds the same fact:

| Rails fact                                              | trails carrier                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------- |
| driver registration under `name` (`driver.rb:41`)       | module-private launcher memo in `driver.ts`, keyed by `name`    |
| current driver (`driver.rb:81`)                         | `SystemTestCase.driver` (`.name`)                               |
| application (`system_test_case.rb:129`)                 | Rack app mounted in an in-process Vite dev server               |
| server choice and silence (`server.rb:25`)              | Vite dev server, `logLevel: "silent"` from `Server.silencePuma` |
| always include port (`server.rb:29`)                    | the Vite server's resolved URL                                  |
| server host and port (`system_test_case.rb:168-169`)    | Vite `server.host` / `server.port`                              |
| app host (`system_test_case.rb:185`)                    | configured host, else the Vite server URL, else `DEFAULT_HOST`  |
| screenshot save path (`screenshot_helper.rb:95`)        | `ScreenshotHelper.screenshotDirectory`, seeded from `inject`    |
| inline screenshot env (`screenshot_helper.rb:122`)      | `RAILS_SYSTEM_TESTING_SCREENSHOT` only                          |
| session reset (`setup_and_teardown.rb:16`)              | close the test's browser context in `afterTeardown`             |
| test `metadata` (`screenshot_helper.rb:57`)             | the Vitest task's `meta`                                        |
| driver path (`browser.rb:65-74`, `Service.driver_path`) | `serviceDriverPath` in `browser.ts`, keyed by browser type      |

Rules that follow:

- **Test code runs in a Node Vitest worker**, not in Vitest browser mode. A
  system test reads and writes records between browser steps, and the app
  server runs in the same worker so the test's fixture transaction is visible
  to the browser's requests, as Puma's shared connection gives Rails.
- **The interaction surface is Vitest's**: a Playwright `page`, whose
  locators are the API Vitest browser mode exposes, and `expect.element`. No
  finder, matcher or action DSL is ported from the library Rails includes.
- **The screenshot directory is a setting, not a config read.** Vitest does
  not serialize `browser.screenshotDirectory` to a worker, and a value read
  through `inject` cannot be changed by a test, where Rails' test sets the
  save path and restores it (`screenshot_helper_test.rb:40-49`). So
  `ScreenshotHelper.screenshotDirectory` holds it, seeded from
  `inject("screenshotDirectory")`.
- **webrat follows the same rule.** A gem test written against webrat
  (devise's integration tests) is not given a webrat port, a vendored webrat,
  or a webrat-named helper. It runs no browser: it stays an `IntegrationTest`
  and queries the last response with `@testing-library/dom`, per
  [CONTRIBUTING.md § "Porting a webrat call"](../../CONTRIBUTING.md#porting-a-webrat-call).
  Ruled by the operator on 2026-12-11.
- **The library's name is a token rename**, `capybara` → `vitest` in
  `TOKEN_RENAMES`, so a Rails test name that spells it credits at the Vitest
  spelling, as `erb` → `tse` does.

Members and arms that exist only to serve this carry
`@noRailsEquivalent PERMANENT` / `@inventedArm … PERMANENT` receipts against
this section. A new instance is not a new decision to argue.

## A cache-backed session is prewarmed and peeked (`Session::CacheStore#prepare_session`)

Superseded. The heading is kept so citations resolve. The session now loads
lazily, as Rails does: `Request::Session#load_for_read!` calls `load!`, which
calls the store's `load_session`
(`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/request/session.rb:255-282`),
on the first `session[...]` read. A cache-backed store's `find_session` reads
`ActiveSupport::Cache::Store`, which is async in trails, so every
`Request::Session` accessor (`get`, `set`, `fetch`, `dig`, `hasKey`, `keys`,
`values`, `toHash`, `update`, `delete`, `clear`, `isEmpty`, `idWas`) is async
and awaited at its call site. The same holds for what reads through it:
`request.flash` and a controller's `flash` / `notice` / `alert` answer a
promise, and so do `formAuthenticityToken` and the CSRF token chain under it.
Templates compile to async functions (`actionview/lib/template/handlers/tse.ts`),
so a view awaits them like any other helper. `Session::CacheStore` has no
`prepareSession` override and nothing is prewarmed. The original ruling
(2026-10-16, trails#8997) was lifted by the operator on 2026-11-20 once
templates became async.

## Request params are a null-prototype plain object (`ParamBuilder#make_params`)

Rails' `make_params` answers `ActiveSupport::HashWithIndifferentAccess.new`
(`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/http/param_builder.rb:163-165`).
trails' `makeParams` answers `Object.create(null)`, and `paramsHashType`
accepts a null-prototype or plain object. A params hash is keyed by the
request's own strings, so the String/Symbol folding is the identity.
A null prototype keeps a `__proto__` or `toString` param from reaching
`Object.prototype`. The two `assert_instance_of` assertions in
`dispatch/param_builder_test.rb:15,21` are re-scored as an assertion that the
prototype is `null`, by rows in `packages/actionpack/parity/assertion-receipts.ts`
citing this section. There is no story to make params a
`HashWithIndifferentAccess`.
Ruled by the operator on 2026-10-18, closing story
`param-builder-make-params-is-hash-with-indifferent-access` as PERMANENT.

## `$!` is passed explicitly, and a response body is iterated async (`BadRequest#initialize`, `Response#each`)

Ruby sets `$!` for the length of a `rescue`, so a constructor called there can
read the exception being handled with no argument:
`ActionController::BadRequest#initialize`
(`vendor/rails/v8.1.4.1/actionpack/lib/action_controller/metal/exceptions.rb:10-13`)
is `super(msg)` and then `set_backtrace $!.backtrace if $!`. JS has no
equivalent: a `catch` binds its exception to a local only, and no hook runs on
entry to a `catch` that could seat a carrier. **The exception being rescued is
passed as a trailing `errinfo` parameter.** `excSetupMessage(mesg, errinfo)`
(`ruby-compat/lib/exception.ts`) is the shape for `raise`'s implicit `cause:`,
and `new BadRequest(msg, errinfo)` is the shape for a constructor that reads
`$!`. A carrier that every rescue site has to set would be an invented call at
each site, and would still be wrong as soon as an `await` interleaved two
handlers.

Rails' `RackBody#each` and `Response#each`
(`action_dispatch/http/response.rb:77-82`, `:540-542`) are synchronous, because
a Ruby server iterates the body on the thread that waits for `Live::Buffer`'s
queue. A Node handler cannot block its thread, so trails' Rack handlers write a
body with `for await` (`packages/rack/lib/handler/node.ts`), and a streamed
body yields chunks as a `Live::Buffer` receives them. **`each` stays ported at
its Rails name, and a body also answers `Symbol.asyncIterator`** (and
`Symbol.iterator` where Rails' `each` is reached by a sync caller). Those
protocol members are how a JS caller spells `body.each do |chunk|`. A
sync-only protocol would have to buffer a whole live stream before its first
byte was written.

Both are genuine language shortcomings, ratified repo-wide here. The members
and parameters that serve them carry `@noRailsEquivalent PERMANENT` /
`@missingRailsCall … PERMANENT` receipts against this section.

## DOM testing is HTML5 only (`Rails::Dom::Testing.default_html_version`)

rails-dom-testing picks `Nokogiri::HTML4` or `HTML5` parser classes by
`default_html_version`, which defaults to `:html4`
(`vendor/rails-dom-testing/v2.3.0/lib/rails/dom/testing.rb:12,19-48`). A Rails 7.1+
app sets it to `:html5` through the gem's railtie (`railtie.rb:7-10`,
`railties/lib/rails/application/configuration.rb:274`). `@blazetrails/nokogiri` is
backed by parse5 and has no HTML4 parser. **trails' DOM testing is HTML5 only**:
`Testing.defaultHtmlVersion` defaults to `:html5`, no railtie copies
`domTestingDefaultHtmlVersion`, and the `:html4` arm of `chooseHtmlParser` raises
`NotImplementedError` where Rails' arm returns `Nokogiri::HTML4`. Ruled by
the operator on 2026-10-15 (trails#8947). There is no story to add an HTML4 parser.

## A colon-leading route path is a Symbol (`Mapper#map_match`'s `path_types`)

`Mapper#map_match` (`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/routing/mapper.rb:2131-2163`)
groups its paths by class: a String is a path (`post ":action"` draws
`/:action(.:format)` with a dynamic segment), a Symbol is an action
(`post :action` draws `/action(.:format)`, `path_for_action`, `:2056-2064`).
A route is code-only, and in a code-only position a Ruby Symbol is a
colon-leading JS string (root CLAUDE.md, § "Ruby idioms that do not translate
literally"), so the two are one JS value at the Mapper's signature, and
`mapMatch` reads `/^:\w+[?!=]?$/` as the Symbol arm.

So a String path that starts with `:` is written with its leading slash:
Rails' `post ":action", to: ...`
(`actionpack/test/dispatch/request/multipart_params_parsing_test.rb:162`) is
`this.post("/:action", { to })`. `Mapping.normalize_path` (`mapper.rb:116-117`, called at `:2210`)
draws both spellings as the same route. Ruled by the operator on 2026-11-06.

## A trailing options object is the keywords (`Mapper`'s deprecated positional Hash)

Rails 8.1's route helpers take keywords, and still accept a trailing options
Hash, which warns and is copied into them (`assign_deprecated_option` /
`assign_deprecated_options`,
`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/routing/mapper.rb:667-684`).

- `mount` and both `namespace`s name that Hash in a slot of its own
  (`deprecated_options = nil`, `:605`, `:1097`, `:1775`). Both slots are
  ported, so a caller passes `undefined` for the deprecated one:
  `this.mount(Engine, undefined, { at: "/blog" })`,
  `this.namespace("admin", undefined, { path: "sekret" }, block)`. An object in
  the deprecated slot warns and works, as in Rails.
- `get`, `post`, `patch`, `put`, `delete`, `options`, `connect`, `scope`,
  `resource`, `resources` and `match` take it from a splat
  (`grep(Hash).any? && extract_options!`). A trailing JS object there is both
  Ruby's Hash and its keywords, so no call can reach the arm: the object is the
  keywords, and nothing warns. A keyword carrier was rejected, since every
  route file would have to wrap its options.

This is a genuine language shortcoming. Ruled permanent by the operator on
2026-12-17.

## `method_missing` definers in this package

Class-specific rules under docs/porting/dispatch.md § "Ruby protocol methods with a different JS
mechanism"; its cross-table rules and
[docs/method-missing-definers.md](../../docs/method-missing-definers.md) apply too.

- `action_dispatch/testing/integration.rb` holds two definers.
  `Integration::Runner` is a module carrying `respondToMissing` /
  `methodMissing` as named methods, so a class that includes it on its own
  answers `respond_to?` for the session's names but has no trap.
  `IntegrationTest` splices the Proxy into its own prototype chain above the
  `Runner` link.
- `action_dispatch/system_test_case.rb`: `SystemTestCase` splices the Proxy above
  its own prototype. It answers a name `url_helpers` responds to, on a
  constructed test only, so a read off the prototype builds no `url_helpers`.
