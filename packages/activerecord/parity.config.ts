import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [
    { name: "activerecord", tsRoot: "packages/activerecord/lib", testRoot: "packages/activerecord/test/cases/", testGlobs: ["packages/activerecord/test/**/*.test.ts", "packages/activerecord/test/**/behaviors/*-behavior.ts"], privates: true, extraSurface: "rowless" },
    { name: "activerecord-test-support", tsRoot: "packages/activerecord/test/support" },
  ],
  exempt: {
    hookDefinition: { activerecord: "CONVERGEABLE hook-definitions-scored-in-the-rails-units" },
    paramNames: { "activerecord-test-support": "CONVERGEABLE param-names-enroll-all" },
    extraSurface: { "activerecord-test-support": "CONVERGEABLE extra-surface-enroll-all" },
    inlinedFromBucket: { activerecord: "CONVERGEABLE inlined-from-bucket-enroll-all" },
    inlinedFromTags: { "activerecord-test-support": "CONVERGEABLE inlined-from-tags-enroll-all" },
    testGates: { "activerecord-test-support": "CONVERGEABLE test-gates-enroll-all" },
  },
  unportedFiles: [
    {
      testFile: "normalized_attribute_test.rb",
      tests: ["normalizes changed-in-place value before validation", "normalizes value on demand"],
      reason: "Both call `@aircraft.name.downcase!`, mutating a String in place; a JS string is an " + 'immutable primitive (docs/porting/strings.md, "Ruby Strings are JS string primitives").',
    },
    {
      testFile: "finder_test.rb",
      tests: ["symbols table ref"],
      reason: "Counts `Symbol.all_symbols`; a Ruby Symbol is a JS string, so there is no symbol " + 'table (CLAUDE.md, "Ruby idioms that do not translate literally").',
    },
    {
      testFile: "base_test.rb",
      tests: ["resetting column information doesn't remove attribute methods"],
      reason: "Relies on `method_missing` regenerating an undefined attribute method on read " + '(packages/activerecord/CLAUDE.md, "Records are not Proxies").',
    },
    {
      testFile: "marshal_serialization_test.rb",
      tests: ["deserializing rails 6 1 marshal basic", "deserializing rails 6 1 marshal with loaded association cache", "deserializing rails 7 1 marshal basic", "deserializing rails 7 1 marshal with loaded association cache"],
      reason: "Unmarshals Marshal blobs written by real Ruby Rails 6.1/7.1 processes; loading " + 'Ruby-written Marshal data is out of scope (docs/porting/runtime-facts.md, "Runtime facts Node does not expose").',
    },
    {
      testFile: "has_many_through_disable_joins_associations_test.rb",
      tests: ["empty on disable joins through", "empty on disable joins through using custom foreign key"],
      reason: "Asserts the through-id pluck runs at scope build; it is awaited on the way to SQL " + '(packages/activerecord/CLAUDE.md, "`Relation` is evaluated by an async query").',
    },
    {
      testFile: "destroy_association_async_job_test.rb",
      tests: ["destroy_association_async_job error shows a missing parent job class, as if ActiveJob were missing"],
      reason: "Relies on `autoload` deferring a class body that references an undefined parent; an ES " + 'import evaluates it eagerly (docs/porting/constant-resolution.md, "Call-time constant resolution").',
    },
    {
      testFile: "has_one_associations_test.rb",
      tests: ["has one proxy should not respond to private methods"],
      reason: "Asserts `respond_to?` differs for private methods; visibility has no runtime residue " + '(docs/porting/visibility.md, "Method visibility is compile-time only").',
    },
    {
      pattern: "tools.rb",
      package: "activerecord-test-support",
      reason: "Rails' rake/minitest test-runner plumbing: prepends adapter globbing onto " + "Rails::TestUnit::Runner and invokes it with ARGV. vitest fills that role in " + "trails — no port intended.",
    },
  ],
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "`encryption.rb` defines `module Cipher` (encryption.rb:22, `autoload` aside) before `encryption/cipher.rb` reopens it with the whole class-method surface, so all six land in the `encryption.rb` bucket and read as missing.",
        files: { "activerecord:encryption/cipher.rb": "encryption/cipher.ts" },
      },
      { reason: "`ARTest` is defined by `config.rb` first; `connection.rb` reopens it for the three connection helpers, which trails ports to `support/connection.ts`.", files: { "activerecord-test-support:connection.rb": "connection.ts" } },
      { reason: "ARTest's `expand_config` is typed on `NamedConnection` and `ARUNIT_ENTRY_NAMES`, both declared in connection.ts, which already imports from config.ts — porting it to config.ts would CREATE an import cycle.", files: { "activerecord-test-support:config.rb": "connection.ts" } },
    ],
    arityOverrideGroups: [
      {
        reason: "`build_having_clause` is `alias :build_having_clause :build_where_clause` " + "(query_methods.rb:1654), so the Ruby extractor records the alias with zero " + "positional params while the TS port spells the real `(opts, rest)` signature " + "it forwards to build_where_clause.",
        names: ["build_having_clause"],
        rubyFiles: ["relation/query_methods.rb", "relation.rb"],
      },
    ],
  },
} satisfies PackageParityConfig;
