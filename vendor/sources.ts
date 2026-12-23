import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Upstream Ruby source registry.
//
// Single source of truth for which upstream gems we mirror, where to fetch
// them from, and where each one's lib/test directories live on disk after
// fetching.
//
// Each entry corresponds to one vendored root at
// `vendor/<source-name>/<versionDir>/` (see `versionDir`). `libPath` /
// `testPath` on each package are relative paths *inside* that root — for
// monorepo origins they reach into the gem subdir
// (e.g. `vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch`).

export interface GitOrigin {
  type: "git";
  url: string;
  ref: string;
}

export interface PackageEntry {
  /** Logical package key; surfaces in api-compare's PACKAGES when compareApi !== false. */
  name: string;
  /** Path relative to the source's vendored root. */
  libPath: string;
  /**
   * The gem's top-level entry file (`activerecord/lib/arel.rb`), relative to
   * the source's vendored root. `libPath` names a DIRECTORY, so the entry file
   * that sits beside it — and defines the gem's own module functions — is
   * outside the extractor's recursive .rb glob and invisible without this. Set it
   * only where that file defines real methods a trails file ports:
   * `active_record.rb` defines the `ActiveRecord` module's `def self.` methods
   * and `singleton_class.attr_*` config seats, ported in
   * `packages/activerecord/lib/active-record.ts`. Without it the file is only
   * scanned for its class, module and constant declarations.
   */
  libEntryFile?: string;
  /**
   * Further lib directories, relative to the source's vendored root, whose
   * `.rb` files map onto the same TS `src/` as `libPath`'s. An engine gem keeps
   * its models under `app/models/<gem>/` beside `lib/<gem>/`, and
   * `app/models/solid_queue/job.rb` ports to `packages/solid-queue/lib/job.ts`.
   * A `/./` segment keeps the directories after it in the recorded path, as
   * rsync -R reads it: `lib/./active_job` records `active_job/batch_id.rb`,
   * which ports to `packages/solid-queue/lib/active-job/batch-id.ts`.
   */
  extraLibPaths?: string[];
  /**
   * The gem's railtie files, relative to the source's vendored root, with the
   * `/./` of `extraLibPaths`. trails ports each one in trailties
   * (`packages/trailties/lib/trailties/<framework>.ts`), because the gem's own
   * package cannot depend on it. So the Ruby extractor records the file under
   * `trailties` and leaves it out of this package, and trailties'
   * `parity.config.ts` names the TS file.
   */
  railtiePaths?: string[];
  /** Path relative to the source's vendored root; omitted = test-compare ignores. */
  testPath?: string;
  /**
   * Further test directories, relative to the source's vendored root, read as
   * more suite roots of the same package. Each must be a sibling of `testPath`:
   * its files are recorded relative to `testPath` (`../api/current_test.rb`)
   * and port to `packages/<pkg>/test/<dir>/` (`test/api/current.test.ts`).
   */
  extraTestPaths?: string[];
  /**
   * Default true. Set to false to vendor the source (so test-compare or other
   * tooling can read it) without including it in the api-compare PACKAGES
   * derivation. Reserved for cases where the extractor can't yet handle a
   * gem's idioms, or where no TS-side package dir exists yet to map onto.
   * Rack and globalid were wired into api-compare in wave 6 (#1589), i18n
   * once packages/i18n existed; today no source sets it.
   */
  compareApi?: boolean;
  /**
   * Why `compareApi` is false, in one sentence. Required whenever it is:
   * `validateSources` refuses an exclusion with no reason, and the package
   * summary appends it to the package's description, so `/packages/<name>`
   * says why its API tile is empty.
   */
  apiExcludedReason?: string;
  /**
   * The `packages/<dir>` that ports this entry, when it is not the entry's own
   * name (`rails-html-sanitizer` → `html-sanitizer`). Read only by the package
   * summary's counterpart lookup; api-compare keys on `name`.
   */
  portedBy?: string;
  /**
   * Default true. Mirror of `compareApi` for test-compare. globalid sets this
   * to false in wave 5 (its tests aren't wired into test-compare yet); wave 6
   * flips it on alongside its api-compare wiring.
   */
  compareTests?: boolean;
  /**
   * Why `compareTests` is false, naming the story that enrolls it. Required
   * whenever it is, the way `apiExcludedReason` is for `compareApi`.
   */
  testsExcludedReason?: string;
}

export interface UpstreamSource {
  /** Source name; used as `vendor/<name>/` directory. */
  name: string;
  origin: GitOrigin;
  packages: PackageEntry[];
}

/**
 * Package names mirror packages/parity/lib/api-compare/config.ts PACKAGES exactly,
 * including the trails-side rename `trailties` (← railties) and the
 * actionpack split into `actiondispatch` / `actioncontroller` /
 * `abstractcontroller` — each pointing at a distinct lib subdir so
 * derived PACKAGES doesn't need an alias table.
 */
export const SOURCES: readonly UpstreamSource[] = [
  {
    name: "rails",
    origin: {
      type: "git",
      url: "https://github.com/rails/rails.git",
      ref: "v8.1.4.1",
    },
    packages: [
      {
        name: "arel",
        libPath: "activerecord/lib/arel",
        // `Arel.sql`, `Arel.star`, `Arel.arel_node?` and `Arel.fetch_attribute`
        // are defined here and ported in `packages/arel/lib/arel.ts`.
        libEntryFile: "activerecord/lib/arel.rb",
        testPath: "activerecord/test/cases/arel",
      },
      {
        name: "activerecord",
        libPath: "activerecord/lib/active_record",
        railtiePaths: ["activerecord/lib/./active_record/railtie.rb"],
        // The `def self.` methods on the `ActiveRecord` module are ported in
        // `packages/activerecord/lib/active-record.ts`.
        libEntryFile: "activerecord/lib/active_record.rb",
        testPath: "activerecord/test/cases",
      },
      {
        // Rails' test-support helpers (`test/support/*.rb`) — DDL/schema-dump/
        // connection helpers our suite ports into
        // `packages/activerecord/test/support/`. A pseudo-package rather than a
        // second root on `activerecord` because api-compare keys one lib dir
        // per package. No `testPath`: these are helpers, not test cases.
        name: "activerecord-test-support",
        libPath: "activerecord/test/support",
      },
      {
        name: "activemodel",
        libPath: "activemodel/lib/active_model",
        railtiePaths: ["activemodel/lib/./active_model/railtie.rb"],
        testPath: "activemodel/test/cases",
      },
      {
        name: "activesupport",
        libPath: "activesupport/lib/active_support",
        railtiePaths: [
          "activesupport/lib/./active_support/i18n_railtie.rb",
          "activesupport/lib/./active_support/railtie.rb",
        ],
        // `ActiveSupport.test_order`, `cache_format_version` and
        // `to_time_preserves_timezone` are defined here and ported in
        // `packages/activesupport/lib/active-support.ts`.
        libEntryFile: "activesupport/lib/active_support.rb",
        testPath: "activesupport/test",
      },
      {
        // testPath is the shared `actionpack/test` root — extract-ruby-tests.rb
        // splits the contents between actiondispatch and actioncontroller via
        // an in-extractor filter (see PACKAGE_TEST_DIRS loop). Pointing at the
        // per-subdir path here would shift Ruby-side relative paths and break
        // matching against TS-side test files.
        name: "actiondispatch",
        libPath: "actionpack/lib/action_dispatch",
        railtiePaths: ["actionpack/lib/./action_dispatch/railtie.rb"],
        testPath: "actionpack/test",
      },
      {
        name: "actioncontroller",
        libPath: "actionpack/lib/action_controller",
        railtiePaths: ["actionpack/lib/./action_controller/railtie.rb"],
        testPath: "actionpack/test",
      },
      {
        name: "abstractcontroller",
        libPath: "actionpack/lib/abstract_controller",
        testPath: "actionpack/test/abstract",
      },
      {
        name: "actionpackversion",
        libPath: "actionpack/lib/action_pack",
      },
      {
        name: "actionview",
        libPath: "actionview/lib/action_view",
        railtiePaths: ["actionview/lib/./action_view/railtie.rb"],
        testPath: "actionview/test",
      },
      {
        name: "actioncable",
        libPath: "actioncable/lib/action_cable",
        libEntryFile: "actioncable/lib/action_cable.rb",
        testPath: "actioncable/test",
      },
      {
        name: "activejob",
        libPath: "activejob/lib/active_job",
        railtiePaths: ["activejob/lib/./active_job/railtie.rb"],
        libEntryFile: "activejob/lib/active_job.rb",
        testPath: "activejob/test",
      },
      {
        name: "actionmailer",
        libPath: "actionmailer/lib/action_mailer",
        railtiePaths: ["actionmailer/lib/./action_mailer/railtie.rb"],
        libEntryFile: "actionmailer/lib/action_mailer.rb",
        testPath: "actionmailer/test",
      },
      {
        name: "activestorage",
        libPath: "activestorage/lib/active_storage",
        libEntryFile: "activestorage/lib/active_storage.rb",
        extraLibPaths: [
          "activestorage/app/models/active_storage",
          "activestorage/app/controllers/active_storage",
          "activestorage/app/controllers/concerns/active_storage",
          "activestorage/app/jobs/active_storage",
        ],
        testPath: "activestorage/test",
        compareApi: true,
        compareTests: true,
      },
      {
        name: "actionmailbox",
        libPath: "actionmailbox/lib/action_mailbox",
        libEntryFile: "actionmailbox/lib/action_mailbox.rb",
        extraLibPaths: [
          "actionmailbox/app/models/action_mailbox",
          "actionmailbox/app/jobs/action_mailbox",
          "actionmailbox/app/controllers/action_mailbox",
          "actionmailbox/app/controllers/rails/conductor",
          "actionmailbox/lib/./generators",
        ],
        testPath: "actionmailbox/test",
        compareApi: true,
        compareTests: true,
      },
      {
        name: "actiontext",
        libPath: "actiontext/lib/action_text",
        libEntryFile: "actiontext/lib/action_text.rb",
        extraLibPaths: [
          "actiontext/app/models/action_text",
          "actiontext/app/helpers/action_text",
          "actiontext/lib/./generators",
        ],
        testPath: "actiontext/test",
        compareApi: true,
        compareTests: true,
      },
      {
        name: "trailties",
        libPath: "railties/lib/rails",
        libEntryFile: "railties/lib/rails.rb",
        extraLibPaths: [
          "activerecord/lib/rails",
          "actioncable/lib/rails",
          "activejob/lib/rails",
          "actionmailer/lib/rails",
        ],
        testPath: "railties/test",
      },
    ],
  },
  {
    name: "rack",
    origin: {
      type: "git",
      url: "https://github.com/rack/rack.git",
      ref: "v3.2.8",
    },
    // libPath points at `lib/rack/` (the Rack module root) for symmetry with
    // how Rails subgems are mapped — see e.g. activerecord/lib/active_record.
    // Bare `lib` would also scan lib/rack.rb (the entrypoint shim).
    packages: [{ name: "rack", libPath: "lib/rack", testPath: "test" }],
  },
  {
    name: "rack-session",
    origin: {
      type: "git",
      url: "https://github.com/rack/rack-session.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:426 resolves rack-session (2.1.2), inside
      // both declared ranges (actionpack `>= 1.0.1`,
      // vendor/rails/v8.1.4.1/actionpack/actionpack.gemspec:40;
      // vendor/rails/v8.1.4.1/Gemfile.lock:566 requires rack-session (>= 2.0.0, < 3)
      // under sinatra).
      ref: "v2.1.2",
    },
    // libPath points at `lib/rack/session/` (the Rack::Session module root)
    // for the same reason `rack` above points at `lib/rack`: bare `lib` would
    // also scan lib/rack/session.rb (the entrypoint shim).
    packages: [
      {
        name: "rack-session",
        libPath: "lib/rack/session",
        testPath: "test",
      },
    ],
  },
  {
    name: "rack-cors",
    origin: {
      type: "git",
      url: "https://github.com/cyu/rack-cors.git",
      // vendor/rails/v8.1.4.1/railties/lib/rails/generators/rails/app/templates/Gemfile.tt:50
      // lists `rack-cors`; v3.0.0 is the latest release on rubygems.org.
      ref: "v3.0.0",
    },
    packages: [
      {
        name: "rack-cors",
        libPath: "lib/rack",
        libEntryFile: "lib/rack/cors.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "rack-protection",
    origin: {
      type: "git",
      // rack-protection is released from the sinatra repository, under
      // `rack-protection/`; v4.2.2 is the latest release on rubygems.org.
      url: "https://github.com/sinatra/sinatra.git",
      ref: "v4.2.2",
    },
    packages: [
      {
        name: "rack-protection",
        libPath: "rack-protection/lib/rack/protection",
        libEntryFile: "rack-protection/lib/rack/protection.rb",
        testPath: "rack-protection/spec",
      },
    ],
  },
  {
    name: "redis",
    origin: {
      type: "git",
      url: "https://github.com/redis/redis-rb.git",
      ref: "v6.1.1",
    },
    packages: [
      {
        name: "redis",
        libPath: "lib/redis",
        libEntryFile: "lib/redis.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "dalli",
    origin: {
      type: "git",
      url: "https://github.com/petergoldstein/dalli.git",
      // v5.5.0 is the latest release on rubygems.org; Rails 8.1.4.1's
      // Gemfile.lock pins 4.3.3. Every Dalli::Client call in
      // activesupport/lib/active_support/cache/mem_cache_store.rb survives 5.0's
      // removal of the binary protocol and SASL.
      ref: "v5.5.0",
    },
    packages: [
      {
        name: "dalli",
        libPath: "lib/dalli",
        libEntryFile: "lib/dalli.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "rack-attack",
    origin: {
      type: "git",
      url: "https://github.com/rack/rack-attack.git",
      // v6.8.0 is the latest release on rubygems.org.
      ref: "v6.8.0",
    },
    packages: [
      {
        name: "rack-attack",
        libPath: "lib/rack",
        libEntryFile: "lib/rack/attack.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "rack-proxy",
    origin: {
      type: "git",
      url: "https://github.com/ncr/rack-proxy.git",
      // vendor/vite_ruby/v3.11.1/vite_ruby/vite_ruby.gemspec:25 declares
      // `rack-proxy >= 0.6.1`; v2.0.1 is the latest release on rubygems.org.
      ref: "v2.0.1",
    },
    packages: [
      {
        name: "rack-proxy",
        libPath: "lib/rack",
        libEntryFile: "lib/rack/proxy.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "rack-test",
    origin: {
      type: "git",
      url: "https://github.com/rack/rack-test.git",
      // vendor/rails/v8.1.4.1/actionpack/actionpack.gemspec:41 declares
      // `add_dependency "rack-test", ">= 0.6.3"`;
      // vendor/rails/v8.1.4.1/Gemfile.lock:429 resolves rack-test (2.2.0).
      ref: "v2.2.0",
    },
    packages: [
      {
        name: "rack-test",
        // `lib/rack/test/` (the Rack::Test module root), the same shape as
        // `rack` and `rack-session` above.
        libPath: "lib/rack/test",
        // Unlike those two, the file beside that root is NOT an entrypoint
        // shim to be excluded: `lib/rack/test.rb` is 382 lines defining
        // `Session` (:53), `Error` (:45), `DEFAULT_HOST` (:33) and
        // `MULTIPART_BOUNDARY` (:36) — the gem's central class. The module
        // root stays the `libPath` for path mapping and the entry file is
        // recovered here, as `arel` does for `activerecord/lib/arel.rb`.
        libEntryFile: "lib/rack/test.rb",
        // rack-test's suite is `spec/`, not `test/`.
        testPath: "spec",
      },
    ],
  },
  {
    name: "warden",
    origin: {
      type: "git",
      url: "https://github.com/wardencommunity/warden.git",
      // warden is not in vendor/rails/v8.1.4.1/Gemfile.lock; the pin's
      // authority is tasks RFC 0220-warden-gem-port (Open question 1).
      ref: "v1.2.9",
    },
    packages: [
      {
        name: "warden",
        libPath: "lib/warden",
        libEntryFile: "lib/warden.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "rack-cache",
    origin: {
      type: "git",
      url: "https://github.com/rack/rack-cache.git",
      ref: "v1.17.0",
    },
    packages: [
      {
        name: "rack-cache",
        libPath: "lib/rack/cache",
        libEntryFile: "lib/rack/cache.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "rackup",
    origin: {
      type: "git",
      url: "https://github.com/rack/rackup.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:431 resolves rackup (2.3.1), required by
      // vendor/rails/v8.1.4.1/Gemfile.lock:94 requires rackup (>= 1.0.0) under railties.
      ref: "v2.3.1",
    },
    // `lib/rackup/` (the Rackup module root), the same shape as `rack`.
    packages: [{ name: "rackup", libPath: "lib/rackup", testPath: "test" }],
  },
  {
    name: "did_you_mean",
    origin: {
      type: "git",
      url: "https://github.com/ruby/did_you_mean.git",
      ref: "v1.6.3",
    },
    packages: [
      {
        // TS-side workspace dir is `packages/did-you-mean/lib`; api-compare
        // derives that from the package name, so use the kebab form.
        name: "did-you-mean",
        libPath: "lib/did_you_mean",
        libEntryFile: "lib/did_you_mean.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "globalid",
    origin: {
      type: "git",
      url: "https://github.com/rails/globalid.git",
      ref: "v1.3.0",
    },
    packages: [
      {
        name: "globalid",
        // Globalid's lib root is `lib/global_id/` (Ruby module GlobalID maps
        // to global_id). Pointing at `lib` directly would scan global_id.rb +
        // global_id/*.rb together; pointing at `lib/global_id` matches the
        // pattern used for activerecord (lib/active_record/).
        libPath: "lib/global_id",
        railtiePaths: ["lib/./global_id/railtie.rb"],
        libEntryFile: "lib/global_id.rb",
        // Globalid puts *_test.rb under test/cases/ (not test/ directly).
        testPath: "test/cases",
      },
    ],
  },
  {
    name: "bcrypt-ruby",
    origin: {
      type: "git",
      url: "https://github.com/bcrypt-ruby/bcrypt-ruby.git",
      // vendor/rails/v8.1.4.1/Gemfile:35 declares `gem "bcrypt", "~> 3.1.11"`;
      // vendor/rails/v8.1.4.1/Gemfile.lock:143 resolves bcrypt (3.1.22).
      ref: "v3.1.20",
    },
    packages: [
      {
        name: "bcrypt",
        libPath: "lib/bcrypt",
        testPath: "spec/bcrypt",
      },
    ],
  },
  {
    name: "msgpack",
    origin: {
      type: "git",
      url: "https://github.com/msgpack/msgpack-ruby.git",
      ref: "v1.8.0",
    },
    packages: [
      {
        name: "msgpack",
        libPath: "lib/msgpack",
        libEntryFile: "lib/msgpack.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "mysql2",
    origin: {
      type: "git",
      url: "https://github.com/brianmario/mysql2.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:361 resolves mysql2 (0.5.6).
      ref: "0.5.6",
    },
    packages: [
      {
        // The driver gem `Mysql2Adapter` calls into; ported in
        // `packages/mysql2`.
        name: "mysql2",
        libPath: "lib/mysql2",
        libEntryFile: "lib/mysql2.rb",
        testPath: "spec/mysql2",
      },
    ],
  },
  {
    name: "pg",
    origin: {
      type: "git",
      url: "https://github.com/ged/ruby-pg.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:396 resolves pg (1.6.3).
      ref: "v1.6.3",
    },
    packages: [
      {
        name: "pg",
        libPath: "lib/pg",
        libEntryFile: "lib/pg.rb",
        testPath: "spec/pg",
      },
    ],
  },
  {
    name: "sqlite3",
    origin: {
      type: "git",
      url: "https://github.com/sparklemotion/sqlite3-ruby.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:600 resolves sqlite3 (2.9.4).
      ref: "v2.9.4",
    },
    packages: [
      {
        // The driver-layer gem `SQLite3Adapter` calls into
        // (`sqlite3_adapter.rb:864-870` reaches `::SQLite3::Pragmas`),
        // ported as `@blazetrails/sqlite3`.
        name: "sqlite3",
        libPath: "lib/sqlite3",
        testPath: "test",
      },
    ],
  },
  {
    name: "marcel",
    origin: {
      type: "git",
      url: "https://github.com/rails/marcel.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:333 resolves marcel (1.1.1), which
      // Active Storage depends on.
      ref: "v1.1.1",
    },
    packages: [
      {
        name: "marcel",
        libPath: "lib/marcel",
        libEntryFile: "lib/marcel.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "builder",
    origin: {
      type: "git",
      url: "https://github.com/rails/builder.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:152 resolves builder (3.3.0), which
      // ActionView's `Template::Handlers::Builder` requires.
      ref: "v3.3.0",
    },
    packages: [
      {
        name: "builder",
        libPath: "lib/builder",
        libEntryFile: "lib/builder.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "mini_magick",
    origin: {
      type: "git",
      url: "https://github.com/minimagick/minimagick.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:341 resolves mini_magick (5.3.1), which
      // image_processing (Active Storage's variant processor) depends on.
      ref: "v5.3.1",
    },
    packages: [
      {
        name: "mini-magick",
        libPath: "lib/mini_magick",
        libEntryFile: "lib/mini_magick.rb",
        testPath: "spec",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "image_processing",
    origin: {
      type: "git",
      url: "https://github.com/janko/image_processing.git",
      ref: "v1.14.0",
    },
    packages: [
      {
        name: "image-processing",
        libPath: "lib/image_processing",
        libEntryFile: "lib/image_processing.rb",
        testPath: "test",
        compareTests: true,
      },
    ],
  },
  {
    name: "rake",
    origin: {
      type: "git",
      url: "https://github.com/ruby/rake.git",
      ref: "v13.4.2",
    },
    packages: [
      {
        name: "rake",
        libPath: "lib/rake",
        libEntryFile: "lib/rake.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "thor",
    origin: {
      type: "git",
      url: "https://github.com/rails/thor.git",
      ref: "v1.5.0",
    },
    packages: [
      {
        name: "thor",
        libPath: "lib/thor",
        libEntryFile: "lib/thor.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "zeitwerk",
    origin: {
      type: "git",
      url: "https://github.com/fxn/zeitwerk.git",
      ref: "v2.8.1",
    },
    packages: [
      {
        name: "zeitwerk",
        libPath: "lib/zeitwerk",
        libEntryFile: "lib/zeitwerk.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "date",
    origin: {
      type: "git",
      url: "https://github.com/ruby/date.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:186 resolves date (3.5.1).
      ref: "v3.5.1",
    },
    packages: [
      {
        // The date port (packages/i18n/lib/date.ts today) cites
        // `ext/date/date_core.c` / `ext/date/date_parse.c` by line
        // throughout, so the C sources have to be readable in-tree.
        // `libPath: "lib"` covers `lib/date.rb` — the Ruby-visible surface
        // api-compare extracts.
        name: "date",
        libPath: "lib",
        testPath: "test/date",
        // The gem's surface is implemented in C, so the Ruby extractor sees
        // almost nothing. Measured by RFC 0088-date-gem-port's
        // `date-c-source-extractor-decision` spike, running
        // `packages/parity/lib/api-compare/extract-ruby-api.rb` against this `libPath`:
        // `date: 2 classes, 0 modules, 12 public methods (1 internal)` — all of
        // `lib/date.rb`'s `Date#infinite?` and the `:nodoc:` `Date::Infinity`,
        // against 2,805 lines of port. parity:api scores what matches there;
        // the C sources are a read-anchor, and they need no `UNPORTED_FILES`
        // entry because the extractor globs `**/*.rb` and never sees them.
        // `test/date/` is the gate for this cluster — 12 files, 145 `def test_`
        // methods — and it is the only fidelity measure the date port has:
        // per RFC 0088 the gem's test suite is the measure, not a
        // method-by-method mirror of Ruby's internal representation.
        //
        // Assertion-value mismatches against these tests are EXPECTED and
        // BENIGN, not drift. RFC 0088 returns `Temporal` types by default where
        // Ruby returns `Date`/`DateTime`/`Time`, so a ported test whose Ruby
        // form asserts `assert_equal Date.new(2001,2,3), Date.parse("…")`
        // compares a `Temporal.PlainDate` on our side. `parity:test` matches on
        // test *names*, so the test still counts. Do not "converge" a
        // Temporal return back to a Ruby-shaped one to silence a value
        // mismatch — that reverses the RFC's headline decision.
      },
    ],
  },
  {
    name: "minitest",
    origin: {
      type: "git",
      url: "https://github.com/minitest/minitest.git",
      // The version packages/parity/lib/pipeline/schema/ruby/Gemfile.lock:32 pins.
      // Move this ref when that pin moves, so the `gem/path.rb:LINE` citations
      // in activesupport/lib/testing/assertions.ts stay checkable.
      ref: "v6.0.6",
    },
    packages: [
      {
        name: "minitest",
        libPath: "lib/minitest",
        testPath: "test/minitest",
        // Vendored as a read-anchor only. api-compare/test-compare derive their
        // package list from this file and key each package to a TS workspace
        // dir (`packages/<name>/src`); minitest has no such package — the port
        // is a slice of `packages/activesupport/lib/testing/assertions.ts` —
        // so enrolling it would compare against a directory that does not
        // exist. Whether the comparator can be taught to map a non-Rails gem
        // onto a foreign file, and the `@noRailsEquivalent PERMANENT` tags on
        // those members then dropped, is its own story (RFC 0098).
        compareApi: false,
        apiExcludedReason:
          "no packages/minitest exists; the port is a slice of activesupport's testing/assertions.ts.",
        compareTests: false,
        testsExcludedReason:
          "no packages/minitest exists; mapping it is map-vendored-minitest-and-drop-norailsequivalent.",
      },
    ],
  },
  {
    name: "rails-dom-testing",
    origin: {
      type: "git",
      url: "https://github.com/rails/rails-dom-testing.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:433 resolves rails-dom-testing (2.3.0); a
      // read-anchor only, like minitest.
      ref: "v2.3.0",
    },
    packages: [
      {
        name: "rails-dom-testing",
        libPath: "lib/rails/dom/testing",
        libEntryFile: "lib/rails/dom/testing.rb",
        testPath: "test",
        compareTests: true,
      },
    ],
  },
  {
    name: "nokogiri",
    origin: {
      type: "git",
      url: "https://github.com/sparklemotion/nokogiri.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:379 resolves nokogiri (1.19.7); a read-anchor
      // for packages/nokogiri, like rails-dom-testing.
      ref: "v1.19.7",
    },
    packages: [
      {
        name: "nokogiri",
        libPath: "lib/nokogiri",
        testPath: "test",
        compareTests: true,
      },
    ],
  },
  {
    name: "libxml-ruby",
    origin: {
      type: "git",
      url: "https://github.com/xml4r/libxml-ruby.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:317 resolves libxml-ruby (6.0.0),
      // which ActiveSupport's XmlMini LibXML engines require.
      ref: "6.0.0",
    },
    packages: [
      {
        name: "libxml-ruby",
        libPath: "lib/libxml",
        testPath: "test",
      },
    ],
  },
  {
    name: "racc",
    origin: {
      type: "git",
      url: "https://github.com/ruby/racc.git",
      // The runtime nokogiri's generated CSS parser runs on
      // (vendor/nokogiri/v1.19.7/lib/nokogiri/css/parser.rb:4 names Racc 1.8.1);
      // a read-anchor for packages/ruby-compat/lib/racc.
      ref: "v1.8.1",
    },
    packages: [
      {
        name: "racc",
        libPath: "lib/racc",
        testPath: "test",
        compareTests: true,
      },
    ],
  },
  {
    name: "rails-html-sanitizer",
    origin: {
      type: "git",
      url: "https://github.com/rails/rails-html-sanitizer.git",
      ref: "v1.7.2",
    },
    packages: [
      {
        name: "rails-html-sanitizer",
        libPath: "lib/rails/html",
        portedBy: "html-sanitizer",
        testPath: "test",
        compareTests: true,
      },
    ],
  },
  {
    name: "loofah",
    origin: {
      type: "git",
      url: "https://github.com/flavorjones/loofah.git",
      ref: "v2.25.3",
    },
    packages: [
      {
        name: "loofah",
        libPath: "lib/loofah",
        testPath: "test",
        compareTests: true,
      },
    ],
  },
  {
    name: "crass",
    origin: {
      type: "git",
      url: "https://github.com/rgrove/crass.git",
      // Ahead of the 1.0.6 the target Rails `Gemfile.lock` resolves: sanitize
      // 7.0.4 requires `crass ~> 1.0.9`, and 1.0.7 to 1.0.10 fix ways past a
      // CSS sanitizer (GHSA-pq4g-8rxf-4g29, GHSA-r354-rvfx-wqvc) and denials of
      // service. loofah asks for `crass ~> 1.0.2`, so it takes the same port.
      ref: "v1.0.10",
    },
    packages: [
      {
        name: "crass",
        libPath: "lib/crass",
        testPath: "test",
        compareTests: true,
      },
    ],
  },
  {
    name: "ruby",
    origin: {
      type: "git",
      url: "https://github.com/ruby/ruby.git",
      // The MRI interpreter, vendored as the read-anchor for the ruby-compat
      // ports that cite C source by symbol (`rational.c`, `range.c`, `re.c`,
      // `object.c` — see vendor/README.md for the call sites).
      //
      // Deliberately NOT the newest ref. The anchor has to be the build the
      // existing citations were written against, and moving to the current
      // stable (v3_4_10) rewrites the very files they point at: measured
      // `git diff v3_3_11 v3_4_10 -- rational.c range.c re.c object.c` is
      // +581/-285. The host toolchain is `ruby 3.3.11 (2026-03-26 revision
      // 1f2d15125a)` — the SHA this ref resolves to — and
      // `packages/date/lib/date.ts:1229-1231` writes its behavioural claim as
      // "on ruby 3.3.11 `(Rational(1,2) * 12).class` is `Rational`".
      //
      // `.github/workflows/ci.yml:1413,1686,1799` pin `ruby-version: "3.3"`,
      // which floats to the newest patch on that line (v3_3_12 today) rather
      // than to .11 — so it constrains the LINE, not the patch. That is not a
      // gap: v3_3_12 is byte-identical to v3_3_11 across all four cited files,
      // so the two are interchangeable for this anchor and .11 wins only as
      // the revision the host and the date port name.
      //
      // The `date` gem above keeps its own `v3.5.1` ref: interpreter and gem
      // refs move independently.
      ref: "v3_3_11",
    },
    packages: [
      {
        // Keyed to the TS package it measures — `packages/ruby-compat/lib` —
        // not to the source name, because the test comparator maps a package
        // key onto a TS src dir (packages/parity/lib/test-compare/compare.ts pkgDirs).
        name: "ruby-compat",
        // The cited C lives at the repo root, which has no `libPath` shape;
        // `lib` is the Ruby-visible stdlib, and is what verifyPackages checks
        // the clone actually laid down.
        libPath: "lib",
        // ruby/ruby mirrors the ruby/spec suite in-tree, so this one source
        // serves both the C read-anchor and the behavioural suite RFC
        // 0129-ruby-compat measures ruby-compat with — no separate `ruby/spec`
        // clone (which RFC 0089 had planned).
        //
        // Scoped inside the extractor to the surface ruby-compat actually
        // ports (`RUBY_COMPAT_SPECS` in
        // packages/parity/lib/test-compare/extract-ruby-tests.rb). The narrowing is
        // deliberate: all of `spec/ruby` is thousands of test names for
        // language and library surface ruby-compat has no port of, which would
        // drown the compare output.
        //
        // The unit is the MEMBER, never the directory. ruby-compat ports no
        // type whole — `Hash` is 16 of ruby/spec's 69 files, `Range` 13 of 30,
        // `Rational` 14 of 33, `Comparable` 6 of 7 — so taking a directory
        // presents test names for members the package deliberately does not
        // have (`Comparable#clamp`, `Rational#abs`, `Hash#dig`, `Range#step`),
        // which is the suite driving surface into the package.
        //
        // `testPath` is the suite ROOT, not `core/`, because the scoping is the
        // selection's job and a member spec's shared body sits in either
        // `core/<type>/shared/` or the suite-level `shared/<type>/` — all of
        // Rational's are in the latter, which `spec/ruby/core` could not see.
        //
        // The map grows with the package: a newly ported member adds its name.
        //
        // An unported spec here is NOT a reason to port the member it covers.
        // ruby-compat's surface is driven by what the trails packages need
        // from Ruby, and the standing rule wins over suite coverage: a spec
        // for a member ruby-compat deliberately does not have is a spec that
        // is out of scope, not a gap. Scoping the measure to the ported
        // surface is what keeps that rule enforceable rather than aspirational.
        //
        // Name mapping: ruby/spec files are mspec, which is RSpec-shaped
        // (`describe "Rational#abs" do` / `it "..." do`) rather than minitest
        // `def test_`, so the `def_test` name mapping the gem suites use does
        // not apply. extract-ruby-tests.rb already handles describe/it as its
        // Minitest::Spec style, so the description string IS the test name on
        // both sides and no mapping is needed.
        testPath: "spec/ruby",
        // Vendored as a read-anchor only, the way `date` above is. MRI's
        // surface is C, so `packages/parity/lib/api-compare/extract-ruby-api.rb` — which
        // globs `**/*.rb` — extracts nothing from the files every citation
        // points at. `compareApi` stays off permanently; no later story flips
        // it.
        compareApi: false,
        apiExcludedReason:
          "a port of Ruby itself, not of a gem: trails-only (see TS_ONLY_PACKAGES in packages/parity/lib/api-compare/config.ts).",
      },
    ],
  },
  {
    name: "writebook",
    origin: {
      type: "git",
      // 37signals' book-authoring app, MIT-licensed (MIT-LICENSE). A Rails
      // application rather than a gem, read by examples/electron-writebook.
      url: "https://github.com/basecamp/writebook.git",
      ref: "v1.2.9",
    },
    packages: [],
  },
  {
    name: "rails_autolink",
    origin: {
      type: "git",
      url: "https://github.com/tenderlove/rails_autolink.git",
      // vendor/campfire/v1.5.13/Gemfile.lock:302 resolves rails_autolink (1.1.8).
      ref: "v1.1.8",
    },
    packages: [
      {
        name: "autolink",
        libPath: "lib/rails_autolink",
        testPath: "test",
        portedBy: "autolink",
      },
    ],
  },
  {
    name: "platform_agent",
    origin: {
      type: "git",
      url: "https://github.com/basecamp/platform_agent.git",
      // vendor/campfire/v1.5.13/Gemfile.lock:268 resolves platform_agent (1.0.1).
      ref: "v1.0.1",
    },
    packages: [
      {
        name: "platform-agent",
        libPath: "lib",
        testPath: "test",
      },
    ],
  },
  {
    name: "surfguard",
    origin: {
      type: "git",
      url: "https://github.com/basecamp/surfguard.git",
      // A git-sourced gem: vendor/campfire/v1.5.13/Gemfile.lock:1-5 pins this
      // revision (surfguard 0.2.0).
      ref: "59e278c01a537755f22791429051891949231ead",
    },
    packages: [
      {
        name: "surfguard",
        libPath: "lib",
        testPath: "test",
      },
    ],
  },
  {
    name: "campfire",
    origin: {
      type: "git",
      // 37signals' group chat app (once-campfire), MIT-licensed (MIT-LICENSE).
      // A Rails application rather than a gem, read by examples/chat.
      url: "https://github.com/basecamp/once-campfire.git",
      ref: "v1.5.13",
    },
    packages: [
      {
        name: "chat",
        libPath: "app",
        testPath: "test",
      },
    ],
  },
  {
    name: "libyaml",
    origin: {
      type: "git",
      url: "https://github.com/yaml/libyaml.git",
      ref: "0.2.5",
    },
    packages: [],
  },
  {
    name: "i18n",
    origin: {
      type: "git",
      url: "https://github.com/ruby-i18n/i18n.git",
      ref: "v1.14.8",
    },
    packages: [
      {
        name: "i18n",
        libPath: "lib/i18n",
        // `I18n::Base` — the gem's whole public facade, 19 `def`s plus 3
        // aliases — is defined here, not under `lib/i18n/`.
        libEntryFile: "lib/i18n.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "erubi",
    origin: {
      type: "git",
      url: "https://github.com/jeremyevans/erubi.git",
      ref: "1.13.1",
    },
    packages: [
      {
        name: "erubi",
        libPath: "lib/erubi",
        libEntryFile: "lib/erubi.rb",
        testPath: "test",
        portedBy: "tse-compiler",
      },
    ],
  },
  {
    name: "solid_cache",
    origin: {
      type: "git",
      url: "https://github.com/rails/solid_cache.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:579 resolves solid_cache (1.0.10).
      ref: "v1.0.10",
    },
    packages: [
      {
        name: "solid-cache",
        libPath: "lib/solid_cache",
        libEntryFile: "lib/solid_cache.rb",
        extraLibPaths: ["app/models/solid_cache", "app/jobs/solid_cache", "lib/./generators"],
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "tzinfo",
    origin: {
      type: "git",
      url: "https://github.com/tzinfo/tzinfo.git",
      ref: "v2.0.6",
    },
    packages: [
      {
        name: "tzinfo",
        libPath: "lib/tzinfo",
        libEntryFile: "lib/tzinfo.rb",
        testPath: "test",
        compareTests: true,
      },
    ],
  },
  {
    name: "tzinfo-data",
    origin: {
      type: "git",
      url: "https://github.com/tzinfo/tzinfo-data.git",
      ref: "v1.2026.5",
    },
    packages: [
      {
        name: "tzinfo-data",
        libPath: "lib/tzinfo/data",
        compareApi: false,
        apiExcludedReason:
          "data only: scripts/generate-tzinfo-data.ts turns its definitions into @blazetrails/tzinfo/data at build; the gem has no Ruby surface to port.",
        compareTests: false,
        testsExcludedReason:
          "data only: the gem's tests check its tzdb build, which trails does not run.",
      },
    ],
  },
  {
    name: "solid_queue",
    origin: {
      type: "git",
      url: "https://github.com/rails/solid_queue.git",
      ref: "v1.7.2",
    },
    packages: [
      {
        name: "solid-queue",
        libPath: "lib/solid_queue",
        libEntryFile: "lib/solid_queue.rb",
        extraLibPaths: [
          "app/models/solid_queue",
          "app/jobs/solid_queue",
          "lib/./active_job",
          "lib/./generators",
        ],
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "solid_cable",
    origin: {
      type: "git",
      url: "https://github.com/rails/solid_cable.git",
      ref: "v3.0.12",
    },
    packages: [
      {
        name: "solid-cable",
        libPath: "lib/solid_cable",
        libEntryFile: "lib/solid_cable.rb",
        extraLibPaths: ["app/models/solid_cable", "app/jobs/solid_cable", "lib/./generators"],
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "raabro",
    origin: {
      type: "git",
      url: "https://github.com/floraison/raabro.git",
      ref: "v1.4.0",
    },
    packages: [
      {
        name: "raabro",
        libPath: "lib",
        testPath: "spec",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "et-orbi",
    origin: {
      type: "git",
      url: "https://github.com/floraison/et-orbi.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:198 resolves et-orbi (1.4.0).
      ref: "v1.4.0",
    },
    packages: [
      {
        name: "et-orbi",
        libPath: "lib/et-orbi",
        libEntryFile: "lib/et-orbi.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "fugit",
    origin: {
      type: "git",
      url: "https://github.com/floraison/fugit.git",
      ref: "v1.12.1",
    },
    packages: [
      {
        name: "fugit",
        libPath: "lib/fugit",
        libEntryFile: "lib/fugit.rb",
        testPath: "spec",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "chronic",
    origin: {
      type: "git",
      url: "https://github.com/mojombo/chronic.git",
      ref: "v0.10.2",
    },
    packages: [
      {
        name: "chronic",
        libPath: "lib/chronic",
        libEntryFile: "lib/chronic.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "mail",
    origin: {
      type: "git",
      url: "https://github.com/mikel/mail.git",
      ref: "2.9.0",
    },
    packages: [
      {
        name: "mail",
        libPath: "lib/mail",
        libEntryFile: "lib/mail.rb",
        testPath: "spec",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "mini_mime",
    origin: {
      type: "git",
      url: "https://github.com/discourse/mini_mime.git",
      ref: "v1.1.5",
    },
    packages: [
      {
        name: "mini-mime",
        libPath: "lib/mini_mime",
        libEntryFile: "lib/mini_mime.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "mime-types",
    origin: {
      type: "git",
      url: "https://github.com/mime-types/ruby-mime-types.git",
      ref: "v3.5.1",
    },
    packages: [
      {
        name: "mime-types",
        libPath: "lib/mime",
        compareApi: false,
        apiExcludedReason:
          "read-anchor only: packages/mini-mime/test/support/mime-types.ts ports the MIME::Types calls test_full_parity_with_mime_types makes; the gem is not ported.",
        compareTests: false,
        testsExcludedReason: "read-anchor only: the gem is not ported.",
      },
    ],
  },
  {
    name: "mime-types-data",
    origin: {
      type: "git",
      url: "https://github.com/mime-types/mime-types-data.git",
      // The release mini_mime v1.1.5's lib/db was rebuilt from (CHANGELOG,
      // 08-08-2023), so test_full_parity_with_mime_types compares like with like.
      ref: "v3.2023.0808",
    },
    packages: [
      {
        name: "mime-types-data",
        libPath: "data",
        compareApi: false,
        apiExcludedReason:
          "data only: read by packages/mini-mime/test/support/mime-types.ts for test_full_parity_with_mime_types; the gem has no Ruby surface to port.",
        compareTests: false,
        testsExcludedReason: "data only: the gem ships no tests trails ports.",
      },
    ],
  },
  {
    name: "net-smtp",
    origin: {
      type: "git",
      url: "https://github.com/ruby/net-smtp.git",
      ref: "v0.5.1",
    },
    packages: [
      {
        name: "net-smtp",
        libPath: "lib/net/smtp",
        libEntryFile: "lib/net/smtp.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "net-protocol",
    origin: {
      type: "git",
      url: "https://github.com/ruby/net-protocol.git",
      // vendor/net-smtp/v0.5.1/net-smtp.gemspec:30 declares an unbounded
      // `net-protocol`; vendor/rails/v8.1.4.1/Gemfile.lock:369 resolves
      // net-protocol (0.2.2).
      ref: "v0.2.2",
    },
    packages: [],
  },
  {
    name: "json",
    origin: {
      type: "git",
      url: "https://github.com/ruby/json.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:294 resolves json (3.0.1), the gem
      // whose JSON::Coder and JSON::Fragment select JSONGemCoderEncoder.
      ref: "v3.0.1",
    },
    packages: [],
  },
  {
    name: "listen",
    origin: {
      type: "git",
      url: "https://github.com/guard/listen.git",
      // @blazetrails/listen wraps @parcel/watcher rather than porting the
      // gem line for line (operator ruling 2026-11-22).
      // vendor/rails/v8.1.4.1/Gemfile.lock:319 resolves listen (3.10.0).
      ref: "v3.10.0",
    },
    packages: [
      {
        name: "listen",
        libPath: "lib/listen",
        libEntryFile: "lib/listen.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "turbo-rails",
    origin: {
      type: "git",
      url: "https://github.com/hotwired/turbo-rails.git",
      ref: "v2.0.23",
    },
    packages: [
      {
        name: "turbo-rails",
        portedBy: "turbo",
        libPath: "lib/turbo",
        libEntryFile: "lib/turbo-rails.rb",
        extraLibPaths: [
          "app/channels/turbo",
          "app/controllers/turbo",
          "app/controllers/concerns/turbo",
          "app/helpers/turbo",
          "app/jobs/turbo",
          "app/models/turbo",
          "app/models/concerns/turbo",
        ],
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "stimulus-rails",
    origin: {
      type: "git",
      url: "https://github.com/hotwired/stimulus-rails.git",
      ref: "v1.3.4",
    },
    packages: [
      {
        name: "stimulus-rails",
        portedBy: "stimulus",
        libPath: "lib/stimulus",
        libEntryFile: "lib/stimulus-rails.rb",
        extraLibPaths: ["lib/./generators", "lib/tasks"],
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "connection_pool",
    origin: {
      type: "git",
      url: "https://github.com/mperham/connection_pool.git",
      ref: "v3.0.3",
    },
    packages: [
      {
        name: "connection-pool",
        libPath: "lib/connection_pool",
        libEntryFile: "lib/connection_pool.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "useragent",
    origin: {
      type: "git",
      url: "https://github.com/gshutler/useragent.git",
      ref: "v0.16.11",
    },
    packages: [
      {
        name: "useragent",
        libPath: "lib/user_agent",
        libEntryFile: "lib/user_agent.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "vite_ruby",
    origin: {
      type: "git",
      url: "https://github.com/ElMassimo/vite_ruby.git",
      ref: "vite_ruby@3.11.1",
    },
    packages: [
      {
        name: "vite-assets",
        libPath: "vite_ruby/lib/vite_ruby",
        libEntryFile: "vite_ruby/lib/vite_ruby.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
      {
        name: "vite-trails",
        libPath: "vite_rails/lib/vite_rails",
        libEntryFile: "vite_rails/lib/vite_rails.rb",
        testPath: "test",
        compareApi: true,
        compareTests: true,
      },
    ],
  },
  {
    name: "rqrcode_core",
    origin: {
      type: "git",
      url: "https://github.com/whomwah/rqrcode_core.git",
      // rqrcode 3.2.0's gemspec depends on rqrcode_core ~> 2.0.
      ref: "v2.1.0",
    },
    packages: [
      {
        name: "rqrcode-core",
        libPath: "lib/rqrcode_core",
        libEntryFile: "lib/rqrcode_core.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "chunky_png",
    origin: {
      type: "git",
      url: "https://github.com/wvanbergen/chunky_png.git",
      // rqrcode 3.2.0's gemspec depends on chunky_png ~> 1.0; its as_png renders through it.
      ref: "v1.4.0",
    },
    packages: [
      {
        name: "chunky-png",
        libPath: "lib/chunky_png",
        libEntryFile: "lib/chunky_png.rb",
        testPath: "spec/chunky_png",
      },
    ],
  },
  {
    name: "rqrcode",
    origin: {
      type: "git",
      url: "https://github.com/whomwah/rqrcode.git",
      ref: "v3.2.0",
    },
    packages: [
      {
        name: "rqrcode",
        libPath: "lib/rqrcode",
        testPath: "spec/rqrcode",
      },
    ],
  },
  {
    name: "ruby-jwt",
    origin: {
      type: "git",
      url: "https://github.com/jwt/ruby-jwt.git",
      // web-push's Request#build_vapid_header signs with JWT.encode ES256 (RFC 0262).
      ref: "v3.3.1",
    },
    packages: [
      {
        name: "jwt",
        libPath: "lib/jwt",
        libEntryFile: "lib/jwt.rb",
        testPath: "spec/jwt",
      },
    ],
  },
  {
    name: "web-push",
    origin: {
      type: "git",
      url: "https://github.com/pushpad/web-push.git",
      // Campfire's Gemfile.lock resolves web-push (3.1.0).
      ref: "v3.1.0",
    },
    packages: [
      {
        name: "web-push",
        libPath: "lib/web_push",
        libEntryFile: "lib/web_push.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "jbuilder",
    origin: {
      type: "git",
      url: "https://github.com/rails/jbuilder.git",
      // vendor/rails/v8.1.4.1/Gemfile.lock:288 resolves jbuilder (2.15.0).
      ref: "v2.15.0",
    },
    packages: [
      {
        name: "jbuilder",
        libPath: "lib/jbuilder",
        libEntryFile: "lib/jbuilder.rb",
        extraLibPaths: ["lib/./generators"],
        testPath: "test",
      },
    ],
  },
  {
    name: "addressable",
    origin: {
      type: "git",
      url: "https://github.com/sporkmonger/addressable.git",
      // geared_pagination's Headers#uri parses with Addressable::URI (RFC 0262).
      ref: "addressable-2.10.0",
    },
    packages: [
      {
        name: "addressable",
        libPath: "lib/addressable",
        testPath: "spec/addressable",
      },
    ],
  },
  {
    name: "responders",
    origin: {
      type: "git",
      url: "https://github.com/heartcombo/responders.git",
      // responders is not in vendor/rails/v8.1.4.1/Gemfile.lock; the pin's
      // authority is tasks RFC 0273-devise-gem-port (Design 1).
      ref: "v3.2.1",
    },
    packages: [
      {
        name: "responders",
        libPath: "lib/responders",
        libEntryFile: "lib/responders.rb",
        extraLibPaths: ["lib/./action_controller", "lib/./generators"],
        testPath: "test",
      },
    ],
  },
  {
    name: "geared_pagination",
    origin: {
      type: "git",
      url: "https://github.com/basecamp/geared_pagination.git",
      // Campfire's Gemfile.lock resolves geared_pagination (1.2.0).
      ref: "v1.2.0",
    },
    packages: [
      {
        name: "geared-pagination",
        libPath: "lib/geared_pagination",
        libEntryFile: "lib/geared_pagination.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "pagy",
    origin: {
      type: "git",
      url: "https://github.com/ddnexus/pagy.git",
      ref: "43.8.9",
    },
    packages: [
      {
        name: "pagy",
        libPath: "gem/lib/pagy",
        libEntryFile: "gem/lib/pagy.rb",
        testPath: "test/unit",
        extraTestPaths: ["test/api"],
      },
    ],
  },
  {
    name: "orm_adapter",
    origin: {
      type: "git",
      url: "https://github.com/ianwhite/orm_adapter.git",
      // devise 5.0.4's gemspec depends on orm_adapter (~> 0.1); v0.5.0 is its last tag (RFC 0273).
      ref: "v0.5.0",
    },
    packages: [
      {
        name: "orm-adapter",
        libPath: "lib/orm_adapter",
        libEntryFile: "lib/orm_adapter.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "devise",
    origin: {
      type: "git",
      url: "https://github.com/heartcombo/devise.git",
      // devise is not in vendor/rails/v8.1.4.1/Gemfile.lock; the pin's authority is RFC 0273.
      ref: "v5.0.4",
    },
    packages: [
      {
        name: "devise",
        libPath: "lib/devise",
        libEntryFile: "lib/devise.rb",
        extraLibPaths: ["app/controllers", "app/helpers", "app/mailers", "lib/./generators"],
        testPath: "test",
      },
    ],
  },
  {
    name: "devise-i18n",
    origin: {
      type: "git",
      url: "https://github.com/tigrish/devise-i18n.git",
      ref: "v1.12.1",
    },
    packages: [
      {
        name: "devise-i18n",
        libPath: "lib/devise-i18n",
        libEntryFile: "lib/devise-i18n.rb",
        extraLibPaths: ["lib/./generators"],
        testPath: "spec",
      },
    ],
  },
  {
    name: "i18n-spec",
    origin: {
      type: "git",
      url: "https://github.com/tigrish/i18n-spec.git",
      ref: "v0.6.0",
    },
    packages: [],
  },
  {
    name: "iso",
    origin: {
      type: "git",
      url: "https://github.com/tigrish/iso.git",
      ref: "v0.4.0",
    },
    packages: [],
  },
  {
    name: "devise_invitable",
    origin: {
      type: "git",
      url: "https://github.com/scambra/devise_invitable.git",
      // devise_invitable is not in vendor/rails/v8.1.4.1/Gemfile.lock; the pin's authority is RFC 0387.
      ref: "v3.1.0",
    },
    packages: [
      {
        name: "devise-invitable",
        libPath: "lib/devise_invitable",
        libEntryFile: "lib/devise_invitable.rb",
        extraLibPaths: ["app/controllers", "lib/./generators"],
        testPath: "test",
      },
    ],
  },
  {
    name: "devise-passwordless",
    origin: {
      type: "git",
      url: "https://github.com/abevoelker/devise-passwordless.git",
      ref: "v1.1.0",
    },
    packages: [
      {
        name: "devise-passwordless",
        libPath: "lib/devise",
        extraLibPaths: ["app/controllers", "app/mailers", "lib/./generators"],
        testPath: "spec",
      },
    ],
  },
  {
    name: "rails-controller-testing",
    origin: {
      type: "git",
      url: "https://github.com/rails/rails-controller-testing.git",
      ref: "v1.0.5",
    },
    packages: [
      {
        name: "controller-testing",
        libPath: "lib/rails/controller/testing",
        libEntryFile: "lib/rails/controller/testing.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "hashie",
    origin: {
      type: "git",
      url: "https://github.com/hashie/hashie.git",
      ref: "v5.2.0",
    },
    packages: [
      {
        name: "hashie",
        libPath: "lib/hashie",
        libEntryFile: "lib/hashie.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "omniauth",
    origin: {
      type: "git",
      url: "https://github.com/omniauth/omniauth.git",
      ref: "v2.4.2",
    },
    packages: [
      {
        name: "omniauth",
        libPath: "lib/omniauth",
        libEntryFile: "lib/omniauth.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "omniauth-rails_csrf_protection",
    origin: {
      type: "git",
      url: "https://github.com/cookpad/omniauth-rails_csrf_protection.git",
      ref: "v2.0.1",
    },
    packages: [
      {
        name: "omniauth-rails-csrf-protection",
        libPath: "lib/omniauth",
        libEntryFile: "lib/omniauth/rails_csrf_protection.rb",
        testPath: "test",
      },
    ],
  },
  {
    name: "devise-security",
    origin: {
      type: "git",
      url: "https://github.com/devise-security/devise-security.git",
      // RFC 0389 (devise-security-gem-port).
      ref: "v0.18.0",
    },
    packages: [
      {
        name: "devise-security",
        libPath: "lib/devise-security",
        libEntryFile: "lib/devise-security.rb",
        extraLibPaths: ["app/controllers", "lib/./generators"],
        testPath: "test",
      },
    ],
  },
  {
    name: "rails_email_validator",
    origin: {
      type: "git",
      url: "https://github.com/phatworx/rails_email_validator.git",
      // RFC 0389 (devise-security-gem-port), Open question 1.
      ref: "v0.1.4",
    },
    packages: [
      {
        name: "rails-email-validator",
        libPath: "lib",
        testPath: "spec",
      },
    ],
  },
  {
    name: "omniauth-openid",
    origin: {
      type: "git",
      url: "https://github.com/omniauth/omniauth-openid.git",
      ref: "v2.0.2",
    },
    packages: [
      {
        name: "omniauth-openid",
        libPath: "lib/omniauth",
        testPath: "spec",
      },
    ],
  },
  {
    name: "oauth2",
    origin: { type: "git", url: "https://github.com/ruby-oauth/oauth2.git", ref: "v2.1.0" },
    packages: [
      { name: "oauth2", libPath: "lib/oauth2", libEntryFile: "lib/oauth2.rb", testPath: "spec" },
    ],
  },
  {
    name: "snaky_hash",
    origin: { type: "git", url: "https://github.com/ruby-oauth/snaky_hash.git", ref: "v2.0.9" },
    packages: [
      {
        name: "snaky-hash",
        libPath: "lib/snaky_hash",
        libEntryFile: "lib/snaky_hash.rb",
        testPath: "spec",
      },
    ],
  },
  {
    name: "auth-sanitizer",
    origin: { type: "git", url: "https://github.com/ruby-oauth/auth-sanitizer.git", ref: "v0.2.7" },
    packages: [
      {
        name: "auth-sanitizer",
        libPath: "lib/auth/sanitizer",
        extraLibPaths: ["lib/./auth_sanitizer"],
        testPath: "spec",
      },
    ],
  },
  {
    name: "omniauth-oauth2",
    origin: { type: "git", url: "https://github.com/omniauth/omniauth-oauth2.git", ref: "v1.10.2" },
    packages: [
      {
        name: "omniauth-oauth2",
        libPath: "lib/omniauth",
        testPath: "spec",
        compareApi: false,
        apiExcludedReason:
          "packages/omniauth-oauth2 does not exist yet; omniauth-oauth2-strategy (RFC 0413) creates it.",
        compareTests: false,
        testsExcludedReason:
          "packages/omniauth-oauth2 does not exist yet; omniauth-oauth2-strategy (RFC 0413) creates it.",
      },
    ],
  },
  {
    name: "rack-openid",
    origin: {
      type: "git",
      url: "https://github.com/grosser/rack-openid.git",
      ref: "v1.4.2",
    },
    packages: [
      {
        name: "rack-openid",
        libPath: "lib/rack",
        testPath: "test",
      },
    ],
  },
  {
    name: "ruby-openid",
    origin: {
      type: "git",
      url: "https://github.com/openid/ruby-openid.git",
      ref: "v2.9.2",
    },
    packages: [
      {
        name: "ruby-openid",
        libPath: "lib",
        testPath: "test",
        compareApi: false,
        apiExcludedReason:
          "not ported: npm openid stands in for it (RFC 0399-omniauth-openid-via-npm § 3), so no TS tree maps onto it.",
        compareTests: false,
        testsExcludedReason:
          "not ported: npm openid's own test suite covers it (RFC 0399-omniauth-openid-via-npm § 3).",
      },
    ],
  },
  {
    name: "dotenv",
    origin: {
      type: "git",
      url: "https://github.com/bkeepers/dotenv.git",
      // RFC 0287 (dotenv-gem-port).
      ref: "v3.2.0",
    },
    packages: [
      {
        name: "dotenv",
        libPath: "lib/dotenv",
        libEntryFile: "lib/dotenv.rb",
        testPath: "spec",
        extraTestPaths: ["test"],
      },
    ],
  },
  {
    name: "lexxy",
    origin: {
      type: "git",
      url: "https://github.com/basecamp/lexxy.git",
      // Campfire's Gemfile.lock resolves lexxy (0.9.24).
      ref: "v0.9.24",
    },
    packages: [
      {
        name: "lexxy",
        libPath: "lib",
        testPath: "test",
      },
    ],
  },
];

/**
 * Validate a SOURCES-shaped list. Catches schema mistakes (duplicate names,
 * missing fields) before any consumer reads from the list. Throws on
 * violation. Called from the module's top level so contributors get errors
 * at import, not at fetch time. Exported so wave 2's lockfile/fetcher
 * tooling can reuse the same invariant when reading a manifest.
 */
export function validateSources(sources: readonly UpstreamSource[]): void {
  const sourceNames = new Set<string>();
  const packageNames = new Set<string>();
  for (const source of sources) {
    if (sourceNames.has(source.name)) {
      throw new Error(`vendor/sources.ts: duplicate source name "${source.name}"`);
    }
    sourceNames.add(source.name);
    if (!source.origin.url || !source.origin.ref) {
      throw new Error(`vendor/sources.ts: source "${source.name}" missing origin url/ref`);
    }
    for (const pkg of source.packages) {
      if (packageNames.has(pkg.name)) {
        throw new Error(`vendor/sources.ts: duplicate package name "${pkg.name}" across sources`);
      }
      packageNames.add(pkg.name);
      if (!pkg.libPath) {
        throw new Error(`vendor/sources.ts: package "${pkg.name}" missing libPath`);
      }
      if (pkg.compareApi === false && !pkg.apiExcludedReason) {
        throw new Error(
          `vendor/sources.ts: package "${pkg.name}" sets compareApi: false without an apiExcludedReason`,
        );
      }
      if (pkg.compareTests === false && !pkg.testsExcludedReason) {
        throw new Error(
          `vendor/sources.ts: package "${pkg.name}" sets compareTests: false without a testsExcludedReason`,
        );
      }
    }
  }
}

validateSources(SOURCES);

/**
 * Absolute path of this checkout's `vendor/` — the directory every source's
 * clone root hangs off. Exported so a caller that needs a repo-relative
 * spelling (`vendor/rails/<version>/…`) derives it from here instead of a literal.
 */
export const VENDOR_DIR = dirname(fileURLToPath(import.meta.url));

/**
 * The version directory a source's clone lives under, derived from its ref:
 * `v8.0.2` stays `v8.0.2`, and MRI's underscore tag `v3_3_11` becomes
 * `v3.3.11`, and a monorepo's `<gem>@<version>` tag (`vite_ruby@3.11.1`)
 * becomes `v3.11.1`. The lockfile keeps the verbatim ref as the fetch input; the
 * directory is the normalized spelling a human reads (RFC 0159, Open
 * question 1).
 */
export function versionDir(ref: string): string {
  return ref.replace(/^[\w-]+@/, "v").replaceAll("_", ".");
}

/**
 * The active version directory of a source: `versionDir` of the ref the
 * lockfile pins (`sources.test.ts` holds `origin.ref` equal to the lockfile's
 * `ref`). Every resolver below reads the tree through it, and so does
 * `vendor:recite`, so a citation is rewritten to exactly the directory the
 * comparers read. A candidate fetched beside it with `vendor:fetch --ref` is
 * never active.
 */
export function activeVersion(source: UpstreamSource): string {
  return versionDir(source.origin.ref);
}

export function sourceRoot(source: UpstreamSource, vendorDir: string = VENDOR_DIR): string {
  return join(vendorDir, source.name, activeVersion(source));
}

/**
 * Absolute path to a vendored package's `lib` (default) or `test` dir, e.g.
 * `resolvePath("activerecord")` →
 * `/.../vendor/rails/v8.1.4.1/activerecord/lib/active_record`.
 * Throws if the package isn't in SOURCES, or if `kind` is "test" but the
 * package has no `testPath`.
 */
export function resolvePath(packageName: string, kind: "lib" | "test" = "lib"): string {
  for (const source of SOURCES) {
    for (const pkg of source.packages) {
      if (pkg.name !== packageName) continue;
      if (kind === "test") {
        if (!pkg.testPath) {
          throw new Error(`vendor/sources.ts: package "${packageName}" has no testPath`);
        }
        return resolve(sourceRoot(source), pkg.testPath);
      }
      return resolve(sourceRoot(source), pkg.libPath);
    }
  }
  throw new Error(`vendor/sources.ts: no package named "${packageName}"`);
}

/**
 * Names of packages eligible for api-compare's PACKAGES list — every package
 * across all sources whose compareApi flag isn't explicitly set to false.
 * Wave 4: feeds packages/parity/lib/api-compare/config.ts so PACKAGES becomes derived
 * instead of a hand-maintained literal that drifts from SOURCES.
 */
export function apiComparePackages(): string[] {
  return SOURCES.flatMap((s) => s.packages)
    .filter((p) => p.compareApi !== false)
    .map((p) => p.name);
}

/**
 * Absolute path to a vendored source's clone root, e.g.
 * `vendoredRoot("rails")` → `/.../vendor/rails/v8.1.4.1`. Throws on unknown name.
 */
export function vendoredRoot(sourceName: string): string {
  return resolveSourcePath(sourceName);
}

/**
 * Absolute path of `rel` inside a vendored source's clone root — for the dirs
 * no package's `libPath` / `testPath` names, such as a gem subdir
 * (`resolveSourcePath("rails", "activerecord")`) or the AR test schema,
 * fixtures and models dirs (`resolveSourcePath("rails",
 * "activerecord/test/schema")`). `vendorDir` defaults to this checkout's
 * `vendor/`; a test points it at a synthetic tree. Throws on unknown name.
 */
export function resolveSourcePath(
  sourceName: string,
  rel: string = "",
  vendorDir: string = VENDOR_DIR,
): string {
  const found = SOURCES.find((s) => s.name === sourceName);
  if (!found) throw new Error(`vendor/sources.ts: no source named "${sourceName}"`);
  return join(sourceRoot(found, vendorDir), rel);
}

/**
 * Map of package name → absolute top-level entry file, for every package that
 * declares `libEntryFile`. Feeds extract-ruby-api.rb via the
 * `LIB_ENTRY_FILES_JSON` env var, alongside `LIB_PATHS_JSON`.
 */
export function libEntryFilesManifest(
  sources: readonly UpstreamSource[] = SOURCES,
  vendorDir: string = VENDOR_DIR,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const source of sources) {
    for (const pkg of source.packages) {
      if (pkg.compareApi === false) continue;
      if (!pkg.libEntryFile) continue;
      out[pkg.name] = resolve(sourceRoot(source, vendorDir), pkg.libEntryFile);
    }
  }
  return out;
}

/**
 * Map of package name → absolute lib directory for every package with
 * `compareApi !== false`. Wave 6: feeds extract-ruby-api.rb via
 * `LIB_PATHS_JSON` env var so the Ruby script's PACKAGE_DIRS isn't a
 * hand-maintained map that drifts from SOURCES.
 */
export function libPathsManifest(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const source of SOURCES) {
    for (const pkg of source.packages) {
      if (pkg.compareApi === false) continue;
      out[pkg.name] = resolve(sourceRoot(source), pkg.libPath);
    }
  }
  return out;
}

/**
 * Each package's `extraLibPaths`, and every `railtiePaths` file under
 * `trailties`, read from the root `rootOf` gives its source.
 */
function libExtraPathsUnder(
  sources: readonly UpstreamSource[],
  rootOf: (source: UpstreamSource) => string,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const source of sources) {
    const root = rootOf(source);
    const add = (pkg: string, paths: readonly string[]): void => {
      (out[pkg] ??= []).push(
        ...paths.map((p) => {
          const [dir, kept] = p.split("/./");
          return kept === undefined ? resolve(root, p) : `${resolve(root, dir)}/./${kept}`;
        }),
      );
    };
    for (const pkg of source.packages) {
      if (pkg.compareApi === false) continue;
      if (pkg.extraLibPaths) add(pkg.name, pkg.extraLibPaths);
      if (pkg.railtiePaths) add("trailties", pkg.railtiePaths);
    }
  }
  return out;
}

/**
 * Map of package name → absolute `extraLibPaths` directories and hosted
 * `railtiePaths` files, for every package with `compareApi !== false` that has
 * any. Feeds extract-ruby-api.rb via the `LIB_EXTRA_PATHS_JSON` env var.
 */
export function libExtraPathsManifest(
  sources: readonly UpstreamSource[] = SOURCES,
  vendorDir: string = VENDOR_DIR,
): Record<string, string[]> {
  return libExtraPathsUnder(sources, (source) => sourceRoot(source, vendorDir));
}

/**
 * The lib dirs, entry files and extra paths that extract `source` alone, read from
 * `cloneRoot`. A source that has railtie files, or is trailties' own, also
 * extracts trailties with every other source's railtie file, read from its
 * vendored root, so trailties is never compared with a part of itself.
 */
export function targetLibPaths(
  source: UpstreamSource,
  cloneRoot: string,
  sources: readonly UpstreamSource[] = SOURCES,
  vendorDir: string = VENDOR_DIR,
): {
  libPaths: Record<string, string>;
  entryFiles: Record<string, string>;
  extraPaths: Record<string, string[]>;
} {
  const rootOf = (s: UpstreamSource): string =>
    s.name === source.name ? cloneRoot : sourceRoot(s, vendorDir);
  const libPaths: Record<string, string> = {};
  const entryFiles: Record<string, string> = {};
  const add = (pkg: PackageEntry, root: string): void => {
    if (pkg.compareApi === false) return;
    libPaths[pkg.name] = join(root, pkg.libPath);
    if (pkg.libEntryFile) entryFiles[pkg.name] = join(root, pkg.libEntryFile);
  };
  for (const pkg of source.packages) add(pkg, cloneRoot);
  const extraPaths = libExtraPathsUnder([source], rootOf);
  if (libPaths.trailties || extraPaths.trailties) {
    for (const s of sources) {
      for (const pkg of s.packages) if (pkg.name === "trailties") add(pkg, rootOf(s));
    }
    const hosted = libExtraPathsUnder(sources, rootOf).trailties;
    if (hosted) extraPaths.trailties = hosted;
  }
  return { libPaths, entryFiles, extraPaths };
}

/**
 * Map of package name → absolute `extraTestPaths` directories, for every
 * test-compared package that declares any. Feeds extract-ruby-tests.rb via the
 * `TEST_EXTRA_PATHS_JSON` env var.
 */
export function testExtraPathsManifest(
  sources: readonly UpstreamSource[] = SOURCES,
  vendorDir: string = VENDOR_DIR,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const source of sources) {
    for (const pkg of source.packages) {
      if (!pkg.testPath || pkg.compareTests === false || !pkg.extraTestPaths) continue;
      out[pkg.name] = pkg.extraTestPaths.map((p) => resolve(sourceRoot(source, vendorDir), p));
    }
  }
  return out;
}

/**
 * Map of package name → absolute test directory for every package with a
 * `testPath` and `compareTests !== false`. Wave 5: feeds extract-ruby-tests.rb
 * via `TEST_PATHS_JSON` env var so the Ruby script's PACKAGE_TEST_DIRS isn't
 * a hand-maintained map that drifts from SOURCES.
 */
export function testPathsManifest(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const source of SOURCES) {
    for (const pkg of source.packages) {
      if (!pkg.testPath || pkg.compareTests === false) continue;
      out[pkg.name] = resolve(sourceRoot(source), pkg.testPath);
    }
  }
  return out;
}
