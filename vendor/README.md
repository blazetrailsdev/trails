# vendor/

Upstream Ruby source mirrors used by `api-compare`, `test-compare`, and
schema-parity tooling.

- `sources.ts` — declarative registry. Single source of truth for which
  gems we mirror and at what version.
- Per-source, per-version subdirs (`rails/v8.1.4.1/`, `rack/v3.2.8/`,
  `ruby/v3.3.11/`, …) are gitignored shallow clones of the upstream repo at
  the pinned tag. The version directory is `versionDir(ref)` in `sources.ts`
  — the tag with `_` normalized to `.`, so MRI's `v3_3_11` lands at
  `ruby/v3.3.11/` (RFC 0159). They land here via the unified fetcher (wave 2).
- `sources.lock.json` (committed, wave 2) records resolved git SHAs for
  reproducibility.

## `vendor/ruby/` — the MRI read-anchor

`vendor/ruby/` is a clone of `ruby/ruby` pinned to **`v3_3_11`**
(`1f2d15125a2dc701e1822ed2900eb17899500ec7`). It exists so the MRI C symbols
that the ruby-compat ports cite are readable in-tree — `rational.c`
(`nurat_s_canonicalize_internal`, `nurat_add`, `float_to_r`), `range.c`
(`range_include_internal`, `str_upto_each`), `re.c` (`rb_reg_s_quote`),
`object.c` (`rb_equal`).

### Why not a newer ref

The pin is deliberately not the newest release. An anchor is only useful if it
is the build the citations were authored against, and the four cited files
churn across minors:

| vs the pin                         | `rational.c` `range.c` `re.c` `object.c` |
| ---------------------------------- | ---------------------------------------- |
| `v3_3_12` (newest on the 3.3 line) | zero diff — byte-identical               |
| `v3_4_10` (newest stable)          | +581 / -285                              |

So bumping to current stable would leave a reviewer chasing
`range_include_internal` through code `ruby-compat/lib/range.ts` was never
written against.
The host toolchain is `ruby 3.3.11 (2026-03-26 revision 1f2d15125a)` — the SHA
this ref resolves to — and `packages/date/lib/date.ts:1229-1231` states its
claim as "on ruby 3.3.11".

`.github/workflows/ci.yml:1413,1686,1799` pin `ruby-version: "3.3"`, which
floats to the newest patch on that line, so it constrains the line rather than
the patch; since `v3_3_12` is byte-identical here, the two are interchangeable
for this anchor and `.11` wins only as the revision the host and the date port
name.

The `date` gem keeps its own `v3.5.1` ref; interpreter and gem refs move
independently.

It is **never enrolled in `parity:api`** (`compareApi: false`) — MRI's surface
is C and `extract-ruby-api.rb` globs `**/*.rb`, so it would extract nothing
from the files every citation points at, and there is no `packages/ruby/src`
workspace dir to key a package onto. `compareTests` is off too, pending the
RFC 0129-ruby-compat `ruby-spec-behavioural-enrollment` story, which enrolls
the in-tree `spec/ruby/` mirror of the ruby/spec suite (which is why no
separate `ruby/spec` clone is needed).

**Clone cost:** a `--depth=1` clone of `v3_3_11` is **130 MiB** on disk (20 MiB
of it `.git`) and takes ~5-8s — larger than `vendor/rails` at ~53 MiB, and
each worktree symlinks it rather than re-cloning. No `--filter=blob:none` or
sparse checkout is needed, so the fetcher is unchanged.

## `vendor/rack-session/` — the Rack::Session anchor

Rack 3 moved `Rack::Session` out of Rack into its own gem, so `vendor/rack`
(pinned at `v3.2.8`) has no `lib/rack/session/` and `packages/rack` correctly
mirrors that absence. Rails still depends on the gem — `add_dependency
"rack-session", ">= 1.0.1"`
(`vendor/rails/v8.1.4.1/actionpack/actionpack.gemspec:40`), and
`vendor/rails/v8.1.4.1/Gemfile.lock:426` resolves rack-session (2.1.2) — and
`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/middleware/session/abstract_store.rb`
opens with `require "rack/session/abstract/id"`. This clone is what those
citations resolve against: `SessionId` at `abstract/id.rb:21`, `SessionHash`
`:50`, `Persisted` `:239`, `PersistedSecure` `:460`, `ID` `:499`, `Pool`
`pool.rb:26`, `Cookie` `cookie.rb:91`.

`packages/rack-session` ports the gem, and both `compareApi` and `compareTests`
are on.

## `vendor/rack-test/` — the Rack::Test anchor

`rack-test` is a declared runtime dependency of actionpack — `add_dependency
"rack-test", ">= 0.6.3"`
(`vendor/rails/v8.1.4.1/actionpack/actionpack.gemspec:41`), and
`vendor/rails/v8.1.4.1/Gemfile.lock:429` resolves rack-test (2.2.0) — and the `Rack::Test` citations in
`packages/actionpack/lib/action-dispatch/testing/integration.ts:1065-1070`,
`.../action-controller/test-case.ts:670` and
`.../action-dispatch/testing/test-process.ts:63,88` resolve against this clone:
`Session` at `lib/rack/test.rb:53`, `Error` `:45`, `Cookie`
`test/cookie_jar.rb:10`, `CookieJar` `:134`, `Utils` `test/utils.rb:5`,
`UploadedFile` `test/uploaded_file.rb:14`, `Methods` `test/methods.rb:24`.

Its `libEntryFile` is the one thing that differs from `rack` / `rack-session`.
Those two point `libPath` at the module root specifically to _exclude_ the
entrypoint shim beside it; rack-test's `lib/rack/test.rb` is not a shim but 382
lines defining the gem's central `Session` class, so the module root stays the
`libPath` for path mapping and the entry file is recovered through
`libEntryFile` — the mechanism `arel` uses for `activerecord/lib/arel.rb`.
`testPath` is `spec`, not `test`.

`compareTests` is **on**: test-compare tolerates a package with no
`packages/<name>/src`, so the gem's 8 spec files / 234 tests are read and simply
match nothing yet, and `parity:test`'s totals are unmoved.

`compareApi` is off, and unlike rack-session's that is a hard mechanical block
rather than a policy: `extract-ts-api.ts` refuses to measure a package whose
`dist` is absent (`packages/rack-test — NotBuilt`, `build-freshness.ts:168-185`),
so turning it on fails `pnpm parity:api` outright rather than printing a 0% row.
The Ruby half is ready — `extract-ruby-api.rb` reports 5 classes, 4 modules, 90
public methods over this clone — so the blocker is only the missing TS
workspace, which RFC 0137's `enroll-rack-test-in-compare-tooling` creates.

## `vendor/rack-cache/` — the Rack::Cache anchor

`rack-cache` is not a gemspec dependency of actionpack or railties; the Rails
repo's own `Gemfile:19` asks for `gem "rack-cache", "~> 1.2"`, and
`vendor/rails/v8.1.4.1/Gemfile.lock:420` resolves rack-cache (1.17.0). Rails reaches it from
`actionpack/lib/action_dispatch/http/rack_cache.rb` and
`railties/lib/rails/application/default_middleware_stack.rb:37-40`, and those
citations resolve against this clone. It is cloned from git rather than
RubyGems because the `.gem` ships no `test/`. As with rack-test,
`lib/rack/cache.rb` is not a shim (`Rack::Cache.new`, `:42-44`), so it is
recovered through `libEntryFile`. `compareTests` is on (10 files, 226 tests,
matching nothing yet). `compareApi` is off for rack-test's reason: the Ruby half
is ready (23 classes, 5 modules, 158 public methods), but `extract-ts-api.ts`
refuses a package with no `dist`. RFC 0168's
`enroll-rack-cache-in-compare-tooling` creates the TS workspace and flips it on.

## `vendor/rack-timeout/` — the Rack::Timeout anchor

rack-timeout is no dependency of Rails; `packages/rack-timeout` ports it whole.
It is pinned at **`v0.7.0`**, the newest release, and cloned from git because
the `.gem` ships no `test/`. `lib/rack-timeout.rb` is the gem's entry file
rather than a member of `lib/rack`, so it is recovered through `libEntryFile`.

## `vendor/rack-contrib/`, `vendor/csshttprequest/`, `vendor/ruby-prof/` — the rack-contrib anchors

rack-contrib is no dependency of Rails; `packages/rack-contrib` ports it whole.
It is pinned at **`v2.5.0`**, the newest release, and cloned from git because
the `.gem` ships no `test/`. Two gems its `Gemfile` names have no other port:

- `csshttprequest` (**1.0.3**, published as `nbio-csshttprequest`) is one method,
  ported beside its only caller in `packages/rack-contrib/lib/csshttprequest/`.
- `ruby-prof` (**2.0.5**) is a C extension. Node's inspector stands in for it, so
  neither compare flag is on: `packages/rack-contrib/lib/ruby-prof.ts` holds the
  `Profile` and the printers `Rack::Profiler` can pick.

## `vendor/puma/` — the Puma anchor

`puma` (**8.0.2**) is vendored so that the code ported from it can cite a pinned file. The
gem is not ported: `packages/rackup` carries parts of `lib/puma/cluster.rb`,
`cluster/worker.rb`, `cluster/worker_handle.rb`, `configuration.rb`, `dsl.rb`, `plugin.rb` and `plugin/tmp_restart.rb`, and `node:http` is the
server. Both comparisons are off. Puma's cluster tests (`test/test_integration_cluster.rb`)
boot the `puma` binary and read its output, so `cluster.trails.test.ts` and
`dsl.trails.test.ts` in `packages/rackup/test/` cover the ported settings in-process.

## `vendor/dalli/` — the Dalli anchor

Dalli is the memcached client `ActiveSupport::Cache::MemCacheStore` builds
(`vendor/rails/v8.1.4.1/activesupport/lib/active_support/cache/mem_cache_store.rb:62-64`),
and rack-attack's `DalliProxy` and rack-cache's memcached stores wrap it.
`vendor/rails/v8.1.4.1/Gemfile.lock` resolves dalli (4.3.3); the anchor is
pinned at **`v5.5.0`**, the newest release, because every `Dalli::Client` call
`mem_cache_store.rb` makes (`new`, `get`, `set`, `add`, `delete`, `incr`,
`decr`, `get_multi`, `flush_all`, `stats`, `with`) survives 5.0, which removed
only the binary protocol and SASL (`CHANGELOG.md`). Rails' own
`mem_cache_store_test.rb:22` subclasses `Dalli::Protocol::Binary` for a test
double; that double is a test-only shape, not a library call.
`@blazetrails/dalli` ports the client surface and speaks to memcached through
npm `memjs` until the protocol layer is ported.

## `vendor/html5lib-tests/` — nokogiri's tree-construction data

`vendor/nokogiri/v1.19.7/test/html5/test_tree_construction.rb` generates its
tests from `test/html5lib-tests/tree-construction/*.dat`. That directory is a git
submodule, which the fetcher does not check out, so the submodule is its own
source, pinned at the commit nokogiri records
(`git -C vendor/nokogiri/v1.19.7 ls-tree HEAD test/html5lib-tests`). Move the two
refs together. It holds no Ruby, so `packages` is empty and no gate compares it.

## `vendor/zeitwerk/` — the Zeitwerk anchor

Railties asks for `zeitwerk ~> 2.6`
(`vendor/rails/v8.1.4.1/railties/railties.gemspec:46`), and
`vendor/rails/v8.1.4.1/Gemfile.lock:676` resolves zeitwerk (2.8.1). RFC 0213 ports it as
`@blazetrails/zeitwerk`, which `compareApi` and `compareTests` measure.

## `vendor/bcrypt-ruby/` — the BCrypt anchor

`has_secure_password` reaches the `bcrypt` gem —
`BCrypt::Engine::MIN_COST`, `BCrypt::Engine.cost` and `BCrypt::Password.create`
at `vendor/rails/v8.1.4.1/activemodel/lib/active_model/secure_password.rb:206-207`.
`vendor/rails/v8.1.4.1/Gemfile:35` declares `gem "bcrypt", "~> 3.1.11"`, and
`vendor/rails/v8.1.4.1/Gemfile.lock:143` resolves bcrypt (3.1.22). The port is
`packages/bcrypt`, over the `bcryptjs` npm client where the gem calls its C
extension (`__bc_crypt`, `__bc_salt`).

**The backend is `bcryptjs`, and that is settled** (operator decision on
trails#8402): the gem's own `ext/mri/crypt_blowfish.c` is not ported.
`bcryptjs.hashSync` takes a JS string and UTF-8 encodes it, which fixes three
differences from the gem:

- `Engine.hash_secret` omits `secret.byteslice(0, MAX_SECRET_BYTESIZE)`
  (`lib/bcrypt/engine.rb:63-64`). A slice that splits a character is not a JS
  string; `bcryptjs` truncates the encoded bytes at 72 itself, which matches
  the gem (`packages/bcrypt/lib/engine.trails.test.ts`).
- A `$2x$` salt raises `Invalid salt revision`, where the gem hashes it.
- A secret holding invalid UTF-8 (`"\xa3"`) cannot be passed at all, so 23 of
  the 68 vectors in `spec/bcrypt/engine_spec.rb:80-155` are not ported; the
  other 45 are.

`compareApi` and `compareTests` are both on. The gem's examples are
`specify "..." do`, which `packages/parity/lib/test-compare/extract-ruby-tests.rb` reads as
it reads `it`.

## `vendor/turbo-rails/`, `vendor/stimulus-rails/`, `vendor/vite_ruby/` — the Hotwire-via-Vite anchors

The hotwire-via-vite RFC ports `turbo-rails` (**2.0.23**), `stimulus-rails`
(**1.3.4**) and two gems from the `ElMassimo/vite_ruby` monorepo, `vite_ruby`
and `vite_rails` (both **3.11.1**). Each is the newest release on rubygems.org
as of 2026-11-12. The monorepo tags each gem separately; `vite_ruby@3.11.1`
is the later tag and leaves `vite_rails/lib` as `vite_rails@3.11.1` released
it, so it pins both. `versionDir` turns its `<gem>@<version>` tag into
`v3.11.1`, the spelling the citation pattern reads.

The JavaScript these gems ship (`turbo-rails/app/javascript/turbo/`, the npm
`@hotwired/turbo-rails`; the monorepo's `vite-plugin-ruby`) is an npm
dependency, not a port. `compareApi` and `compareTests` are off until the RFC
creates each `packages/<name>`.

## `vendor/omniauth/`, `vendor/hashie/` — the OmniAuth anchors

The omniauth-gem-port RFC ports `omniauth` (**2.4.2**) and the part of `hashie`
(**5.2.0**) that `Hashie::Mash` needs. Rails depends on neither, so
`vendor/rails/v8.1.4.1/Gemfile.lock` resolves neither and the RFC is the pins'
authority. Devise's `omniauthable` is the consumer. omniauth 2.4.2 is the newest
release on rubygems.org as of 2026-12-11.

`omniauth` uses hashie only as `Hashie::Mash`: `class KeyStore < ::Hashie::Mash`
(`vendor/omniauth/v2.4.2/lib/omniauth/key_store.rb:5`) and `AuthHash`'s
`subkey_class` (`vendor/omniauth/v2.4.2/lib/omniauth/auth_hash.rb:9-11`). Its
gemspec asks for `hashie >= 3.5.2`
(`vendor/omniauth/v2.4.2/omniauth.gemspec:8`). hashie is held at the
last 5.x. `vendor/devise/v5.0.4/Gemfile:8` asks for omniauth-oauth2, which
reaches hashie through oauth2 and snaky_hash, and snaky_hash's newest release
(2.0.9) requires `hashie < 6`. With hashie 6.0.0, Bundler has to move oauth2 and
snaky_hash back to older releases.

Both suites were run against these pins on ruby 3.3.11: devise 5.0.4's (878 runs)
and omniauth 2.4.2's (579 examples), with no failures.

## `vendor/letter_opener/`, `vendor/letter_opener_web/`, `vendor/launchy/` — the letter_opener anchors

`packages/letter-opener` ports both gems at their newest releases:
`letter_opener` (**1.10.0**) and its browsing interface `letter_opener_web`
(**3.0.0**). By operator ruling, the npm package `open` stands in for their
`launchy` dependency (**3.1.1**), which is vendored to read and not ported:
`packages/letter-opener/lib/launchy.ts` holds `Launchy.open` alone. `rexml` is
activesupport's `rexml/document`.

## `vendor/ember-cli-rails/`, `vendor/ember-cli-rails-assets/`, `vendor/html_page/`, `vendor/terrapin/` — the ember-cli-rails anchors

`packages/ember-cli-trails` ports `ember-cli-rails` (**0.14.4**, which has no tag, so its
`ref` is the release commit), `ember-cli-rails-assets` (**0.9.2**) and their `html_page`
dependency (**0.1.0**) whole. `terrapin` (**1.1.1**) is vendored to read:
`packages/ember-cli-trails/lib/terrapin.ts` holds `CommandLine#command` alone.

## `vendor/lograge/`, `vendor/lines-ruby/`, `vendor/logstash/` — the lograge anchors

`packages/lograge` ports `lograge` (**0.16.0**). The gem's runtime dependency,
`request_store`, is mapped onto `IsolatedExecutionState` and not vendored
(`packages/lograge/CLAUDE.md`). lograge's `Lines` and `Logstash` formatters load
two optional gems, which `packages/lograge` carries: `lines` (**0.9.1**) and `logstash-event`. The latter is five files
that `logstash-event.gemspec` picks out of logstash, so `vendor/logstash/` is
logstash **1.2.2**, the tag whose gemspec builds the newest release on
rubygems.org (1.2.02).

## `vendor/rails-i18n/` — the rails-i18n anchor

RFC 0422 ports `rails-i18n` (**8.1.2**) to `packages/trails-i18n`, with two
gems its specs use, `i18n-spec` (**0.6.0**) and `iso` (**0.4.0**). Rails depends
on none of them, so the RFC is the pins' authority.

`scripts/generate-trails-i18n-locales.ts` writes the modules under
`packages/trails-i18n/lib/rails/` from `rails/`. On a bump, run it again; it
fails on a Ruby file whose shape it does not know.

## `vendor/paper-trail/` — the paper_trail anchor

RFC 0415 ports `paper_trail` (**17.0.1**) to `packages/paper-trail`. Its two
runtime dependencies are `activerecord`, which is `packages/activerecord`, and
`request_store`, which is mapped onto `IsolatedExecutionState` and not vendored
(`packages/paper-trail/CLAUDE.md`).

## `vendor/rotp/` — the ROTP anchor

rotp is no dependency of Rails; `packages/rotp` ports it whole, command line
tool included, and RFC 0419 (`devise-two-factor-gem-port`) is its pin's
authority. It is pinned at **`v6.4.0`**, the newest release.

## `vendor/kaminari/` — the Kaminari anchor

RFC 0283 (`pagy-kaminari-port`) ports Kaminari **1.3.3** to `packages/kaminari`. The
repository holds four gems (`kaminari-core`, `kaminari-activerecord`, `kaminari-actionview`
and the `kaminari` umbrella), and the one package is all of them. Their tests are in
`kaminari-core/test`.

## `vendor/inertia_rails/` — the inertia_rails anchor

RFC 0282 (`inertia-rails-port`) ports inertia_rails **`v3.24.0`** to `packages/inertia`, and is
its pin's authority. Its suite is RSpec under `spec/`, with one Minitest file under `test/`.

## `vendor/state-machines/` — the state_machines anchor

RFC 0432 (`state-machines-gem-port`) ports the state_machines family, and is its pins'
authority. `packages/state-machines` is the core gem, **`v0.306.0`**, which has no runtime
dependency. `state-machines-activemodel` (**`v0.300.0`**), `state-machines-activerecord`
(**`v0.305.0`**) and `state-machines-audit-trail` (**`v4.1.0`**) are ported by the packages of the
same names, and `state-machines-rspec` (**`v0.6.0`**) by `packages/vitest-matchers`.
`packages/state-machines-diagram` ports the parts of `state-machines-diagram` (**`v0.4.0`**) and of
`diagram` (**`v0.4.0`**, from `seuros/diagram-ruby`) that draw a state diagram.
`packages/state-machines-graphviz` ports `state-machines-graphviz` (**`v0.3.0`**).
`ruby-graphviz` is GPL-2.0 and is never vendored.

## `vendor/strong-migrations/` — the strong_migrations anchor

RFC 0420 ports `strong_migrations` (**3.0.0**) to `packages/strong-migrations`. Its one
runtime dependency is `activerecord`, which is `packages/activerecord`.

## `vendor/aasm/` — the aasm anchor

RFC 0461 ports `aasm` (**6.0.0**) to `packages/aasm`, less its Sequel, Mongoid, Dynamoid,
NoBrainer, Redis and RubyMotion files. Its one runtime dependency is `concurrent-ruby`, whose
`Concurrent::Map` is in `packages/ruby-compat`. Its suite is RSpec under `spec/`, with one
Minitest file under `test/`. It is cloned from git because the `.gem` ships neither.

## `vendor/cbor/` — the cbor anchor

`packages/cbor` ports `cbor` (**0.6.2.2**) whole: the gem `webauthn` reads attestation objects
and COSE keys with. The repository has no tags, so `ref` is the commit that set the version.
The gem is a C extension; its own `doclib/` lists every method in Ruby, and `parity:api`
compares against that.

## `vendor/webauthn/`, `vendor/cose/` — the webauthn anchors

RFC 0480 ports `webauthn` (**3.5.2**) to `packages/webauthn`, less its Android SafetyNet
statement, and `cose` (**1.4.0**), which reads its keys, to `packages/webauthn/lib/cose`, less
the HMAC and symmetric keys. Both are cloned from git because the `.gem`s ship no `spec/`.

## `vendor/tpm-key_attestation/`, `vendor/openssl-signature_algorithm/` — the TPM anchors

RFC 0480 ports `tpm-key_attestation` (**0.14.3**) to `packages/tpm-key-attestation`, and
`openssl-signature_algorithm` (**1.3.0**), its one runtime dependency besides `bindata` and
`openssl`, to `lib/openssl/` in the same package, less `Ed25519`. The TPM vendors' root
certificates in `packages/tpm-key-attestation/lib/certificates` are byte-for-byte copies.

## `vendor/android_key_attestation/` — the android_key_attestation anchor

RFC 0480 ports `android_key_attestation` (**0.3.0**) whole to `packages/android-key-attestation`.
It has no runtime dependency.

## `vendor/discard/` — the discard anchor

`packages/discard` ports `discard` (**2.0.0**) whole. Its one runtime dependency is
`activerecord`, which is `packages/activerecord`. It is cloned from git because the `.gem`
ships no `spec/`.

## `vendor/devise-two-factor/` — the devise-two-factor anchor

RFC 0419 ports `devise-two-factor` (**6.4.1**) to `packages/devise-two-factor`.
The RSpec shared examples it ships in `lib/devise_two_factor/spec_helpers/` are an
`extraTestPaths` entry, so `parity:test` credits them to the two specs that use
them.

## `vendor/devise-webauthn/` — the devise-webauthn anchor

RFC 0480 ports `devise-webauthn` (**0.6.0**) to `packages/devise-webauthn`, less its
importmap set-up. Its other runtime dependency is `webauthn`, above.

## `vendor/redis-client/` — the redis-client anchor

RFC 0408 ports `redis-client` (**0.32.0**), the client under `redis` 6.1.1, to
`packages/redis-client`. Its one runtime dependency is `connection_pool`, which is
`packages/connection-pool`. The repository also holds the `hiredis-client` gem, a C
driver that is not ported.

## `vendor/oauth2/`, `vendor/snaky_hash/`, `vendor/auth-sanitizer/`, `vendor/omniauth-oauth2/` — the OAuth 2 anchors

RFC 0413 ports `oauth2` (**2.1.0**) with the two gems it needs, `snaky_hash`
(**2.0.9**) and `auth-sanitizer` (**0.2.7**), to `packages/oauth2`, and
`omniauth-oauth2` (**1.10.2**) to a package of its own. The published `oauth2`
and `omniauth-oauth2` gems ship no tests, so each source comes from its Git tag.
`oauth2` 2.1.0 requires `snaky_hash >= 2.0.9` and `auth-sanitizer >= 0.2.5`, and
`snaky_hash` 2.0.9 accepts hashie below 6, which the vendored 5.2.0 meets.

## `vendor/omniauth-google-oauth2/`, `vendor/omniauth-facebook/`, `vendor/omniauth-github/`, `vendor/omniauth-auth0/`, `vendor/omniauth-gitlab/`, `vendor/omniauth-entra-id/` — the OmniAuth provider anchors

Six strategies that extend `omniauth-oauth2`'s, each ported to a package named
after its gem. RFC 0451 § 3 vendors them together; the RFC that ports each one is
its pin's authority.

| Source                   | Version | RFC  |
| ------------------------ | ------- | ---- |
| `omniauth-google-oauth2` | 1.2.3   | 0451 |
| `omniauth-facebook`      | 11.0.0  | 0448 |
| `omniauth-github`        | 2.0.1   | 0449 |
| `omniauth-auth0`         | 3.2.0   | 0446 |
| `omniauth-gitlab`        | 4.2.0   | 0450 |
| `omniauth-entra-id`      | 3.1.1   | 0447 |

`omniauth-entra-id` is pinned to a commit because 3.1.1 was published without a
Git tag. The commit is the merge that released it, and its `lib/` matches the
published gem.

`compareApi` and `compareTests` are off for a source until its package exists. The
PR that creates the package turns them on.

## `vendor/omniauth_openid_connect/`, `vendor/openid_connect/`, `vendor/rack-oauth2/`, `vendor/json-jwt/`, `vendor/swd/`, `vendor/webfinger/` — the OpenID Connect anchors

RFC 0452 ports `omniauth_openid_connect` (**0.8.2**) to
`packages/omniauth-openid-connect`. Its five runtime gems are vendored so that
the behaviour the strategy sees can be checked against their source, and are not
ported: npm `oauth4webapi` and `@blazetrails/jwt` do their work behind small
adapters in that package. Their `unportedFiles` rows are in
`packages/omniauth-openid-connect/parity.config.ts`.

## `vendor/omniauth-saml/`, `vendor/ruby-saml/` — the SAML anchors

RFC 0453 ports `omniauth-saml` (**2.2.5**) to `packages/omniauth-saml`, and sets both
pins. The published gem leaves out `spec/support`, which holds the fixtures, so the
source comes from its Git tag. `ruby-saml` (**1.18.1**), the library under the
strategy, is vendored for reference and is not ported: npm `@node-saml/node-saml`
and the adapter in `packages/omniauth-saml/lib/ruby-saml/` do its work. The four
schema files that the package ships are copies of `ruby-saml`'s, written by
`packages/omniauth-saml/scripts/minify-schemas.mjs`. ruby-saml's `unportedFiles`
rows are in `packages/omniauth-saml/parity.config.ts`.

## `vendor/omniauth-rails_csrf_protection/` — the OmniAuth CSRF anchor

The omniauth-gem-port RFC also ports `omniauth-rails_csrf_protection`
(**2.0.1**), the gem that verifies Rails' CSRF token on OmniAuth's request
phase. Rails does not depend on it, so the RFC is the pin's authority. It is a
Railtie and one class, `TokenVerifier`
(`vendor/omniauth-rails_csrf_protection/v2.0.1/lib/omniauth/rails_csrf_protection/token_verifier.rb:19`),
and its gemspec asks for `omniauth ~> 2.0`, which the omniauth pin satisfies.

`compareTests` is off until the RFC ports the upstream tests, which boot a
Rails app with OmniAuth.

## `vendor/flipper/` — the flipper anchor

RFC 0407 ports `flipper` (**1.5.1**), the feature-flag gem. Rails does not
depend on it, so the RFC is the pin's authority. The one repository publishes
the core gem, plus separate gems for several storage adapters, the UI, the API
and the Cloud client; all of them share `lib/flipper`, so they are one package
here. The generators sit outside it, in `lib/generators`, and come in through
`extraLibPaths`. The suites are RSpec under `spec` and Minitest under `test`
and `test_rails`.

## Scoping a Rails bump (dry run)

Scope any bump, Rails or a gem, with the dry run (RFC 0191 § 7):

```sh
pnpm parity:bump:dry-run --source <name> --ref <tag>
```

It fetches the candidate beside the active version, runs every gating step of
ci.yml's `rails-comparison` job against the active manifests and then against
the candidate's, and writes the versioned report to
`vendor/<source>/bump-ledger/reports/<source>-<from>-<to>.<date>.json` (commit
it), plus the ledger seed, the attribution of every new gate row and the size
tables under `packages/parity/lib/output/bump-dry-run/<source>@<ref>/`. It needs a
clean tracked tree, restores every tracked file from `HEAD` when it finishes,
and refuses a run that left one changed. Commit or set aside your work before
starting it. Run `API_COMPARE_FORCE=1 pnpm parity:api --calls` first: the
active pass reads the cached Ruby manifest, and a stale one aborts it with
"`@inlinedFrom` names no Ruby body" (RFC 0191 retrospective).

The `Upstream drift` workflow dry-runs up to five newer tags a week that no hold
stops and that have no report yet, and links each report from the "Upstream
drift" issue. Commit the report you act on. The artifact expires.

The dry run supersedes hand-running `parity:api:drift` for scoping. The drift
report (`pnpm parity:api:drift --ref <tag>`, writing
`output/version-drift.json`) is still there for a method-level read of the
Rails API alone: classes added and removed, signature, visibility and call-set
deltas, each flagged `ported`, and the `addedPackages` / `removedPackages`
delta of the monorepo's gemspecs. The diff core is
`packages/parity/lib/api-compare/version-diff.ts`.

## Upgrading a source (bumping `ref`)

Each source's clones live in version directories (`vendor/<source>/<version>/`,
RFC 0159), so a candidate version can sit on disk beside the active one while
the upgrade is scoped. The active version is always `versionDir(ref)` of the
`ref` in `sources.ts`; nothing else is.

### Minor and patch bumps

A patch bump (`v8.0.2` → `v8.0.5.2`) and a minor bump (`v8.0` → `v8.1`) run
the same nine steps. They differ in size, and size decides the shape:

- **Fits one PR.** If the dry run's seed and the fixes for every red fit the
  PR ceiling, the bump is one PR with no ledger file: pin floor, flip, recite,
  converge and re-pin every drifted body, in separate commits (zeitwerk
  `v2.7.3`, trails#10621). Most gem patch bumps are this shape.
- **Does not fit.** The flip PR seeds a bump ledger, and burn-down stories in
  their own RFC clear it, one PR per package (rails `v8.0.5.2`,
  trails#10554). A minor Rails bump is always this shape: `v8.1.4` moves 187
  arel tests on its own.

A minor bump also moves Rails' version constants and usually adds or removes
whole gems (`addedPackages` / `removedPackages` in the drift report); a patch
bump inside a line moves only `TINY` / `PRE`.

### The runbook

1. **Resolve the target.** For Rails, check that the target line is inside Rails'
   maintenance window (<https://rubyonrails.org/maintenance>); a line past
   its security support takes its last release and no more.
   A gem has no maintenance window; its target is the version the
   dependent-source rule below names. `git ls-remote --tags <url> '<tag>*'`
   (for Rails, `'v<major>.<minor>*'`), and record the tag and
   its `^{}` commit SHA (the `^{}` line is the commit an annotated tag
   points at, and is what `sources.lock.json` locks). Read the tag's
   `Gemfile.lock` and every `*.gemspec` diff against
   `vendor/sources.lock.json`.
   **The dependent-source rule:** every other source moves to what the target
   Rails `Gemfile.lock` resolves, unless the pin is already at or past it.
   **Gemspec floors are the one way a gem is forced to move with Rails**: a
   `Gemfile.lock` version is a convenience, but a runtime-dependency floor
   (`rails-html-sanitizer >= 1.7.2`, which in turn forces
   `loofah >= 2.25.3` and `nokogiri >= 1.19.5`) is a requirement. Note every
   forced gem; it is bumped first in step 9.
2. **Fetch beside and dry-run.**
   `pnpm vendor:fetch --source <name> --ref <tag>` clones
   `vendor/<name>/<versionDir(tag)>/` without touching the lockfile, and no
   `--print-*` manifest answers it, so every gate keeps measuring the active
   version. Then `pnpm parity:bump:dry-run --source <name> --ref <tag>`
   ([above](#scoping-a-rails-bump-dry-run)). Put its tables in the upgrade
   RFC and commit its report. For a hand read,
   `git diff --no-index --stat vendor/<name>/<old>/<lib> vendor/<name>/<new>/<lib>`,
   narrowed to the files trails ports.
3. **Entry.** For Rails, RFC 0191 § 4's criteria: the dry run reports no red
   outside the ledger, every gate is green on `main`, zero unpinned matched
   bodies. **Retake the pin floor on the old ref**, as late as possible:
   For Rails, `pnpm parity:api:pins:all`. For a gem,
   `pnpm tsx packages/parity/lib/api-compare/body-pins.ts --pin-all --source <name>`,
   which pins only that source's packages and touches no other source's
   pins or bump ledger. `git diff --stat` should show only
   `packages/<pkg>/parity/body-pins.json`, with additions only. **If the bump will need a
   ledger, the floor merges in its own PR before the flip**:
   `parity:api:pins:ledger` recomputes the seed from the base branch's pins,
   so a floor and a ledger seed in one PR do not agree
   (`lint-bump-ledger.ts`, trails#10577). A bump with no ledger carries the
   floor as its first commit.
4. **Flip PR**, in separate commits:
   - `ref: "<tag>"` in `vendor/sources.ts`, then
     `pnpm vendor:fetch --source <name>`, which adopts the candidate from
     step 2 and re-locks `vendor/sources.lock.json` to the new SHA. Run
     `pnpm vendor:mirrors` and commit the rewritten `mirrors` fields;
     Preflight's "Package mirrors fields" step fails a bump that skips it.
     `mirrors` names the ref the gates measure against, not a finished
     burn-down.
     In the same commit, set `version` to the new version directory in the
     `sources` entry of every `packages/*/parity.config.ts` (and
     `examples/**/parity.config.ts`) naming the source: `checkPackageSources`
     refuses to load the root `parity.config.ts` until they all agree.
   - The npm pins that follow the ref, in every manifest that declares them,
     then `pnpm install` and `pnpm papers --write`. `scripts/deps/coupled-pins.test.ts`
     and `scripts/deps/coupled-trix-pin.test.ts` fail a flip that leaves one
     behind:
     - `rails`: `@rails/actioncable`, `@rails/actiontext` and
       `@rails/activestorage`, at the version Rails' releaser gives the tag
       (`v8.1.4.1` is `8.1.401`).
     - `lexxy`: `@37signals/lexxy`, at the ref's version, and `trix` in
       `packages/lexxy`, at the version the ref's
       `test/dummy/app/views/trix_posts/_form.html.erb` loads.
   - The dry-run report and, if one is needed, the seeded ledger
     (`vendor/<source>/bump-ledger/pairs/<package>.json` and `<source>.tests.json`).
   - `pnpm vendor:recite --check`, saved as
     `vendor/<source>/bump-ledger/reports/<source>-<from>-<to>.recite-check.txt`, then
     `pnpm vendor:recite`, as its own commit, so a reviewer reads it as the
     mechanical rewrite it is.
   - **Re-read every citation in `vendor/sources.ts`, `vendor/sources.test.ts`
     and this file**, as a commit after the recite. They are inside the
     citation gate, so the recite re-versions them, and that is all it does.
     A `Gemfile.lock:<line>` citation moves with every bump, and the version
     it says the line resolves may have changed with it. In
     `vendor/sources.ts`, `vendor/sources.test.ts` and this file each one is
     written `Gemfile.lock:<line> resolves <gem> (<version>)`, or
     `Gemfile.lock:<line> requires <gem> (<requirement>) under <parent>` for a
     requirement line, and `pnpm vitest run packages/parity/test/vendor-lock-citations.test.ts`
     (rails-comparison, since it needs the fetched tree) fails on one whose
     line is not that entry, or whose requirement sits under another gem,
     naming the line that is. Still re-read by hand: the reason a version was
     chosen. The
     `v8.0.5.2` flip left 21 of them stale for nine days (trails#10987).
   - `pnpm parity:api:inlined:fix`.
   - Rows the bump makes stale on units outside the ledger, deleted by hand,
     with each gate's `:tighten` command. No reseed, no wider baseline.
   - Regenerated artifacts: the rails-private, deprecation, method-order and
     test-name manifests, the conventions doc, the schema-parity `Gemfile`.
   - Version constants Rails states as literals (each package's
     `gem-version.ts`).
   - Anything a gate still reports on a unit outside the ledger is fixed in
     this PR.
5. **Tag** the flip commit's parent `rails-<old>` (annotated, with the parity
   summary in its message), once the flip has merged; trails squash-merges,
   so the flip has one parent. Tags only: no stable branch until a published
   line needs a backport (RFC 0191 § 5). Gems are not tagged.
6. **Generate** the burn-down stories:
   `pnpm parity:bump:stories --source <name> --from <old> --to <new> --from-tests … --rfc <rfc> --out <dir>`
   writes one story per package, split where a package is too large, into a
   new burn-down RFC. Run `pnpm parity:test -- --missing` at the new ref
   first: a story lists an upstream-added test unless the comparison already
   matches it, and a comparison written without `--missing` has no list to
   check, so the generator refuses it. File each with
   `pnpm tasks new <rfc> <id> --title "<its frontmatter title>" --body-file <file>`:
   `--body-file` reads only the body, so the title is lost without `--title`.
   Write the story ids into the ledger rows.
7. **Burn down.** Each story re-verifies its ledgered bodies against the new
   tree, fixes the port, and runs
   `pnpm tsx packages/parity/lib/api-compare/body-pins.ts --pin <ruby-file>`, which
   deletes the rows it clears (add `--method <ruby-name>`, repeatable, to pin
   only the methods re-read); `pnpm parity:api:pins` shows what is left. Port
   what is new, delete what is gone, and re-read each recited citation from
   the saved `--check` list: `vendor:recite` rewrites only the version
   segment, so a citation that still resolves can name a line whose code
   moved. For `vendor/ruby/`, `ruby-compat-needs-mri-citation` checks the
   file and line range mechanically.
   **A green citation gate is not evidence a port is still faithful**; the
   ledger is the fidelity worklist.
8. **Close.** The ledger is empty and deleted, `pnpm parity:api:pins` shows 0
   DRIFT and 0 STALE, and no `vendor/<name>/<old>/` citation is left
   (`git grep 'vendor/<name>/<old>'`). Then
   `pnpm vendor:fetch --prune --source <name>` deletes everything under
   `vendor/<name>/` but the active version and the tracked `bump-ledger/`,
   including a pre-versioned flat checkout's files, in the main checkout first and then in every other checkout
   that holds its own clone: nothing prunes on its own, and a worktree made
   by `start-worktree.sh` only links to the main checkout's. A worktree
   branched before the flip still reads the old directory, so rebase or
   remove it before pruning. The retrospective is written and the RFC closes.
9. **Dependent sources** by the same steps, gemspec-forced ones first, in
   dependency order (nokogiri before loofah before rails-html-sanitizer),
   then smallest first. Each gem retakes its own floor.

### What the parity gates do across a bump

Without a ledger, a `ref` move reds the per-unit ratchets on every unit whose
upstream changed. The ledger scopes those ratchets off its units, and nothing
else:

| Gate                                                         | Across a bump                                                        |
| ------------------------------------------------------------ | -------------------------------------------------------------------- |
| Body-pins gate                                               | ledgered DRIFT / STALE pairs reported as `ledger` and passed         |
| Bump-ledger gate (`parity:api:pins:ledger`)                  | reds a stale row, a row added without a `ref` move, a seed mismatch  |
| Call, call-argument, ruby-compat-call, receipt-audit ratchet | rows on a ledgered pair not counted                                  |
| Missing-throw arm, extra-surface, parameter, block ratchet   | rows on a ledgered pair not counted                                  |
| Test comparison (gate-mismatch), assertion ratchet           | a ledgered test (`<source>.tests.json`) not counted                  |
| Vendor citations, inlined-from spans                         | made green mechanically in the flip (`vendor:recite`, `inlined:fix`) |
| Class-path table gate                                        | a class a `constant` row names keeps its committed path              |
| Rails-private JSDoc, unbacked-`@internal`, deprecation lint  | a name on a ledgered pair not reported (the manifest's `ledgered`)   |
| Rails-private JSDoc off the ledger, method-order lint        | made green mechanically in the flip (regenerated manifests, autofix) |
| `parity:api` / `parity:test`                                 | move both ways: upstream adds, removes and renames methods and tests |

The ledger rules:

1. **Seeded once, mechanically, by the PR that moves the `ref`**, from the dry
   run's output for the two refs. Row kinds are `drift`, `removed`,
   `signature`, `constant` and `member` for pairs, `changed` and `moved` for
   tests. `constant` (a file constant, class or module) and `member` (a
   bodiless member: an attr reader, a `delegate`, an alias) are the removed
   names no body pin covers; a TS file whose whole Ruby file is gone is
   skipped with its rows. Nobody authors a row.
2. **Only-shrink.** A row may be added only by a commit that also moves that
   source's `ref`.
3. **A row leaves when its unit is re-verified**: `--pin` (or `--prune` for a
   confirmed removal) deletes it, and from that commit every ratchet applies
   to the unit at full strength. A row whose pin already matches is stale,
   and stale is red.
4. **A straddling PR is refused**: one forked before the `ref` move that
   edits `packages/<pkg>/parity/body-pins.json` fails until rebased.
5. **Empty means deleted**, and no trails release is tagged while a ledger
   has rows.

A row is "not yet re-verified", never "accepted" (CLAUDE.md § "A documented
deviation is debt, not permission"). Every other baseline stays
**only-shrink** across a bump: a row the bump makes stale is deleted by hand
and its mark tightened. A method new upstream surfaces as **missing**, never
as extra surface; `parity:api:extra` moves only when a method trails ports is
removed upstream.

### Disk cost

Coexistence costs one extra clone per candidate: ~53 MiB for `rails`, 130 MiB
for `ruby`, under 3 MiB for each gem. Nothing reclaims it until `--prune` runs.

### Build vendor paths through the registry

`packages/parity/lib/vendored-sources.ts` is the only place a vendor path is
built: `versionDir`, `activeVersion`, `vendoredRoot`, `resolvePath` /
`resolveSourcePath` and the `--print-*` manifests. `sources.ts` holds only the
list; `@blazetrails/parity/vendored` is the resolvers bound to it. A script that needs a vendored path asks the registry
(or spawns `pnpm vendor:fetch --print-paths`). Never write a
`vendor/<source>/<version>` literal into code: it silently keeps reading the
old tree after a bump.
