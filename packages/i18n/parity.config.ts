import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "i18n", version: "v1.14.8" }],
  units: [{ name: "i18n", tsRoot: "packages/i18n/lib", testRoot: "packages/i18n/test/", privates: true, extraSurface: "tagged-only" }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      pattern: "backend/cache.rb",
      testFile: "backend/cache_test.rb",
      package: "i18n",
      reason: "PERMANENT: its `_fetch` reads a cache store inside the lookup, and every " + 'ActiveSupport::Cache store read is async — packages/i18n/CLAUDE.md \u00a7 "A translation lookup ' + 'is synchronous; the load is an awaited step". Opt-in mixin; no default ' + "configuration includes it.",
    },
    {
      pattern: "backend/interpolation_compiler.rb",
      testFile: "backend/interpolation_compiler_test.rb",
      package: "i18n",
      reason: "Pre-1.0: optional backend mixin — compiles interpolations into Ruby " + "procs via `eval`/`instance_eval`, which has no trails counterpart.",
    },
    {
      pattern: "backend/metadata.rb",
      testFile: "backend/metadata_test.rb",
      package: "i18n",
      reason: 'PERMANENT: attaches lookup metadata onto the translated String\'s singleton class — docs/porting/strings.md \u00a7 "Ruby Strings are JS string primitives (no mutable String carrier)" and docs/porting/out-of-scope.md \u00a7 "Core extensions are not installed on native prototypes".',
    },
    {
      testFile: "api/all_features_test.rb",
      package: "i18n",
      reason: 'PERMANENT: includes I18n::Backend::Cache and Metadata — packages/i18n/CLAUDE.md \u00a7 "A translation lookup is synchronous; the load is an awaited step" and docs/porting/strings.md \u00a7 "Ruby Strings are JS string primitives (no mutable String carrier)".',
    },
    {
      pattern: "tests/",
      package: "i18n",
      reason: "`lib/i18n/tests/*` are minitest mixins the gem ships so third-party " + "backends can run its conformance suite. Test-support scaffolding, not " + "library surface — trails' backend tests are vitest files instead.",
    },
    {
      pattern: "tests.rb",
      package: "i18n",
      reason: "Pre-1.0: the `I18n::Tests` namespace's autoload shim for the `tests/` " + "conformance mixins excluded above — a file that sits beside the " + "directory the pattern above reaches.",
    },
  ],
  conventions: {
    rubyFileTsOverrideGroups: [
      { reason: "The gem's umbrella file (`lib/i18n.rb`, scanned one level above libPath) owns real surface, unlike Rails' umbrella files. Without this the default rule would expect `../i18n.ts`, outside the package's `lib`.", files: { "i18n:../i18n.rb": "i18n.ts" } },
      {
        reason: "`interpolate/ruby.rb` reopens `module I18n`, which `backend/cache.rb` defines first — so without an entry here its `interpolate` / `interpolate_hash` are measured against `backend/cache.ts` and, since cache.rb is unported, drop out of accounting entirely.",
        files: { "i18n:interpolate/ruby.rb": "interpolate/ruby.ts" },
      },
    ],
    rubyOnlyClasses: [
      {
        fqn: "I18n::JSON",
        reason:
          "`i18n/lib/i18n/backend/key_value.rb:7-22` defines `I18n::JSON` at load " +
          "time as whichever JSON library is installed — `:11`/`:14` wrap `Oj` in " +
          "`encode`/`decode` when the gem is present, and `:19`-`:21` falls back " +
          "to `JSON = ActiveSupport::JSON`. It is a library-selection shim, not " +
          "behavior: JavaScript has `JSON` in the language, and its " +
          "`stringify`/`parse` are that `encode`/`decode`, which is what " +
          "`KeyValue` calls directly (`packages/i18n/lib/backend/key-value.ts`). " +
          "Mirroring it would mean adding a trails class whose whole body " +
          "forwards to a global the language already provides.",
      },
    ],
  },
} satisfies PackageParityConfig;
