import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  marks: ["arm-throw", "block-param", "param-name"],
  units: [{ name: "activesupport", tsRoot: "packages/activesupport/lib", testRoot: "packages/activesupport/test/", privates: true }],
  unportedFiles: [
    {
      pattern: "core_ext/thread/backtrace/location.rb",
      package: "activesupport",
      reason: "PERMANENT: `ErrorHighlight.spot` reads the Ruby AST node behind a frame; V8 exposes no such node, so a frame is spotted through actionpack's `SourceMapLocation#spot` instead.",
    },
    {
      pattern: "xml_mini/jdom.rb",
      testFile: "jdom_engine_test.rb",
      package: "activesupport",
      reason: "PERMANENT: JRuby-only; it drives Java's javax.xml DOM, which has no Node runtime.",
    },
    {
      pattern: "testing/parallelization.rb",
      package: "activesupport",
      reason: 'PERMANENT: forks worker processes and talks to them over DRb; vitest owns worker scheduling — CLAUDE.md \u00a7 "Runtime facts Node does not expose", the `fork` bullet (RFC 0246 Open question 2, ruled by the operator on 2026-11-19).',
    },
    {
      pattern: "testing/parallelization/server.rb",
      package: "activesupport",
      reason: 'PERMANENT: forks worker processes and talks to them over DRb; vitest owns worker scheduling — CLAUDE.md \u00a7 "Runtime facts Node does not expose", the `fork` bullet (RFC 0246 Open question 2, ruled by the operator on 2026-11-19).',
    },
    {
      pattern: "testing/parallelization/worker.rb",
      package: "activesupport",
      reason: 'PERMANENT: forks worker processes and talks to them over DRb; vitest owns worker scheduling — CLAUDE.md \u00a7 "Runtime facts Node does not expose", the `fork` bullet (RFC 0246 Open question 2, ruled by the operator on 2026-11-19).',
    },
    {
      pattern: "testing/parallelize_executor.rb",
      package: "activesupport",
      reason: 'PERMANENT: exists only to drive the `Parallelization` worker pool or a thread pool for Minitest; vitest owns worker scheduling — CLAUDE.md \u00a7 "Runtime facts Node does not expose", the `fork` bullet (RFC 0246 Open question 2, ruled by the operator on 2026-11-19).',
    },

    {
      testFile: "share_lock_test.rb",
      tests: ["killed thread loses lock"],
      reason: "Asserts that `Thread#kill` unwinds a thread holding a share so its `ensure` " + "releases the lock. ruby-compat's Thread#kill cannot unwind a JS body awaiting a " + "promise, so the killed thread's share is never released.",
    },
    {
      pattern: "dependencies/require_dependency.rb",
      testFile: "dependencies_test.rb",
      package: "activesupport",
      reason: 'PERMANENT: CLAUDE.md, "`Module#autoload` is a build step" and "The application loader is Zeitwerk".',
    },
    {
      testFile: "transliterate_test.rb",
      tests: [
        "transliterate handles strings with valid gb18030 encodings",
        "transliterate handles strings with incompatible encodings",
        "transliterate handles strings with invalid utf8 bytes",
        "transliterate handles strings with invalid us ascii bytes",
        "transliterate handles strings with invalid gb18030 bytes",
      ],
      reason:
        "Each case builds a String in a non-UTF-8 Ruby Encoding (`force_encoding`, " +
        "`\\xC3\\x28`) and asserts `transliterate`'s `Encoding::CompatibilityError` / " +
        "replacement-character behaviour (inflector/transliterate.rb:64-90). A JS string carries no " +
        "encoding tag and cannot hold an invalid byte sequence, so neither the input nor " +
        "the error can be constructed.",
    },
    {
      testFile: "concurrency/load_interlock_aware_monitor_test.rb",
      tests: ["lock owned by thread"],
      reason:
        "LoadInterlockAwareMonitor#synchronize hands the GVL back to the autoload interlock " +
        "while a second `Thread` contends for the monitor " +
        "(concurrency/load_interlock_aware_monitor.rb:8-25). The cases assert that hand-off from a " +
        "spawned thread; JS is single-threaded and has no monitor to contend for.",
    },
    {
      testFile: "attribute_accessor_per_thread_test.rb",
      tests: ["is shared between fibers", "is not shared between fibers if isolation level is fiber", "values should not bleed between threads"],
      reason:
        "`thread_mattr_accessor` stores through `ActiveSupport::IsolatedExecutionState`, and " +
        "these cases assert the value is or is not visible from a second `Thread`/`Fiber` " +
        "under each isolation level (core_ext/module/attribute_accessors_per_thread.rb). JS has " +
        "neither, and the source file is already an unported-file row above.",
    },
    {
      testFile: "core_ext/class/attribute_test.rb",
      tests: ["when defined in a class's singleton", "allow to prepend accessors"],
      reason:
        "The first declares `class_attribute` inside a class's own singleton " +
        "class (`class << self`), whose lookup chain is what core_ext/class/attribute.rb:86-120 " +
        "walks; the second asserts `singleton_class.prepend` wraps the generated reader and " +
        "writer. A JS class has no metaclass apart from its own statics and no " +
        "`Module#prepend`, so there is no receiver for either shape.",
    },
    {
      testFile: "core_ext/module/attribute_accessor_test.rb",
      tests: ["declaring attributes on singleton errors"],
      reason:
        "Asserts `mattr_accessor` inside `class << klass` raises TypeError " +
        "(core_ext/module/attribute_accessors.rb:56, :122) and that no `@@my_attr` lands in " +
        "`Module.class_variables`. Both the singleton-class body and Ruby class variables " +
        "are Ruby-only, so the guard has nothing to fire on in TS.",
    },
    {
      testFile: "descendants_tracker_test.rb",
      tests: [".descendants with garbage collected classes"],
      reason:
        "Creates an anonymous subclass inside a `Thread.new` so the Ruby GC can collect it, " +
        "then asserts `descendants` drops it — the WeakSet behaviour of " +
        "descendants_tracker.rb:59-65, :107. JS exposes no way to force collection and " +
        "FinalizationRegistry gives no observation point, so the case cannot be written " +
        "deterministically.",
    },
    {
      testFile: "json/encoding_test.rb",
      tests: ["process status", "non utf8 string transcodes"],
      reason: "Each encodes a Ruby-only receiver: `Process::Status` from a spawned child process via `$?` (encoding_test.rb:39-44), and a Shift_JIS String transcoded to UTF-8 (:84-89). Neither has a JS counterpart.",
    },
    {
      testFile: "time_zone_test.rb",
      tests: ["to yaml", "yaml load", "works as ruby time zone"],
      reason:
        "The two YAML cases round-trip a TimeZone through Psych's " +
        "`!ruby/object:ActiveSupport::TimeZone` tag; `works as ruby time zone` builds " +
        "`Time.new(2000, 1, 1, 1, in: zone)` and asserts `assert_same zone, time.zone` — " +
        "Ruby 3.1's `Time.new(in:)` keyword storing the TimeZone itself as the receiver's " +
        "zone object (time_zone_test.rb, `test_works_as_ruby_time_zone`). A JS `Date` has " +
        "no zone slot to hold it.",
    },
    {
      testFile: "core_ext/string_ext_test.rb",
      tests: ["emits normal string YAML"],
      reason: 'Asserts `"foo".html_safe.to_yaml(foo: 1)` emits the same Psych document as ' + '`"foo".to_yaml` (string_ext_test.rb:1077), i.e. that SafeBuffer does not leak its ' + "own YAML tag. Psych is unported.",
    },
    {
      testFile: "core_ext/object/inclusion_test.rb",
      tests: ["in module"],
      reason:
        "`A.in?(B)` where A is a Module and B a class that `include A` resolves through " +
        "`Module#include?`, i.e. the Ruby ancestor chain (inclusion_test.rb:40-56). JS has " +
        "no module ancestry and no `include?` on a class, so `in?` has nothing to delegate " +
        "to. The file's `no method catching` sibling is portable and stays counted.",
    },
    {
      testFile: "core_ext/array/conversions_test.rb",
      tests: ["to xml with non hash different type elements"],
      reason:
        'Asserts `[1, 2.0, "3"].to_xml` tags the second element ' +
        '`<object type="float">2.0</object>` (conversions_test.rb:172-179). Ruby\'s `2.0` is a ' +
        "Float and `1` an Integer; JS has one number type where `2.0 === 2`, so the literal " +
        "cannot carry the Float-ness the assertion is about. The file's other eleven " +
        "`to_xml` cases are portable and stay counted.",
    },
    {
      testFile: "core_ext/module_test.rb",
      className: "ModuleTest",
      tests: ["private delegate", "private delegate prefixed", "private delegate with private option", "some public some private delegate with private option", "private delegate prefixed with private option"],
      reason:
        "Each asserts `assert_not_respond_to place, :street` for a delegate made private by " +
        "`private(*delegate(...))` or `delegate ..., private: true` " +
        "(core_ext/module_test.rb:500-590). trails carries no method visibility at run time " +
        "(see CLAUDE.md, 'Method visibility is compile-time only'), so a defined delegate " +
        "answers `respond_to?` at both arities. The file's other delegate cases stay counted.",
    },
    {
      testFile: "configurable_test.rb",
      className: "ConfigurableActiveSupport",
      tests: ["the config_accessor method should not be publicly callable"],
      reason:
        "Asserts `assert_raises NoMethodError` on calling the private class method " +
        "`config_accessor` from outside the class body (configurable_test.rb:125-131, " +
        "`private :config_accessor`, configurable.rb:129). trails carries no method " +
        "visibility at run time (see CLAUDE.md, 'Method visibility is compile-time only'). " +
        "The file's other nine cases stay counted.",
    },
  ],
  conventions: {
    rubyFileTsOverrideGroups: [
      { reason: "The TS file's name or directory differs from the Ruby one: an engine's app/ layout, a renamed gem entry file, or a module folded into the file trails ports it with.", files: { "activesupport:inflector/methods.rb": "inflector.ts" } },
      {
        reason: "Real ports that live under a different file name than the Ruby one, found by triaging the buckets #6414 un-hid (RFC 0072). Without these the members read as missing while the TS file next door defines them.",
        files: { "activesupport:core_ext/string/inflections.rb": "inflector.ts" },
      },
      {
        reason:
          "Same reopening shape: this file reopens `class Integer` first, so its bucket owns all of Integer's core_ext surface — `ordinalize`/`ordinal` here plus `multiple_of?` (multiple.rb) and `months`/`years` (time.rb). trails splits those across `inflector.ts` and `duration.ts`, so the barrel is the only file that holds the whole bucket.",
        files: { "activesupport:core_ext/integer/inflections.rb": "index.ts" },
      },
      {
        reason:
          "`Time`, `Date` and `DateTime` are each first reopened by a different core_ext file — `object/blank.rb:186`, `date/acts_like.rb:5` and `date_time/acts_like.rb:6` — so the three `calculations.rb` reopenings (`time/calculations.rb:11`, `date/calculations.rb:10`, `date_time/calculations.rb:5`) contribute 129 methods to buckets named after files that define none of them. Each has its own receiver and its own file at the path the default rule already produces, and the three entries below are what split those buckets off the first reopenings. `ActiveSupport::JSON` is defined by `json/decoding.rb:12` first, so the module's whole singleton surface — `encode`/`dump` from `json/encoding.rb:16-43` included — buckets there. trails splits the two Ruby modules the way Rails documents them: `ActiveSupport::JSON` on `json.ts`, `ActiveSupport::JSON::Encoding` on `json/encoding.ts`.",
        files: { "activesupport:json/decoding.rb": "json.ts" },
      },
      {
        reason: "The `Time` arm is the reopening of `Time` itself, ported onto trails' `Time` (`packages/date/lib/time.ts`) by the mixin idiom, so it has its own file; the entry splits the bucket off `object/blank.rb` (Time's first reopening).",
        files: { "activesupport:core_ext/time/calculations.rb": "core-ext/time/calculations.ts" },
      },
      {
        reason:
          "The `Date` arm widens through `in_time_zone` before delegating to the `Time` arm (`date/calculations.rb:55-87`), so it has its own receiver — `Temporal.PlainDate` — and its own file. The entry is what splits the bucket off `date/acts_like.rb` (Date's first reopening); the path it names is the one the default rule would produce anyway.",
        files: { "activesupport:core_ext/date/calculations.rb": "core-ext/date/calculations.ts" },
      },
      {
        reason:
          "The `DateTime` arm answers a DateTime — a civil date at an offset — where the `Time` arm answers an instant, so it has its own receiver (`Temporal.PlainDateTime | Temporal.ZonedDateTime`) and its own file. As with the `Date` entry above, the path it names is the one the default rule would produce anyway; the entry is what splits the bucket off `date_time/acts_like.rb` (DateTime's first reopening).",
        files: { "activesupport:core_ext/date_time/calculations.rb": "core-ext/date-time/calculations.ts" },
      },
      {
        reason:
          "The activesupport `core_ext/*` reopenings. Ruby splits one class's extensions across a file per concern and reopens the class in each; the extractor stamps the entity with whichever reopening came first (`object/blank.rb` for String, `object/duplicable.rb` for Hash, …), so every other file's methods are measured against a TS counterpart that defines none of them. trails collapses each class's core_ext surface into one module — `hash-utils.ts`, `string-utils.ts`, `module-ext.ts` — so the mapping is many Ruby files to the one TS file, the same shape as `inflector.ts` above.",
        files: { "activesupport:core_ext/hash/keys.rb": "hash-utils.ts", "activesupport:core_ext/hash/reverse_merge.rb": "hash-utils.ts", "activesupport:core_ext/hash/deep_transform_values.rb": "hash-utils.ts", "activesupport:core_ext/object/deep_dup.rb": "hash-utils.ts" },
      },
      { reason: "`to_query` is defined on Object, Array and Hash by this one file; trails carries all three arms on the hash helpers.", files: { "activesupport:core_ext/object/to_query.rb": "hash-utils.ts" } },
      {
        reason:
          "`json.rb` reopens ~25 classes to define `as_json` on each, but `Object`, `Time`, `Hash` and friends are all first opened by another core_ext file, so their `as_json` buckets there and is measured against a TS counterpart that has none. `Object#as_json`'s landed on `index.ts` — the barrel the misplaced-file cluster picks for `object/acts_like.rb` — where it paired with `TimeWithZone#asJson`. The entry gives json.rb its own bucket, so every arm is measured against the file trails actually ports them to.",
        files: {
          "activesupport:core_ext/object/json.rb": "core-ext/object/json.ts",
          "activesupport:core_ext/string/filters.rb": "string-utils.ts",
          "activesupport:core_ext/string/access.rb": "string-utils.ts",
          "activesupport:core_ext/string/indent.rb": "string-utils.ts",
          "activesupport:core_ext/string/strip.rb": "string-utils.ts",
          "activesupport:core_ext/module/attr_internal.rb": "module-ext.ts",
          "activesupport:core_ext/module/attribute_accessors.rb": "module-ext.ts",
          "activesupport:core_ext/module/introspection.rb": "module-ext.ts",
          "activesupport:core_ext/module/delegation.rb": "module-ext.ts",
          "activesupport:core_ext/module/anonymous.rb": "module-ext.ts",
        },
      },
      { reason: "Range keeps Rails' per-concern file layout in trails, so these map by the default rule — but Range's home bucket is `core_ext/range/each.rb`, so the reopening still needs the entry.", files: { "activesupport:core_ext/range/overlap.rb": "core-ext/range/overlap.ts" } },
      {
        reason: "The conversions cluster. Each reopening has its own receiver and its own file, at the path the default rule already produces: `Time#to_fs` and `Date#to_fs` are two different Ruby methods and can only both be ported once they no longer share one TS file.",
        files: { "activesupport:core_ext/time/conversions.rb": "core-ext/time/conversions.ts", "activesupport:core_ext/date/conversions.rb": "core-ext/date/conversions.ts" },
      },
      {
        reason: "The DateTime arm reads the receiver's own `offset` and Julian day rather than an instant, so it sits on the DateTime receiver next to `date_time/calculations.rb`'s members, at the path the default rule already produces.",
        files: { "activesupport:core_ext/date_time/conversions.rb": "core-ext/date-time/conversions.ts", "activesupport:core_ext/time/compatibility.rb": "core-ext/time/compatibility.ts", "activesupport:core_ext/date_time/compatibility.rb": "core-ext/date-time/compatibility.ts" },
      },
      {
        reason:
          "`date_time/acts_like.rb:6` is DateTime's FIRST reopening, so the whole `DateTime` bucket — `preserve_timezone` and `utc_to_local_returns_utc_offset_times`, which `DateAndTime::Compatibility` mixes in from `date_and_time/compatibility.rb` — is stamped with this file's name, which defines neither. trails carries that pair on the one `DateAndTime::Compatibility` module, so the bucket is measured there. (The two `acts_like_*?` markers the file really does define are skipped below.)",
        files: { "activesupport:core_ext/date_time/acts_like.rb": "core-ext/date-and-time/compatibility.ts", "activesupport:core_ext/time/acts_like.rb": "time-ext.ts" },
      },
      {
        reason: "The String arm is its own file: `String#to_time` / `#to_date` are `time-ext.ts`'s `Time` names on a different receiver, so pointing the bucket here masked the String ports behind the Time ones.",
        files: {
          "activesupport:core_ext/string/conversions.rb": "core-ext/string/conversions.ts",
          "activesupport:core_ext/string/zones.rb": "core-ext/string/zones.ts",
          "activesupport:core_ext/time/zones.rb": "time-zone-config.ts",
          "activesupport:core_ext/numeric/time.rb": "duration.ts",
          "activesupport:core_ext/integer/time.rb": "duration.ts",
          "activesupport:core_ext/date/blank.rb": "core-ext/object/blank.ts",
          "activesupport:core_ext/date_time/blank.rb": "core-ext/object/blank.ts",
          "activesupport:core_ext/pathname/blank.rb": "core-ext/object/blank.ts",
        },
      },
      {
        reason: "slice.rb's two methods (`slice!`, `extract!`) moved out of the collapsed `hash-utils.ts` onto Rails' own file layout by #6468 / #6499, so the reopening bucket follows them; the path is the one the default rule produces anyway. (`Hash#slice` itself is core Ruby, not this file.)",
        files: {
          "activesupport:core_ext/hash/slice.rb": "core-ext/hash/slice.ts",
          "activesupport:core_ext/hash/except.rb": "hash-utils.ts",
          "activesupport:core_ext/hash/deep_merge.rb": "hash-utils.ts",
          "activesupport:core_ext/string/exclude.rb": "string-utils.ts",
          "activesupport:core_ext/object/with.rb": "core-ext/object/with.ts",
          "activesupport:core_ext/class/subclasses.rb": "module-ext.ts",
          "activesupport:core_ext/module/redefine_method.rb": "class-attribute.ts",
        },
      },
      {
        reason: "`class_attribute` and the `redefine_method` / `redefine_singleton_method` it generates with live in one file here, so the reopening follows redefine_method.rb's entry above rather than claiming its own path.",
        files: { "activesupport:core_ext/class/attribute.rb": "class-attribute.ts", "activesupport:inflector/transliterate.rb": "transliterate.ts" },
      },
    ],
  },
} satisfies PackageParityConfig;
