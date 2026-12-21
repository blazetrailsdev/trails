import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const trailties: Record<string, AssertionReceipt[]> = {
  "trailties:application/active_record_railtie_test.rb › ActiveRecordRailtieTest › continuable jobs raise when checkpointing in a transaction":
    [
      {
        kind: "assert_includes",
        value:
          "s:ActiveJob::Continuation::CheckpointError: Cannot checkpoint job with open transactions",
        as: "assert_includes",
        reason:
          "active_record_railtie_test.rb:37 reads the child's uncaught-exception report; Node prints an error whose name ends in `Error` as `CheckpointError [ActiveJob::Continuation::CheckpointError]: message`, so the test asserts the closing bracket and the message",
      },
    ],
  "trailties:application/bin_ci_test.rb › BinCiTest › bin/ci exists and is executable with default content":
    [
      {
        kind: "assert_match",
        value: null,
        as: null,
        reason:
          "bin_ci_test.rb:20 matches the brakeman step; brakeman is permanently not ported (packages/trailties/CLAUDE.md, the app generator option table)",
      },
    ],
  "trailties:application/bin_setup_test.rb › BinSetupTest › bin setup output": [
    {
      kind: "assert_equal",
      value:
        "s:== Installing dependencies ==\nThe Gemfile's dependencies are satisfied\n\n== Preparing database ==\nCreated database 'app_development'\nCreated database 'app_test'\n\n== Removing old logs and tempfiles ==\n",
      as: "assert_equal",
      reason:
        "bin_setup_test.rb:51 expects Bundler's `bundle install` report; bin/setup runs `pnpm install`, whose report has no such line; the port asserts pnpm's report with its progress, store paths, counts, versions and timing normalized, as `:40-49` normalizes yarn's (packages/trailties/CLAUDE.md, \"A Gemfile is a package.json\")",
    },
  ],
  "trailties:application/configuration_test.rb › ConfigurationTest › SQLite3Adapter.strict_strings_by_default is false by default for upgraded apps":
    [
      {
        kind: "assert_nothing_raised",
        value: null,
        as: null,
        reason:
          'configuration_test.rb:2991 `assert_nothing_raised { add_index :posts, :non_existent }` passes only where SQLite re-enables double-quoted string literals; better-sqlite3 compiles SQLITE_DQS=0 (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
      },
    ],
  "trailties:application/configuration_test.rb › ConfigurationTest › config.action_controller.live_streaming_excluded_keys configures ActionController::Live":
    [
      {
        kind: "assert_equal",
        value: "s:[:active_record_connected_to_stack, :custom_key]",
        as: "assert_equal",
        reason:
          'configuration_test.rb:4996 inspects Symbol keys; a Ruby Symbol is a JS string, so the keys inspect as Strings (CLAUDE.md, "Ruby idioms that do not translate literally")',
      },
    ],
  "trailties:application/generators_test.rb › GeneratorsTest › generators with after_generate callback":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'generators_test.rb:245 asserts inside a callback the forked `rails` child inherits; trails runs the command in a fresh process, so the callback and its assertion are written into the app config (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
      },
    ],
  "trailties:application/rake/dbs_test.rb › RakeDbsTest › db:prepare does not dump schema when dumping is disabled":
    [
      {
        kind: "assert_equal",
        value: "s:# Not touched",
        as: "assert_equal",
        reason:
          "dbs_test.rb:828 asserted as the TS `//` comment (packages/trailties/CLAUDE.md, A generated file is TypeScript)",
      },
    ],
  "trailties:application/rake/dbs_test.rb › RakeDbsTest › db:schema:cache:dump ignores expired version":
    [
      {
        kind: "assert_equal",
        value: "s:0",
        as: null,
        reason:
          'dbs_test.rb:558 asserts an empty schema cache after the expired dump is ignored; a booted trails app warms the cache from the database before user code runs (packages/activerecord/CLAUDE.md, "Schema reflection peeks at a warm cache")',
      },
    ],
  "trailties:command/base_test.rb › Rails::Command::BaseTest › ::executable integrates ::bin": [
    {
      kind: "assert_equal",
      value: "s:FOO custom_bin",
      as: "assert_equal",
      reason:
        "command/base_test.rb:94 asserts the snake_case name; RFC 0171 decision 6 makes a command name kebab-case on the command line",
    },
  ],
  "trailties:engine/lazy_route_set_test.rb › Engine › LazyRouteSetTest › plain route sets keep the shared mounted helpers module without lazy hooks":
    [
      {
        kind: "assert_not_includes",
        value: "s:respond_to_missing?",
        as: "assert_not_includes",
        reason:
          'lazy_route_set_test.rb asserts `:respond_to_missing?` is not a private instance method; its TS spelling is `respondToMissing` (docs/porting/dispatch.md, "Ruby protocol methods with a different JS mechanism")',
      },
    ],
  "trailties:engine/test_test.rb › Rails::Engine::TestTest › automatically synchronize test schema":
    [
      {
        kind: "assert_includes",
        value: "s:0 runs, 0 assertions, 0 failures, 0 errors, 0 skips",
        as: "assert_includes",
        reason:
          'test_test.rb:25 reads Minitest\'s summary line; `bin/trails test` runs Vitest, which reports no assertion count, so the summary has no `assertions` field (packages/trailties/CLAUDE.md, "`TestUnitReporter` has no `Minitest::StatisticsReporter` superclass")',
      },
    ],
  "trailties:generators/api_app_generator_test.rb › ApiAppGeneratorTest › api modified files": [
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'api_app_generator_test.rb:48 asserts a commented `# gem "jbuilder"` Gemfile line; package.json holds no comments',
    },
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'api_app_generator_test.rb:49 asserts a commented `# gem "rack-cors"` Gemfile line; package.json holds no comments',
    },
  ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › css option with asset pipeline tailwind":
    [
      {
        kind: "assert_includes",
        value: "s:tailwindcss:install",
        as: "assert_includes",
        reason:
          "app_generator_test.rb:981 asserts runCss's importmap arm; a Vite app takes its css:install:tailwind arm (app_base.rb:732; docs/porting/out-of-scope.md, importmap-rails and propshaft are out of scope)",
      },
      {
        kind: "assert_gem",
        value: "s:tailwindcss-rails",
        as: null,
        reason:
          "app_generator_test.rb:982 asserts the tailwindcss-rails Gemfile entry for an importmap app; every trails app is a Vite app, so css:install:tailwind adds @tailwindcss/vite at install time (docs/porting/out-of-scope.md, importmap-rails and propshaft are out of scope)",
      },
      {
        kind: "assert_no_node_files",
        value: null,
        as: null,
        reason:
          "app_generator_test.rb:983 asserts an importmap app has no Node files; importmap is not offered and every trails app is a Vite app (docs/porting/out-of-scope.md, importmap-rails and propshaft are out of scope)",
      },
    ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › css option with cssbundling gem":
    [
      {
        kind: "assert_gem",
        value: "s:cssbundling-rails",
        as: null,
        reason:
          "app_generator_test.rb:1012 asserts the cssbundling-rails Gemfile entry; cssbundling-rails is not ported (packages/trailties/CLAUDE.md, A Gemfile is a package.json) and css:install:postcss comes from @blazetrails/vite-trails",
      },
    ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › devcontainer": [
    {
      kind: "assert_file",
      value: "s:test/application_system_test_case.rb",
      as: null,
      reason:
        'app_generator_test.rb:1330 opens application_system_test_case.rb for the Capybara lines below; the generated SystemTestCase drives Playwright (packages/actionpack/CLAUDE.md, "System testing runs on Vitest (`SystemTestCase`, `SystemTesting::*`)")',
    },
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'app_generator_test.rb:1331 asserts the Capybara served_by line of application_system_test_case.rb; the generated SystemTestCase drives Playwright (packages/actionpack/CLAUDE.md, "System testing runs on Vitest (`SystemTestCase`, `SystemTesting::*`)")',
    },
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'app_generator_test.rb:1332 asserts the Capybara driven_by :selenium line of application_system_test_case.rb; the generated SystemTestCase drives Playwright (packages/actionpack/CLAUDE.md, "System testing runs on Vitest (`SystemTestCase`, `SystemTesting::*`)")',
    },
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'app_generator_test.rb:1333 asserts the Capybara browser: :remote line of application_system_test_case.rb; the generated SystemTestCase drives Playwright (packages/actionpack/CLAUDE.md, "System testing runs on Vitest (`SystemTestCase`, `SystemTesting::*`)")',
    },
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'app_generator_test.rb:1334 asserts the Capybara url: line of application_system_test_case.rb; the generated SystemTestCase drives Playwright (packages/actionpack/CLAUDE.md, "System testing runs on Vitest (`SystemTestCase`, `SystemTesting::*`)")',
    },
  ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › devcontainer no selenium when skipping system test":
    [
      {
        kind: "assert_not_includes",
        value: "s:CAPYBARA_SERVER_PORT",
        as: null,
        reason:
          'app_generator_test.rb:1568 asserts the Capybara server port variable; the devcontainer exports the Vitest system-testing server port instead (packages/actionpack/CLAUDE.md, "System testing runs on Vitest (`SystemTestCase`, `SystemTesting::*`)")',
      },
    ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › dockerfile": [
    {
      kind: "assert_no_match",
      value: null,
      as: null,
      reason:
        'app_generator_test.rb:1233 asserts no node-gyp because Rails defaults to importmap; docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope" makes Vite the default, so using_node? is true',
    },
  ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › hotwire": [
    {
      kind: "assert_gem",
      value: "s:turbo-rails",
      as: null,
      reason:
        "app_generator_test.rb:959 asserts the turbo-rails Gemfile entry; in trails turbo:install adds @hotwired/turbo-rails itself (docs/porting/out-of-scope.md, importmap-rails and propshaft are out of scope), and the test stubs that command",
    },
    {
      kind: "assert_gem",
      value: "s:stimulus-rails",
      as: null,
      reason:
        "app_generator_test.rb:960 asserts the stimulus-rails Gemfile entry; in trails stimulus:install adds @hotwired/stimulus itself, and the test stubs that command",
    },
  ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › inclusion of kamal storage volume":
    [
      {
        kind: "assert_equal",
        value: "n:1",
        as: null,
        reason:
          "app_generator_test.rb:709 counts the generator's bundle_command calls; run_kamal's bundle_command has no port (app_base.rb:739-740)",
      },
      {
        kind: "assert_equal",
        value: "n:1",
        as: null,
        reason:
          "app_generator_test.rb:710 counts the generator's bundle_command calls; run_kamal's bundle_command has no port (app_base.rb:739-740)",
      },
    ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › inclusion of kamal storage volume if only skip active storage is given":
    [
      {
        kind: "assert_equal",
        value: "n:1",
        as: null,
        reason:
          "app_generator_test.rb:719 counts the generator's bundle_command calls; run_kamal's bundle_command has no port (app_base.rb:739-740)",
      },
      {
        kind: "assert_equal",
        value: "n:1",
        as: null,
        reason:
          "app_generator_test.rb:720 counts the generator's bundle_command calls; run_kamal's bundle_command has no port (app_base.rb:739-740)",
      },
    ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › inclusion of ruby version": [
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'app_generator_test.rb:1079 reads ENV["RBENV_VERSION"], a Ruby version manager; .ruby-version is .node-version (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
    },
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'app_generator_test.rb:1081 reads ENV["rvm_ruby_string"], a Ruby version manager; .ruby-version is .node-version (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
    },
  ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › kamal files are skipped if required":
    [
      {
        kind: "assert_empty",
        value: null,
        as: null,
        reason:
          "app_generator_test.rb:688 greps the generator's bundle_command calls; run_kamal's bundle_command has no port (app_base.rb:739-740)",
      },
      {
        kind: "assert_empty",
        value: null,
        as: null,
        reason:
          "app_generator_test.rb:689 greps the generator's bundle_command calls; run_kamal's bundle_command has no port (app_base.rb:739-740)",
      },
    ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › kamal storage volume is skipped if required":
    [
      {
        kind: "assert_equal",
        value: "n:1",
        as: null,
        reason:
          "app_generator_test.rb:733 counts the generator's bundle_command calls; run_kamal's bundle_command has no port (app_base.rb:739-740)",
      },
      {
        kind: "assert_equal",
        value: "n:1",
        as: null,
        reason:
          "app_generator_test.rb:734 counts the generator's bundle_command calls; run_kamal's bundle_command has no port (app_base.rb:739-740)",
      },
    ],
  "trailties:generators/app_generator_test.rb › AppGeneratorTest › skip javascript option": [
    {
      kind: "assert_no_node_files",
      value: null,
      as: null,
      reason:
        "app_generator_test.rb:865 asserts no .node-version and no node-gyp in the Dockerfile; a trails app is a Node app, so both are always written (packages/trailties/CLAUDE.md, A Gemfile is a package.json)",
    },
  ],
  "trailties:generators/authentication_generator_test.rb › AuthenticationGeneratorTest › authentication generator":
    [
      {
        kind: "assert_equal",
        value: "s:class ApplicationController < ActionController::Base\n",
        as: "assert_equal",
        reason:
          "authentication_generator_test.rb:38 asserts the generated Ruby class line; the generator emits TypeScript, so the line is `export class ApplicationController extends ActionController.Base {` (packages/trailties/CLAUDE.md, A generated file is TypeScript)",
      },
      {
        kind: "assert_equal",
        value: "s:  include Authentication\n",
        as: "assert_equal",
        reason:
          "authentication_generator_test.rb:39 asserts the Ruby `include` line; the port asserts the TypeScript include line, `    include(this, Authentication);`, the first statement of the class's static block (packages/trailties/CLAUDE.md, A generated file is TypeScript)",
      },
    ],
  "trailties:generators/authentication_generator_test.rb › AuthenticationGeneratorTest › authentication generator with api flag":
    [
      {
        kind: "assert_equal",
        value: "s:class ApplicationController < ActionController::Base\n",
        as: "assert_equal",
        reason:
          "authentication_generator_test.rb:83 asserts the generated Ruby class line; the generator emits TypeScript, so the line is `export class ApplicationController extends ActionController.Base {` (packages/trailties/CLAUDE.md, A generated file is TypeScript)",
      },
      {
        kind: "assert_equal",
        value: "s:  include Authentication\n",
        as: "assert_equal",
        reason:
          "authentication_generator_test.rb:84 asserts the Ruby `include` line; the port asserts the TypeScript include line, `    include(this, Authentication);`, the first statement of the class's static block (packages/trailties/CLAUDE.md, A generated file is TypeScript)",
      },
    ],
  "trailties:generators/benchmark_generator_test.rb › BenchmarkGeneratorTest › generate benchmark":
    [
      {
        kind: "assert_file",
        value: "s:Gemfile",
        as: null,
        reason:
          'benchmark_generator_test.rb:18 asserts the Gemfile; benchmark-ips is not ported, so no package.json entry is written (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
      },
      {
        kind: "assert_match",
        value: 's:gem "benchmark-ips"',
        as: null,
        reason:
          'benchmark_generator_test.rb:19 asserts the `gem "benchmark-ips"` Gemfile entry; benchmark-ips is not ported (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
      },
      {
        kind: "assert_equal",
        value:
          's:# frozen_string_literal: true\n\nrequire_relative "../../config/environment"\n\n# Any benchmarking setup goes here...\n\nBenchmark.ips do |x|\n  x.report("before") { }\n  x.report("after") { }\n\n  x.compare!\nend\n',
        as: "assert_equal",
        reason:
          'benchmark_generator_test.rb:23 asserts a script body built on `Benchmark.ips`, the benchmark-ips gem\'s API; benchmark-ips is not ported, so the template times each report with `performance.now()` (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
      },
    ],
  "trailties:generators/benchmark_generator_test.rb › BenchmarkGeneratorTest › generate benchmark with reports":
    [
      {
        kind: "assert_equal",
        value:
          's:# frozen_string_literal: true\n\nrequire_relative "../../config/environment"\n\n# Any benchmarking setup goes here...\n\nBenchmark.ips do |x|\n  x.report("with_patch") { }\n  x.report("without_patch") { }\n\n  x.compare!\nend\n',
        as: "assert_equal",
        reason:
          'benchmark_generator_test.rb:54 asserts a script body built on `Benchmark.ips`, the benchmark-ips gem\'s API; benchmark-ips is not ported, so the template times each report with `performance.now()` (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
      },
    ],
  "trailties:generators/db_system_change_generator_test.rb › ChangeGeneratorTest › change from versioned gem to other versioned gem":
    [
      {
        kind: "assert_match",
        value: "s:# Use mysql2 as the database for Active Record",
        as: null,
        reason:
          'db_system_change_generator_test.rb:199 asserts the `# Use mysql2 as the database for Active Record` Gemfile comment; package.json holds no comments (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
      },
    ],
  "trailties:generators/db_system_change_generator_test.rb › ChangeGeneratorTest › change to mysql":
    [
      {
        kind: "assert_match",
        value: "s:# Use mysql2 as the database for Active Record",
        as: null,
        reason:
          'db_system_change_generator_test.rb:88 asserts the `# Use mysql2 as the database for Active Record` Gemfile comment; package.json holds no comments (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
      },
    ],
  "trailties:generators/db_system_change_generator_test.rb › ChangeGeneratorTest › change to postgresql":
    [
      {
        kind: "assert_match",
        value: "s:# Use pg as the database for Active Record",
        as: null,
        reason:
          'db_system_change_generator_test.rb:45 asserts the `# Use pg as the database for Active Record` Gemfile comment; package.json holds no comments (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
      },
    ],
  "trailties:generators/db_system_change_generator_test.rb › ChangeGeneratorTest › change to sqlite3":
    [
      {
        kind: "assert_match",
        value: "s:# Use sqlite3 as the database for Active Record",
        as: null,
        reason:
          'db_system_change_generator_test.rb:130 asserts the `# Use sqlite3 as the database for Active Record` Gemfile comment; package.json holds no comments (packages/trailties/CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)")',
      },
    ],
  "trailties:generators/plugin_generator_test.rb › PluginGeneratorTest › invalid plugin name raises an error":
    [
      {
        kind: "assert_equal",
        value:
          "s:Invalid plugin name Digest, constant Digest is already in use. Please choose another plugin name.\n",
        as: "assert_equal",
        reason:
          "plugin_generator_test.rb:103 collides with Ruby's stdlib Digest, which trails does not seat on TopLevel; the port collides with Trails",
      },
    ],
  "trailties:generators_test.rb › GeneratorsTest › find by namespace with context": [
    {
      kind: "assert_equal",
      value: "s:test_unit:model",
      as: "assert_equal",
      reason:
        'generators_test.rb:105 asserts the snake_case namespace; trails dasherizes a generator namespace (trails#9399, generators.trails.test.ts "resolves a generator from either spelling")',
    },
  ],
  "trailties:minitest/rails_plugin_test.rb › Minitest::RailsPluginTest › does not replace backtrace filter when using --backtrace option":
    [
      {
        kind: "assert_same",
        value: null,
        as: null,
        reason:
          "rails_plugin_test.rb:41-43 repeats the arm with the -b alias; Minitest.process_args is unported, so the port passes the parsed fullBacktrace option and the alias has no distinct input",
      },
    ],
  "trailties:railties/engine_test.rb › EngineTest › setting priority for engines with config.railties_order":
    [
      {
        kind: "assert_predicate",
        value: null,
        as: null,
        reason:
          'engine_test.rb:1527 asserts `/assets/foo.js` is not found; the asset pipeline it exercises is propshaft, which is not ported (docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)")',
      },
      {
        kind: "assert_predicate",
        value: null,
        as: null,
        reason:
          'engine_test.rb:1530 asserts `/assets/bar.js` is not found; the asset pipeline it exercises is propshaft, which is not ported (docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)")',
      },
    ],
};
