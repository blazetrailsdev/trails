import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { isTestFileUnported } from "@blazetrails/parity/unported-files";
import {
  aliasKey,
  arClosureResult,
  CROSS_PACKAGE_TEST_FILES,
  assertionKindMismatch,
  compareFileResults,
  isAssertionCountMismatch,
  main,
  matchesInterpolatedPath,
  patternMatchOrder,
  tsTestPath,
  PKG_SRC_DIRS,
  misplacedLocation,
  sharingPackages,
  normalize,
  parseMinExtra,
  classPathQualified,
  rejectsSiblingClassCandidate,
  rubyToConventionTs,
  SHARED_CACHE_BEHAVIORS_DIR,
  type ConventionFileResult,
} from "../../lib/test-compare/compare.js";

/** Build a ConventionFileResult with only the fields the helpers read. */
function file(over: Partial<ConventionFileResult>): ConventionFileResult {
  return {
    rubyFile: "x_test.rb",
    conventionTsFile: "x.test.ts",
    tsFileExists: true,
    rubyTestCount: 0,
    matched: 0,
    matchedSkipped: 0,
    matchedPermanent: 0,
    unportedTests: 0,
    wrongDescribe: 0,
    misplaced: 0,
    missing: 0,
    extra: 0,
    ...over,
  };
}

describe("parseMinExtra", () => {
  it("returns 0 when the flag is absent", () => {
    expect(parseMinExtra(["--package", "activerecord", "--sort-extra"])).toBe(0);
  });

  it("parses --min-extra=N", () => {
    expect(parseMinExtra(["--min-extra=50"])).toBe(50);
    expect(parseMinExtra(["--min-extra=0"])).toBe(0);
  });

  it("throws on non-numeric, negative, or empty values", () => {
    expect(() => parseMinExtra(["--min-extra=abc"])).toThrow(/non-negative number/);
    expect(() => parseMinExtra(["--min-extra=-3"])).toThrow(/non-negative number/);
    expect(() => parseMinExtra(["--min-extra="])).toThrow(/non-negative number/);
  });
});

describe("compareFileResults", () => {
  it("with --sort-extra, orders by extra descending", () => {
    const files = [
      file({ rubyFile: "low", extra: 2 }),
      file({ rubyFile: "high", extra: 414 }),
      file({ rubyFile: "mid", extra: 50 }),
    ];
    files.sort((a, b) => compareFileResults(a, b, true));
    expect(files.map((f) => f.rubyFile)).toEqual(["high", "mid", "low"]);
  });

  it("ignores extra when --sort-extra is off (misplaced-first default)", () => {
    const files = [
      file({ rubyFile: "bloated", extra: 414, misplaced: 0 }),
      file({ rubyFile: "moved", extra: 0, misplaced: 3 }),
    ];
    files.sort((a, b) => compareFileResults(a, b, false));
    expect(files.map((f) => f.rubyFile)).toEqual(["moved", "bloated"]);
  });

  it("falls back to default ordering when extra counts tie", () => {
    const files = [
      file({ rubyFile: "missing-ts", extra: 5, tsFileExists: false }),
      file({ rubyFile: "present", extra: 5, tsFileExists: true }),
    ];
    files.sort((a, b) => compareFileResults(a, b, true));
    expect(files.map((f) => f.rubyFile)).toEqual(["present", "missing-ts"]);
  });
});

describe("isAssertionCountMismatch", () => {
  it("flags differing counts on an implemented pair", () => {
    expect(isAssertionCountMismatch(3, 2, false)).toBe(true);
  });

  it("does not flag equal counts", () => {
    expect(isAssertionCountMismatch(2, 2, false)).toBe(false);
  });

  it("never flags a pending/it.skip stub (0 assertions is legitimate)", () => {
    expect(isAssertionCountMismatch(3, 0, true)).toBe(false);
  });

  it("does not flag when either side's count is unknown", () => {
    expect(isAssertionCountMismatch(undefined, 2, false)).toBe(false);
    expect(isAssertionCountMismatch(2, undefined, false)).toBe(false);
  });
});

describe("assertionKindMismatch", () => {
  it("flags a kind divergence (Rails equality, trails truthiness)", () => {
    const m = assertionKindMismatch(["assert_equal"], ["toBeTruthy"], false);
    expect(m).toEqual({
      deltas: [
        { kind: "equal", rails: 1, trails: 0 },
        { kind: "truthy", rails: 0, trails: 1 },
      ],
      railsUnmapped: [],
      trailsUnmapped: [],
    });
  });

  it("does not flag when normalized kinds line up despite different names", () => {
    // assert_equal ~ toBe (equal), assert_nil ~ toBeNull (nil).
    expect(assertionKindMismatch(["assert_equal", "assert_nil"], ["toBe", "toBeNull"], false)).toBe(
      null,
    );
  });

  it("reports unmapped kinds but does not flag on them alone", () => {
    // Both sides' only assertion is unmapped → no mapped divergence → null,
    // even though the raw kinds differ.
    expect(assertionKindMismatch(["assert_cycle"], ["toHaveBeenCalled"], false)).toBe(null);
  });

  it("never flags a pending stub or a pair missing kind data", () => {
    expect(assertionKindMismatch(["assert_equal"], ["toBeTruthy"], true)).toBe(null);
    expect(assertionKindMismatch(undefined, ["toBeTruthy"], false)).toBe(null);
    expect(assertionKindMismatch(["assert_equal"], undefined, false)).toBe(null);
  });
});

describe("rubyToConventionTs", () => {
  it("aliases railtie/railties path segments to trailtie/trailties", () => {
    // Trails renames the Railtie concept; a ported `railtie_test.rb` lives at
    // `trailtie.test.ts`, so the mapping must alias to credit the port.
    expect(rubyToConventionTs("railtie_test.rb", "activemodel")).toBe("trailtie.test.ts");
    expect(rubyToConventionTs("railties/railtie_test.rb", "trailties")).toBe(
      "trailties/trailtie.test.ts",
    );
  });

  it("strips the i18n gem's test/i18n directory, which mirrors its lib/i18n root", () => {
    expect(rubyToConventionTs("i18n/exceptions_test.rb", "i18n")).toBe("exceptions.test.ts");
    expect(rubyToConventionTs("i18n_test.rb", "i18n")).toBe("i18n.test.ts");
    expect(rubyToConventionTs("backend/simple_test.rb", "i18n")).toBe("backend/simple.test.ts");
    // Only scoped to the i18n package — activesupport has its own i18n/ tests.
    expect(rubyToConventionTs("i18n/exceptions_test.rb", "activesupport")).toBe(
      "i18n/exceptions.test.ts",
    );
  });

  it("strips activejob's test/cases directory, which names no lib/active_job directory", () => {
    expect(rubyToConventionTs("cases/queue_naming_test.rb", "activejob")).toBe(
      "queue-naming.test.ts",
    );
    expect(rubyToConventionTs("serializers/time_with_zone_serializer_test.rb", "activejob")).toBe(
      "serializers/time-with-zone-serializer.test.ts",
    );
  });

  it("maps activerecord's test/activejob files, which sit beside test/cases", () => {
    expect(
      rubyToConventionTs("../activejob/destroy_association_async_job_test.rb", "activerecord"),
    ).toBe("destroy-association-async-job.test.ts");
    expect(rubyToConventionTs("../activejob/job_runtime_test.rb", "activerecord")).toBe(
      "trailties/job-runtime.test.ts",
    );
  });

  it("strips the spec_ prefix rack-style gem suites carry", () => {
    expect(rubyToConventionTs("spec_auth_basic.rb", "rack")).toBe("auth-basic.test.ts");
    expect(rubyToConventionTs("spec_body_proxy.rb", "rack")).toBe("body-proxy.test.ts");
  });

  it("strips rack-test's leading rack/ and test/ segments and its _spec suffix", () => {
    expect(rubyToConventionTs("rack/test_spec.rb", "rack-test")).toBe("test.test.ts");
    expect(rubyToConventionTs("rack/test/cookie_jar_spec.rb", "rack-test")).toBe(
      "cookie-jar.test.ts",
    );
    expect(rubyToConventionTs("rack/test/cookie_spec.rb", "rack-test")).toBe("cookie.test.ts");
    expect(rubyToConventionTs("rack/test/cookie_object_spec.rb", "rack-test")).toBe(
      "cookie-object.test.ts",
    );
    expect(rubyToConventionTs("rack/test/methods_spec.rb", "rack-test")).toBe("methods.test.ts");
    expect(rubyToConventionTs("rack/test/multipart_spec.rb", "rack-test")).toBe(
      "multipart.test.ts",
    );
    expect(rubyToConventionTs("rack/test/uploaded_file_spec.rb", "rack-test")).toBe(
      "uploaded-file.test.ts",
    );
    expect(rubyToConventionTs("rack/test/utils_spec.rb", "rack-test")).toBe("utils.test.ts");
  });

  it("strips chronic's test_ prefix", () => {
    expect(rubyToConventionTs("test_repeater_day_name.rb", "chronic")).toBe(
      "repeater-day-name.test.ts",
    );
    expect(rubyToConventionTs("test_chronic.rb", "chronic")).toBe("chronic.test.ts");
  });

  it("strips tzinfo's tc_ prefix and kebabs its subdirectory", () => {
    expect(rubyToConventionTs("tc_timezone_proxy.rb", "tzinfo")).toBe("timezone-proxy.test.ts");
    expect(rubyToConventionTs("data_sources/tc_zoneinfo_reader.rb", "tzinfo")).toBe(
      "data-sources/zoneinfo-reader.test.ts",
    );
  });

  it("counts tzinfo's tc_ files in the denominator instead of dropping them as unported", () => {
    for (const file of [
      "tc_timezone.rb",
      "data_sources/tc_ruby_data_source.rb",
      "format1/tc_country_definer.rb",
      "format2/tc_timezone_definer.rb",
    ]) {
      expect(isTestFileUnported(file, "tzinfo")).toBe(false);
    }
  });

  it("strips fugit's _spec suffix", () => {
    expect(rubyToConventionTs("cron_spec.rb", "fugit")).toBe("cron.test.ts");
  });

  it("drops listen's spec lib root", () => {
    expect(rubyToConventionTs("lib/listen/listener_spec.rb", "listen")).toBe(
      "listen/listener.test.ts",
    );
    expect(rubyToConventionTs("lib/listen_spec.rb", "listen")).toBe("listen.test.ts");
    expect(rubyToConventionTs("acceptance/listen_spec.rb", "listen")).toBe(
      "acceptance/listen.test.ts",
    );
  });

  it("strips zeitwerk's test_ prefix", () => {
    expect(rubyToConventionTs("lib/test_null_inflector.rb", "zeitwerk")).toBe(
      "null-inflector.test.ts",
    );
  });

  it("keeps zeitwerk's test directories below lib/zeitwerk", () => {
    expect(rubyToConventionTs("lib/zeitwerk/test_nsfiles.rb", "zeitwerk")).toBe("nsfiles.test.ts");
    expect(rubyToConventionTs("lib/zeitwerk/loader/file_system/test_ls.rb", "zeitwerk")).toBe(
      "loader/file-system/ls.test.ts",
    );
  });

  it("drops solid_queue's and solid_cable's test bucket dirs", () => {
    expect(rubyToConventionTs("models/solid_queue/ready_execution_test.rb", "solid-queue")).toBe(
      "ready-execution.test.ts",
    );
    expect(rubyToConventionTs("unit/worker_test.rb", "solid-queue")).toBe("worker.test.ts");
    expect(rubyToConventionTs("integration/puma/plugin_test.rb", "solid-queue")).toBe(
      "integration/puma/plugin.test.ts",
    );
    expect(
      rubyToConventionTs(
        "lib/action_cable/subscription_adapter/solid_cable_test.rb",
        "solid-cable",
      ),
    ).toBe("action-cable/subscription-adapter/solid-cable.test.ts");
    expect(rubyToConventionTs("jobs/trim_job_test.rb", "solid-cable")).toBe("trim-job.test.ts");
  });

  it("keeps solid_cache's lib/ dir and maps its behaviors onto -behavior.ts", () => {
    expect(
      rubyToConventionTs(
        "lib/generators/solid_cache/solid_cache/install_generator_test.rb",
        "solid-cache",
      ),
    ).toBe("lib/generators/solid-cache/solid-cache/install-generator.test.ts");
    expect(rubyToConventionTs("unit/behaviors/cache_store_behavior.rb", "solid-cache")).toBe(
      "behaviors/cache-store-behavior.ts",
    );
    expect(rubyToConventionTs("unit/stats_test.rb", "solid-cache")).toBe("stats.test.ts");
  });

  it("strips omniauth-oauth2's _spec suffix", () => {
    expect(rubyToConventionTs("omniauth/strategies/oauth2_spec.rb", "omniauth-oauth2")).toBe(
      "omniauth/strategies/oauth2.test.ts",
    );
  });

  it("strips raabro's _spec suffix", () => {
    expect(rubyToConventionTs("sample_xel_spec.rb", "raabro")).toBe("sample-xel.test.ts");
  });

  it("strips et-orbi's _test suffix", () => {
    expect(rubyToConventionTs("eo_time_test.rb", "et-orbi")).toBe("eo-time.test.ts");
    expect(rubyToConventionTs("module_test.rb", "et-orbi")).toBe("module.test.ts");
  });

  it("strips thor's _spec suffix and keeps its lib-relative spec path", () => {
    expect(rubyToConventionTs("actions/create_file_spec.rb", "thor")).toBe(
      "actions/create-file.test.ts",
    );
    expect(rubyToConventionTs("parser/options_spec.rb", "thor")).toBe("parser/options.test.ts");
    expect(rubyToConventionTs("thor_spec.rb", "thor")).toBe("thor.test.ts");
    expect(rubyToConventionTs("line_editor/basic_spec.rb", "thor")).toBe(
      "line-editor/basic.test.ts",
    );
  });

  it("maps rack-cache's flat test/<name>_test.rb files onto kebab-case test files", () => {
    expect(rubyToConventionTs("cache_control_test.rb", "rack-cache")).toBe("cache-control.test.ts");
    expect(rubyToConventionTs("cache_test.rb", "rack-cache")).toBe("cache.test.ts");
    expect(rubyToConventionTs("context_test.rb", "rack-cache")).toBe("context.test.ts");
    expect(rubyToConventionTs("entity_store_test.rb", "rack-cache")).toBe("entity-store.test.ts");
    expect(rubyToConventionTs("key_test.rb", "rack-cache")).toBe("key.test.ts");
    expect(rubyToConventionTs("meta_store_test.rb", "rack-cache")).toBe("meta-store.test.ts");
    expect(rubyToConventionTs("options_test.rb", "rack-cache")).toBe("options.test.ts");
    expect(rubyToConventionTs("request_test.rb", "rack-cache")).toBe("request.test.ts");
    expect(rubyToConventionTs("response_test.rb", "rack-cache")).toBe("response.test.ts");
    expect(rubyToConventionTs("storage_test.rb", "rack-cache")).toBe("storage.test.ts");
  });

  it("strips rack-session's leading session_ segment, which mirrors its lib/rack/session root", () => {
    expect(rubyToConventionTs("spec_session_pool.rb", "rack-session")).toBe("pool.test.ts");
    expect(rubyToConventionTs("spec_session_cookie.rb", "rack-session")).toBe("cookie.test.ts");
    expect(rubyToConventionTs("spec_session_abstract_id.rb", "rack-session")).toBe(
      "abstract-id.test.ts",
    );
    // Only scoped to rack-session — rack itself keeps a `session` segment.
    expect(rubyToConventionTs("spec_session.rb", "rack")).toBe("session.test.ts");
  });

  it("leaves unaliased paths unchanged apart from kebab-casing", () => {
    expect(rubyToConventionTs("relation/where_test.rb", "activerecord")).toBe(
      "relation/where.test.ts",
    );
  });
});

describe("classPathQualified", () => {
  it("writes the class segment as the Rails class path under an enclosing module", () => {
    expect(
      classPathQualified({
        ancestors: ["TestHelperTest"],
        description: "mail",
        rubyClass: "TestHelperTest",
        rubyClassPath: "ActionMailbox::TestHelperTest",
      }),
    ).toBe("actionmailbox::testhelpertest > mail");
  });

  it("answers undefined for a class with no enclosing module", () => {
    expect(
      classPathQualified({ ancestors: ["FooTest"], description: "x", rubyClass: "FooTest" }),
    ).toBeUndefined();
  });
});

describe("rejectsSiblingClassCandidate", () => {
  it("refuses a candidate under a sibling class when the name collides", () => {
    expect(
      rejectsSiblingClassCandidate("CompositeForeignKeyTest", 2, [
        "migration",
        "ForeignKeyTest",
        "foreign key exists",
      ]),
    ).toBe(true);
  });

  it("accepts a candidate under the test's own class", () => {
    expect(
      rejectsSiblingClassCandidate("CompositeForeignKeyTest", 2, [
        "migration",
        "CompositeForeignKeyTest",
        "foreign key exists",
      ]),
    ).toBe(false);
  });

  it("accepts a candidate under a describe that qualifies the class with its module", () => {
    expect(
      rejectsSiblingClassCandidate("WithMountedEngine", 2, [
        "TestGenerationPrefix::WithMountedEngine",
        "[ENGINE] relative path root uses SCRIPT_NAME from request",
      ]),
    ).toBe(false);
  });

  it("keys on the name alone when the name does not collide", () => {
    expect(
      rejectsSiblingClassCandidate("CompositeForeignKeyTest", 1, [
        "migration",
        "ForeignKeyTest",
        "foreign key exists",
      ]),
    ).toBe(false);
  });

  it("refuses a flat port, which names no class to key on", () => {
    expect(
      rejectsSiblingClassCandidate("CompositeForeignKeyTest", 2, [
        "migration",
        "foreign key exists",
      ]),
    ).toBe(true);
    expect(rejectsSiblingClassCandidate(undefined, 2, ["x"])).toBe(false);
  });
});

describe("normalize", () => {
  // `def test__parse__2` (vendor/date/v3.5.1/test/date/test_date_parse.rb:477) and
  // `def test_parse__2` (:563) reach the comparer as " parse  2" and
  // "parse  2" — extract-ruby-tests.rb:648 maps each underscore to a space.
  it("keeps a leading space, so a test__x / test_x pair stays two paths", () => {
    expect(normalize(" parse  2")).not.toBe(normalize("parse  2"));
    for (const name of ["parse", "parse  2", "iso8601", "xmlschema", "jisx0301"]) {
      expect(normalize(` ${name}`)).not.toBe(normalize(name));
    }
  });

  it("collapses an inner run and drops a trailing one", () => {
    expect(normalize("PARSE\n\t 2 ")).toBe("parse 2");
  });
});

describe("aliasKey", () => {
  it("space-prefixes the description of a key that has none", () => {
    expect(aliasKey("plus")).toBe(" plus");
    expect(aliasKey("testdatearith > plus")).toBe("testdatearith >  plus");
  });

  it("gives a key whose description is already space-prefixed no alias", () => {
    expect(aliasKey(" plus")).toBeUndefined();
    expect(aliasKey("testdatearith >  plus")).toBeUndefined();
  });
});

describe("arClosureResult", () => {
  // The closure is passed explicitly: `closureFiles()` walks `vendor/rails`,
  // which the unit-test job does not populate.
  const closure = ["active_support/core_ext/object/blank.rb"];
  const files = [
    // core_ext/object/blank.rb is in the AR closure (R1 on the stem).
    file({ rubyFile: "core_ext/object/blank_test.rb", rubyTestCount: 10, matched: 8 }),
    // Cache behaviors are the out-of-closure remainder RFC 0105 reconciles.
    file({
      rubyFile: "cache/stores/memory_store_test.rb",
      rubyTestCount: 10,
      matched: 6,
      matchedSkipped: 1,
    }),
  ];

  it("partitions the files by the AR-closure manifest", () => {
    const { inClosure, outOfClosure } = arClosureResult(files, closure);
    expect(inClosure.files).toBe(1);
    expect(inClosure.totalRubyTests).toBe(10);
    expect(inClosure.percent).toBe(80);
    expect(outOfClosure.files).toBe(1);
    expect(outOfClosure.percent).toBe(50);
  });

  it("sums back to the package totals it partitions", () => {
    const { inClosure, outOfClosure } = arClosureResult(files, closure);
    expect(inClosure.totalRubyTests + outOfClosure.totalRubyTests).toBe(20);
    expect(inClosure.totalMatched + outOfClosure.totalMatched).toBe(14);
    expect(inClosure.totalMatchedSkipped + outOfClosure.totalMatchedSkipped).toBe(1);
  });

  it("reports zero percent for an empty side rather than dividing by zero", () => {
    expect(arClosureResult([], closure).inClosure.percent).toBe(0);
  });
});

describe("misplacedLocation", () => {
  it("reports a shared name found elsewhere only by description as missing", () => {
    expect(misplacedLocation([], ["time-ext.test.ts"], false, true)).toBeUndefined();
  });

  it("reports a shared path found in another file as missing, never matched", () => {
    expect(misplacedLocation(["behaviors.test.ts"], [], true, true)).toBeUndefined();
  });

  it("scores an unambiguous path or description elsewhere as misplaced", () => {
    expect(misplacedLocation(["other.test.ts"], ["other.test.ts"], false, true)).toBe(
      "other.test.ts",
    );
    expect(misplacedLocation([], ["other.test.ts"], false, false)).toBe("other.test.ts");
  });

  it("reports a case found nowhere as missing", () => {
    expect(misplacedLocation([], [], false, false)).toBeUndefined();
  });
});

describe("sharingPackages", () => {
  it("counts actiondispatch's Rails names when actioncontroller reads its TS files", () => {
    const file = (f: string) => ({ file: f, testCases: [] });
    const dispatch = file("packages/actionpack/test/action-dispatch/uploaded-file.test.ts");
    const ts = {
      source: "typescript",
      generatedAt: "",
      packages: {
        actiondispatch: { files: [dispatch] },
        actioncontroller: {
          files: [file("packages/actionpack/test/action-controller/test-case.test.ts"), dispatch],
        },
        abstractcontroller: {
          files: [file("packages/actionpack/test/abstract-controller/callbacks.test.ts")],
        },
      },
    } as unknown as Parameters<typeof sharingPackages>[1];
    expect(sharingPackages("actioncontroller", ts)).toEqual(["actiondispatch"]);
    expect(sharingPackages("actiondispatch", ts)).toEqual(["actioncontroller"]);
    expect(sharingPackages("abstractcontroller", ts)).toEqual([]);
  });
});

describe("main cross-file credit", () => {
  it("reports a case absent from its convention file as missing despite a same-named test elsewhere", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "compare-"));
    const pkg = "activesupport";
    const src = PKG_SRC_DIRS[pkg];
    const tc = (ancestors: string[], description: string) => ({ ancestors, description });
    const ruby = {
      source: "ruby",
      generatedAt: "",
      packages: {
        [pkg]: {
          files: [
            {
              file: "core_ext/time_ext_test.rb",
              testCases: [tc(["TimeExtMarshalingTest"], "last quarter on 31st")],
            },
            {
              file: "core_ext/date_ext_test.rb",
              testCases: [tc(["DateExtCalculationsTest"], "last quarter on 31st")],
            },
          ],
        },
      },
    };
    const ts = {
      source: "typescript",
      generatedAt: "",
      packages: {
        [pkg]: {
          files: [
            {
              file: `${src}${rubyToConventionTs("core_ext/time_ext_test.rb", pkg)}`,
              testCases: [tc(["TimeExtMarshalingTest"], "marshaling preserves fractional seconds")],
            },
            {
              file: `${src}time-ext.test.ts`,
              testCases: [tc(["TimeExtCalculationsTest"], "last quarter on 31st")],
            },
          ],
        },
      },
    };
    await fs.writeFile(path.join(dir, "rails-tests.json"), JSON.stringify(ruby));
    await fs.writeFile(path.join(dir, "ts-tests.json"), JSON.stringify(ts));
    main(["--package", pkg, "--json"], dir, []);
    const { results } = JSON.parse(
      await fs.readFile(path.join(dir, "convention-comparison.json"), "utf-8"),
    ) as { results: { files: ConventionFileResult[] }[] };
    const timeExt = results[0].files.find((f) => f.rubyFile === "core_ext/time_ext_test.rb")!;
    expect([timeExt.matched, timeExt.misplaced, timeExt.missing]).toEqual([0, 0, 1]);
    await fs.rm(dir, { recursive: true });
  });
});

describe("main own behavior copy", () => {
  it.each([false, true])(
    "replaces a same-named shared behavior test and credits both files to one path (own first: %s)",
    async (ownFirst) => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "compare-"));
      const pkg = "solid-cache";
      const tc = (description: string, assertionCount: number) => ({
        ancestors: ["SolidCacheTest"],
        description,
        assertionCount,
      });
      const ruby = {
        source: "ruby",
        generatedAt: "",
        packages: {
          [pkg]: {
            files: [
              {
                file: "unit/behaviors_rails_8_0/local_cache_behavior.rb",
                testCases: [tc("local cache of fetch multi", 2), tc("local cache of read", 1)],
              },
            ],
          },
        },
      };
      const ts = {
        source: "typescript",
        generatedAt: "",
        packages: {
          [pkg]: {
            files: (ownFirst ? (f: unknown[]) => f.reverse() : (f: unknown[]) => f)([
              {
                file: `${SHARED_CACHE_BEHAVIORS_DIR}local-cache-behavior.ts`,
                testCases: [tc("local cache of fetch multi", 3), tc("local cache of read", 1)],
              },
              {
                file: `${PKG_SRC_DIRS[pkg]}behaviors/local-cache-behavior.ts`,
                testCases: [tc("local cache of fetch multi", 2)],
              },
            ]),
          },
        },
      };
      await fs.writeFile(path.join(dir, "rails-tests.json"), JSON.stringify(ruby));
      await fs.writeFile(path.join(dir, "ts-tests.json"), JSON.stringify(ts));
      main(["--package", pkg, "--json"], dir, []);
      const { results } = JSON.parse(
        await fs.readFile(path.join(dir, "convention-comparison.json"), "utf-8"),
      ) as { results: { files: ConventionFileResult[] }[] };
      const behavior = results[0].files.find((f) =>
        f.rubyFile.endsWith("local_cache_behavior.rb"),
      )!;
      expect([behavior.matched, behavior.missing, behavior.extra]).toEqual([2, 0, 0]);
      await fs.rm(dir, { recursive: true });
    },
  );
});

describe("main --extra", () => {
  const run = async (flags: string[]) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "compare-"));
    const pkg = "activesupport";
    const tc = (ancestors: string[], description: string) => ({ ancestors, description });
    const manifest = (source: string, toFile: (rb: string) => string, time: unknown[]) => ({
      source,
      generatedAt: "",
      packages: {
        [pkg]: {
          files: [
            { file: toFile("core_ext/time_ext_test.rb"), testCases: time },
            { file: toFile("core_ext/date_ext_test.rb"), testCases: [tc(["D"], "yesterday")] },
          ],
        },
      },
    });
    const ruby = manifest("ruby", (rb) => rb, [tc(["T"], "last quarter")]);
    const conv = (rb: string) => `${PKG_SRC_DIRS[pkg]}${rubyToConventionTs(rb, pkg)}`;
    const ts = manifest("typescript", conv, [tc(["T"], "last quarter"), tc(["T", "z"], "Offset")]);
    await fs.writeFile(path.join(dir, "rails-tests.json"), JSON.stringify(ruby));
    await fs.writeFile(path.join(dir, "ts-tests.json"), JSON.stringify(ts));
    const lines: string[] = [];
    const log = console.log;
    console.log = (...parts: unknown[]) => void lines.push(parts.join(" "));
    try {
      main(["--package", pkg, ...flags], dir, []);
    } finally {
      console.log = log;
    }
    const { results } = JSON.parse(
      await fs.readFile(path.join(dir, "convention-comparison.json"), "utf-8"),
    ) as { results: { files: ConventionFileResult[] }[] };
    await fs.rm(dir, { recursive: true });
    return {
      files: results[0].files,
      lines: lines.filter((l) => /^ {2}(core_ext| {4}\+)/.test(l)),
    };
  };

  it("lists each unconsumed TS test by describe path and name, composing with --sort-extra and --min-extra=N", async () => {
    const { files } = await run(["--extra", "--json"]);
    const extras = Object.fromEntries(files.map((f) => [f.rubyFile, f.extraTests]));
    expect(extras).toEqual({
      "core_ext/time_ext_test.rb": ["T > z > Offset"],
      "core_ext/date_ext_test.rb": [],
    });
    expect((await run(["--json"])).files.every((f) => f.extraTests === undefined)).toBe(true);
    const { lines } = await run(["--extra", "--sort-extra", "--min-extra=1"]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("core_ext/time_ext_test.rb");
    expect(lines[1]).toBe("      + T > z > Offset");
    expect((await run([])).lines).toHaveLength(2);
  });
});

describe("main erb description credit", () => {
  it("credits a tse-spelled description against its erb-spelled Rails original", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "compare-"));
    const pkg = "actionview";
    const src = PKG_SRC_DIRS[pkg];
    const tc = (ancestors: string[], description: string) => ({ ancestors, description });
    const rubyFile = "template/dependency_tracker_test.rb";
    const ruby = {
      source: "ruby",
      generatedAt: "",
      packages: {
        [pkg]: {
          files: [
            {
              file: rubyFile,
              testCases: [
                tc(
                  ["RubyTemplateDependencyTrackerTest"],
                  "dependency of erb template with number in filename",
                ),
              ],
            },
          ],
        },
      },
    };
    const ts = {
      source: "typescript",
      generatedAt: "",
      packages: {
        [pkg]: {
          files: [
            {
              file: `${src}${rubyToConventionTs(rubyFile, pkg)}`,
              testCases: [
                tc(["DependencyTrackerTest"], "dependency of tse template with number in filename"),
              ],
            },
          ],
        },
      },
    };
    await fs.writeFile(path.join(dir, "rails-tests.json"), JSON.stringify(ruby));
    await fs.writeFile(path.join(dir, "ts-tests.json"), JSON.stringify(ts));
    main(["--package", pkg, "--json"], dir, []);
    const { results } = JSON.parse(
      await fs.readFile(path.join(dir, "convention-comparison.json"), "utf-8"),
    ) as { results: { files: ConventionFileResult[] }[] };
    const tracker = results[0].files.find((f) => f.rubyFile === rubyFile)!;
    expect([tracker.matched, tracker.missing, tracker.extra]).toEqual([1, 0, 0]);
    await fs.rm(dir, { recursive: true });
  });
});

describe("main cross-package and parked-stub credit", () => {
  const tc = (ancestors: string[], description: string, pending = false) => ({
    ancestors,
    description,
    pending,
  });
  async function compare(
    rubyFile: string,
    tsPackages: Record<string, unknown>,
    rubyCases: object,
    pkg = "activemodel",
  ) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "compare-"));
    const ruby = {
      packages: { [pkg]: { files: [{ file: rubyFile, testCases: rubyCases }] } },
    };
    await fs.writeFile(path.join(dir, "rails-tests.json"), JSON.stringify(ruby));
    await fs.writeFile(path.join(dir, "ts-tests.json"), JSON.stringify({ packages: tsPackages }));
    main(["--package", pkg, "--json"], dir, []);
    const { results } = JSON.parse(
      await fs.readFile(path.join(dir, "convention-comparison.json"), "utf-8"),
    ) as { results: { files: ConventionFileResult[] }[] };
    await fs.rm(dir, { recursive: true });
    return results[0].files[0];
  }

  it("credits a railtie test against the trailties file CROSS_PACKAGE_TEST_FILES names", async () => {
    const name = "i18n customize full message defaults to false";
    const hosted = CROSS_PACKAGE_TEST_FILES["activemodel:railtie_test.rb"];
    const result = await compare(
      "railtie_test.rb",
      {
        activemodel: { files: [] },
        [hosted.package]: {
          files: [
            {
              file: `${PKG_SRC_DIRS[hosted.package]}${hosted.tsFile}`,
              testCases: [tc(["RailtieTest"], name), tc(["RailtieTest"], "a trails-only case")],
            },
          ],
        },
      },
      [tc(["RailtieTest"], name)],
    );
    expect(result.conventionTsPackage).toBe("trailties");
    expect([result.tsFileExists, result.matched, result.missing, result.extra]).toEqual([
      true,
      1,
      0,
      1,
    ]);
  });

  it("does not count a pending stub for an unported case as extra", async () => {
    const name = "only existing connections are restored";
    const stubs = [
      tc(["MultipleFixtureConnectionsTest"], name, true),
      tc(["OtherTest"], name, true),
    ];
    const result = await compare(
      "fixtures_test.rb",
      {
        activerecord: {
          files: [{ file: `${PKG_SRC_DIRS.activerecord}fixtures.test.ts`, testCases: stubs }],
        },
      },
      [tc(["MultipleFixtureConnectionsTest"], name)],
      "activerecord",
    );
    expect([result.rubyTestCount, result.matched, result.extra]).toEqual([0, 0, 1]);
  });

  it("consumes a pending stub for an unported case Rails defines in a module", async () => {
    const name = "rollback when thread killed";
    const result = await compare(
      "transactions_test.rb",
      {
        activerecord: {
          files: [
            {
              file: `${PKG_SRC_DIRS.activerecord}transactions.test.ts`,
              testCases: [tc(["TransactionTest"], name, true)],
            },
          ],
        },
      },
      [tc([], name)],
      "activerecord",
    );
    expect([result.rubyTestCount, result.matched, result.extra]).toEqual([0, 0, 0]);
  });
});

describe("matchesInterpolatedPath", () => {
  const pattern = ["#write_float32", "with <expr>", "encodes <expr> as float32"];

  it("matches a statically expanded describe and it under an extra outer describe", () => {
    expect(
      matchesInterpolatedPath(
        pattern,
        "messagepack::packer > #write_float32 > with small floats > encodes 3.14 as float32",
      ),
    ).toBe(true);
  });

  it("matches a dynamic TS title compared with its interpolation dropped", () => {
    expect(
      matchesInterpolatedPath(pattern, "#write_float32 > with big floats > encodes as float32"),
    ).toBe(true);
  });

  it("refuses a sibling context, a shorter path and a different description", () => {
    expect(
      matchesInterpolatedPath(pattern, "#write_float32 > with non numeric > raises argument error"),
    ).toBe(false);
    expect(matchesInterpolatedPath(pattern, "with small floats > encodes 3.14 as float32")).toBe(
      false,
    );
    expect(
      matchesInterpolatedPath(
        pattern,
        "#write_float64 > with small floats > encodes 3.14 as float32",
      ),
    ).toBe(false);
  });

  it("matches nothing through a segment that is only an interpolation", () => {
    expect(matchesInterpolatedPath(["FooTest", "<expr>"], "footest > anything")).toBe(false);
  });

  it("reads regex metacharacters in a name literally", () => {
    expect(matchesInterpolatedPath(["a.b (<expr>)"], "a.b (1)")).toBe(true);
    expect(matchesInterpolatedPath(["a.b (<expr>)"], "axb (1)")).toBe(false);
  });
});

describe("tsTestPath", () => {
  it("drops a suite titled by an expression alone", () => {
    expect(tsTestPath(["Listen::Thread", ".new", "<expr>"], "does not rescue")).toBe(
      "listen::thread > .new > does not rescue",
    );
  });

  it("keeps a suite with literal text around an expression", () => {
    expect(tsTestPath(["T", "with <expr>"], "works")).toBe("t > with <expr> > works");
  });
});

describe("patternMatchOrder", () => {
  it("visits a longer pattern before one that is its prefix", () => {
    const testCases = [
      { pattern: ["T", "eager loads everything <expr>"] },
      {},
      { pattern: ["T", "eager loads everything (multiple root directories) <expr>"] },
    ];
    expect(patternMatchOrder(testCases)).toEqual([2, 0, 1]);
  });
});

describe("erubi wiring", () => {
  it("reads erubi's TS tests from tse-compiler", async () => {
    const { getPackageTestFiles } = await import("../../lib/test-compare/extract-ts-tests.js");
    const files = getPackageTestFiles()["erubi"];
    expect(files.length).toBeGreaterThan(0);
    expect(files.every((f) => f.startsWith(PKG_SRC_DIRS.erubi))).toBe(true);
  });
});

describe("PKG_SRC_DIRS", () => {
  it("roots activerecord where its Rails test paths resolve to committed files", async () => {
    const rubyFile = "associations/has_many_associations_test.rb";
    const tsFile = `${PKG_SRC_DIRS.activerecord}${rubyToConventionTs(rubyFile, "activerecord")}`;
    await expect(
      fs.access(path.join(import.meta.dirname, "../../../..", tsFile)),
    ).resolves.toBeUndefined();
  });
});

describe("main with a bump-ledgered test", () => {
  it("holds a ledgered test's mismatch, counts its neighbour, and reds a stale row", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "compare-"));
    const pkg = "activesupport";
    const rb = "core_ext/time_ext_test.rb";
    const rubyTc = (description: string, assertionCount: number) => ({
      ancestors: ["T"],
      description,
      path: `T > ${description}`,
      assertionCount,
    });
    const tsTc = (description: string, assertionCount: number) => ({
      ancestors: ["T"],
      description,
      assertionCount,
    });
    const manifest = (source: string, file: string, testCases: unknown[]) => ({
      source,
      generatedAt: "",
      packages: { [pkg]: { files: [{ file, testCases }] } },
    });
    const ruby = manifest("ruby", rb, [rubyTc("held", 2), rubyTc("counted", 2), rubyTc("ok", 1)]);
    const ts = manifest("typescript", `${PKG_SRC_DIRS[pkg]}${rubyToConventionTs(rb, pkg)}`, [
      tsTc("held", 1),
      tsTc("counted", 1),
      tsTc("ok", 1),
    ]);
    await fs.writeFile(path.join(dir, "rails-tests.json"), JSON.stringify(ruby));
    await fs.writeFile(path.join(dir, "ts-tests.json"), JSON.stringify(ts));
    const row = (p: string) => ({
      package: pkg,
      rubyFile: rb,
      path: p,
      kind: "changed" as const,
      from: "v8.0.2",
      to: "v8.0.5.2",
    });
    const errors: string[] = [];
    const [log, error, code] = [console.log, console.error, process.exitCode];
    console.log = () => {};
    console.error = (...parts: unknown[]) => void errors.push(parts.join(" "));
    try {
      main(["--package", pkg, "--json"], dir, [row("T > held"), row("T > ok")]);
    } finally {
      [console.log, console.error] = [log, error];
    }
    const exitCode = process.exitCode;
    process.exitCode = code;
    const { results } = JSON.parse(
      await fs.readFile(path.join(dir, "convention-comparison.json"), "utf-8"),
    ) as { results: { totalAssertionMismatch: number }[] };
    await fs.rm(dir, { recursive: true });
    expect(results[0].totalAssertionMismatch).toBe(1);
    expect(errors.filter((e) => e.includes("bump-ledger"))).toEqual([
      expect.stringContaining(`STALE bump-ledger test row: ${pkg} ${rb} T > ok`),
    ]);
    expect(exitCode).toBe(1);
  });
});

describe("main shared example credit", () => {
  it("credits each it_behaves_like copy against the one shared TS case", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "compare-"));
    const pkg = "useragent";
    const src = PKG_SRC_DIRS[pkg];
    const rubyFile = "browsers/libavformat_user_agent_spec.rb";
    const rubyCase = (describe: string) => ({
      ancestors: [describe],
      description: "should return '' as its version",
      shared: true,
    });
    const ruby = {
      source: "ruby",
      generatedAt: "",
      packages: {
        [pkg]: { files: [{ file: rubyFile, testCases: [rubyCase("A"), rubyCase("B")] }] },
      },
    };
    const ts = {
      source: "typescript",
      generatedAt: "",
      packages: {
        [pkg]: {
          files: [
            {
              file: `${src}${rubyToConventionTs(rubyFile, pkg)}`,
              testCases: [
                {
                  ancestors: [],
                  description: "should return '<expr>' as its version",
                  dynamic: true,
                  shared: true,
                },
              ],
            },
          ],
        },
      },
    };
    await fs.writeFile(path.join(dir, "rails-tests.json"), JSON.stringify(ruby));
    await fs.writeFile(path.join(dir, "ts-tests.json"), JSON.stringify(ts));
    main(["--package", pkg, "--json"], dir, []);
    const { results } = JSON.parse(
      await fs.readFile(path.join(dir, "convention-comparison.json"), "utf-8"),
    ) as { results: { files: ConventionFileResult[] }[] };
    const f = results[0].files.find((r) => r.rubyFile === rubyFile)!;
    expect([f.matched, f.wrongDescribe, f.missing, f.extra]).toEqual([2, 0, 0, 0]);
    await fs.rm(dir, { recursive: true });
  });

  async function compareOne(
    pkg: string,
    rubyFile: string,
    rubyCases: unknown[],
    tsCases: unknown[],
  ) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "compare-"));
    const manifest = (source: string, file: string, testCases: unknown[]) => ({
      source,
      generatedAt: "",
      packages: { [pkg]: { files: [{ file, testCases }] } },
    });
    await fs.writeFile(
      path.join(dir, "rails-tests.json"),
      JSON.stringify(manifest("ruby", rubyFile, rubyCases)),
    );
    await fs.writeFile(
      path.join(dir, "ts-tests.json"),
      JSON.stringify(
        manifest("typescript", `${PKG_SRC_DIRS[pkg]}${rubyToConventionTs(rubyFile, pkg)}`, tsCases),
      ),
    );
    main(["--package", pkg, "--json"], dir, []);
    const { results } = JSON.parse(
      await fs.readFile(path.join(dir, "convention-comparison.json"), "utf-8"),
    ) as { results: { files: ConventionFileResult[] }[] };
    await fs.rm(dir, { recursive: true });
    return results[0].files.find((r) => r.rubyFile === rubyFile)!;
  }

  it("credits a same-named copy against the shared replay whose values agree", async () => {
    const description = "should be the desktop version";
    const rubyCase = (describe: string, value: string) => ({
      ancestors: [describe],
      description,
      shared: true,
      assertionKinds: ["assert_equal"],
      assertionValues: [value],
    });
    const tsCase = (value: string) => ({
      ancestors: [],
      description,
      shared: true,
      assertionKinds: ["toEqual"],
      assertionValues: [value],
    });
    const f = await compareOne(
      "useragent",
      "browsers/windows_media_player_user_agent_spec.rb",
      [rubyCase("Desktop", "b:false"), rubyCase("Mobile", "b:true")],
      [tsCase("b:false"), tsCase("b:true")],
    );
    expect([f.matched, f.missing, f.extra]).toEqual([2, 0, 0]);
    expect(f.valueMismatches ?? []).toEqual([]);
  });

  it("credits each copy of a nested shared example by the path its body gives it", async () => {
    const rubyCase = (describe: string, context: string) => ({
      ancestors: [describe, context],
      description: "loads all files",
      shared: true,
    });
    const f = await compareOne(
      "dotenv",
      "dotenv_spec.rb",
      [
        rubyCase("load", "with multiple files"),
        rubyCase("overwrite", "with multiple files"),
        rubyCase("overwrite", "with one file"),
      ],
      [{ ancestors: ["with multiple files"], description: "loads all files", shared: true }],
    );
    expect([f.matched, f.wrongDescribe, f.missing, f.extra]).toEqual([2, 0, 1, 0]);
  });

  it("credits a spec's own example ahead of a shared copy of its path", async () => {
    const description = "detects that 1 in category 'one'";
    const own = { ancestors: ["Serbian"], description };
    const f = await compareOne(
      "trails-i18n",
      "unit/pluralization_spec.rb",
      [{ ...own, shared: true }, own],
      [own, { ancestors: [], description, shared: true }],
    );
    expect([f.matched, f.wrongDescribe, f.missing, f.extra]).toEqual([2, 0, 0, 0]);
  });

  it("matches a describe whose name holds erb inside a word", async () => {
    const testCase = { ancestors: ["Serbian"], description: "renders" };
    const f = await compareOne("trails-i18n", "unit/pluralization_spec.rb", [testCase], [testCase]);
    expect([f.matched, f.wrongDescribe]).toEqual([1, 0]);
  });

  it("credits each shared copy of an interpolated name against one loop expansion", async () => {
    const pattern = ["Packer", "defaults to <expr> packer if no extension is present"];
    const rubyCase = () => ({
      ancestors: ["Packer"],
      description: "defaults to #{klass.name} packer if no extension is present",
      shared: true,
      pattern,
    });
    const tsCase = (klass: string) => ({
      ancestors: ["Packer"],
      description: `defaults to ${klass} packer if no extension is present`,
    });
    const f = await compareOne(
      "msgpack",
      "packer_spec.rb",
      [rubyCase(), rubyCase(), rubyCase()],
      ["Hash", "Array", "String"].map(tsCase),
    );
    expect([f.matched, f.missing, f.extra]).toEqual([3, 0, 0]);
  });

  it("splits a looped context's expansions among its iterations' same-named cases", async () => {
    const names = ["should generate a valid token", "should decode a valid token"];
    const rubyCases = ["HS", "RS", "ES", "PS"].flatMap(() =>
      names.map((description) => ({
        ancestors: ["alg: "],
        description,
        pattern: ["alg: <expr>", description],
      })),
    );
    const tsCases = ["HS", "RS", "ES", "PS"].flatMap((_, loop) =>
      names.map((description, i) => ({
        ancestors: ["JWT", "alg: <expr>"],
        description,
        dynamic: true,
        line: 10 * loop + i,
      })),
    );
    const f = await compareOne("jwt", "jwt_spec.rb", rubyCases, tsCases);
    expect([f.matched, f.missing, f.extra]).toEqual([8, 0, 0]);
  });

  it("credits only the iteration whose looped context is ported", async () => {
    const description = "should generate a valid token";
    const rubyCases = ["HS", "RS", "ES", "PS"].map(() => ({
      ancestors: ["alg: "],
      description,
      pattern: ["alg: <expr>", description],
    }));
    const tsCases = ["HS256", "HS384", "HS512"].map((alg) => ({
      ancestors: ["JWT", `alg: ${alg}`],
      description,
      line: 7,
    }));
    const f = await compareOne("jwt", "jwt_spec.rb", rubyCases, tsCases);
    expect([f.matched, f.missing, f.extra]).toEqual([1, 3, 0]);
  });
});

describe("main interpolation-only describe", () => {
  it("pairs a suite titled by an interpolation alone with its dynamic TS suite", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "compare-"));
    const pkg = "devise-i18n";
    const rubyFile = "views_spec.rb";
    const conventionTsFile = rubyToConventionTs(rubyFile, pkg);
    expect(conventionTsFile).toBe("views.test.ts");
    const manifest = (source: string, file: string, ancestor: string) => ({
      source,
      generatedAt: "",
      packages: {
        [pkg]: {
          files: [{ file, testCases: [{ ancestors: [ancestor], description: "renders" }] }],
        },
      },
    });
    await fs.writeFile(
      path.join(dir, "rails-tests.json"),
      JSON.stringify(manifest("ruby", rubyFile, "")),
    );
    await fs.writeFile(
      path.join(dir, "ts-tests.json"),
      JSON.stringify(manifest("typescript", `${PKG_SRC_DIRS[pkg]}${conventionTsFile}`, "<expr>")),
    );
    const log = console.log;
    console.log = () => {};
    try {
      main(["--package", pkg, "--json"], dir, []);
    } finally {
      console.log = log;
    }
    const { results } = JSON.parse(
      await fs.readFile(path.join(dir, "convention-comparison.json"), "utf-8"),
    ) as { results: { totalMatched: number; totalWrongDescribe: number }[] };
    await fs.rm(dir, { recursive: true });
    expect(results[0]).toMatchObject({ totalMatched: 1, totalWrongDescribe: 0 });
  });
});
