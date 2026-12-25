import { describe, expect, it } from "vitest";
import { extractTestsFromSource } from "@blazetrails/app-parity/test-compare/extract-ts-core";
import {
  gateFromGuardExpr,
  gateFromWrapper,
  mergeGate,
} from "@blazetrails/app-parity/test-compare/gates";
import type { TestGate } from "@blazetrails/app-parity/test-compare/types";

/** Index a file's extracted tests by description → gate (or undefined). */
function tsGates(source: string, relPath = "packages/activerecord/test/cases/x.test.ts") {
  const info = extractTestsFromSource(source, relPath);
  const out: Record<string, TestGate | undefined> = {};
  for (const tc of info.testCases) out[tc.description] = tc.gate;
  return out;
}

describe("gates.ts pure helpers", () => {
  it("maps adapter wrappers to a positive adapter set", () => {
    expect(gateFromWrapper("describeIfPg")).toEqual({
      adapters: ["postgresql"],
      source: ["wrapper"],
    });
    expect(() => gateFromWrapper("describeIfMysqlAdapter")).toThrow(/unregistered gate wrapper/);
    expect(() => gateFromWrapper("describeIfSqlite")).toThrow(/unregistered gate wrapper/);
    expect(gateFromWrapper("describe")).toBeNull();
  });

  it("throws on an unregistered describeIf*/itIf* wrapper instead of silently ungating", () => {
    expect(() => gateFromWrapper("describeIfOracle")).toThrow(
      /unregistered gate wrapper `describeIfOracle`/,
    );
    expect(() => gateFromWrapper("itIfOracle")).toThrow(/gateFromWrapper/);
    expect(gateFromWrapper("it")).toBeNull();
    expect(gateFromWrapper("itemHelper")).toBeNull();
    expect(gateFromWrapper("describeIfying")).toBeNull();
  });

  it("names the offending file when an unregistered wrapper appears in a test file", () => {
    const source = `
      describeIfOracle("suite", () => {
        it("runs", () => {});
      });
    `;
    expect(() => tsGates(source, "packages/activerecord/test/cases/oracle.test.ts")).toThrow(
      /`describeIfOracle` \(used in packages\/activerecord\/test\/cases\/oracle\.test\.ts\)/,
    );
  });

  it("throws for an unregistered wrapper used in its .skipIf form", () => {
    const source = `
      describeIfOracle.skipIf(adapterType === "mysql")("suite", () => {
        it("runs", () => {});
      });
    `;
    expect(() => tsGates(source)).toThrow(/unregistered gate wrapper `describeIfOracle`/);
  });

  it("throws for an unregistered wrapper used in its .skip form", () => {
    const source = `
      describeIfOracle.skip("suite", () => {
        it("runs", () => {});
      });
    `;
    expect(() => tsGates(source)).toThrow(/unregistered gate wrapper `describeIfOracle`/);
  });

  it("leaves registered wrappers and their modifier forms extracting normally", () => {
    const source = `
      describeIfPg("suite", () => {
        it("runs on pg", () => {});
      });
      describeIfSupports.skipIf(adapterType === "mysql")("json", "supported", () => {
        it("runs where json works", () => {});
      });
    `;
    expect(tsGates(source)).toEqual({
      "runs on pg": { adapters: ["postgresql"], source: ["wrapper"] },
      "runs where json works": {
        adapters: ["postgresql", "sqlite"],
        features: ["json"],
        source: ["test", "wrapper"],
      },
    });
  });

  it("maps support wrappers to a feature key", () => {
    expect(gateFromWrapper("describeIfSupports", "json")).toEqual({
      features: ["json"],
      source: ["wrapper"],
    });
    expect(gateFromWrapper("itIfSupports", "savepoints")).toEqual({
      features: ["savepoints"],
      source: ["wrapper"],
    });
  });

  it("resolves skipIf / runIf adapter expressions to a run-on set (source: test)", () => {
    // skipIf(true-when-mysql) → runs everywhere except mysql. Inline guards are
    // `source: ["test"]` (the TS analog of Ruby's body-skip), not "wrapper".
    expect(gateFromGuardExpr('adapterType === "mysql"', false)).toEqual({
      adapters: ["postgresql", "sqlite"],
      source: ["test"],
    });
    // skipIf(adapterType !== "sqlite") → runs only on sqlite
    expect(gateFromGuardExpr('adapterType !== "sqlite"', false)).toEqual({
      adapters: ["sqlite"],
      source: ["test"],
    });
    // runIf(adapterType === "postgres") → runs only on postgresql
    expect(gateFromGuardExpr('adapterType === "postgres"', true)).toEqual({
      adapters: ["postgresql"],
      source: ["test"],
    });
  });

  it("resolves currentAdapter() the same way it resolves adapterType", () => {
    // The Rails-named predicate (support/adapter-helper.ts, porting
    // `current_adapter?`). skipIf(currentAdapter("SQLite3Adapter")) → runs
    // everywhere except sqlite.
    expect(gateFromGuardExpr('currentAdapter("SQLite3Adapter")', false)).toEqual({
      adapters: ["mysql", "postgresql"],
      source: ["test"],
    });
    // skipIf(!currentAdapter("PostgreSQLAdapter")) → runs only on postgresql
    expect(gateFromGuardExpr('!currentAdapter("PostgreSQLAdapter")', false)).toEqual({
      adapters: ["postgresql"],
      source: ["test"],
    });
    // runIf(currentAdapter("PostgreSQLAdapter")) → runs only on postgresql
    expect(gateFromGuardExpr('currentAdapter("PostgreSQLAdapter")', true)).toEqual({
      adapters: ["postgresql"],
      source: ["test"],
    });
    // Variadic: the literals union, and both mysql drivers are the one lane.
    expect(gateFromGuardExpr('currentAdapter("Mysql2Adapter", "TrilogyAdapter")', true)).toEqual({
      adapters: ["mysql"],
      source: ["test"],
    });
    expect(gateFromGuardExpr('currentAdapter("Mysql2Adapter", "TrilogyAdapter")', false)).toEqual({
      adapters: ["postgresql", "sqlite"],
      source: ["test"],
    });
  });

  it("extracts adapterSupports() feature predicates at run-condition polarity", () => {
    // skipIf(!adapterSupports("insert_returning")) → runs where the feature IS
    // supported → feature gate.
    expect(gateFromGuardExpr('!adapterSupports("insert_returning")', false)).toEqual({
      features: ["insert_returning"],
      source: ["test"],
    });
    // Positive form, no `!` (skipIf(adapterSupports("x")) — runs where the
    // feature is ABSENT). The run condition is `!adapterSupports("x")`, so this
    // is a `no_` guard, exactly what Ruby's `skip if supports_x?` emits. (It used
    // to collect `features: [x]`, inverting the claim against the Rails side.)
    expect(gateFromGuardExpr('adapterSupports("insert_conflict_target")', false)).toEqual({
      guards: ["no_insert_conflict_target"],
      source: ["test"],
    });
    // Both terms run-positive (mirrors Ruby `skip unless a? && !b?` — under
    // `skipIf` the `||` De-Morgans into a conjunction, so each `!` cancels):
    // multiple calls in one compound expression union into the feature set.
    expect(
      gateFromGuardExpr(
        '!adapterSupports("insert_conflict_target") || !adapterSupports("partial_index")',
        false,
      ),
    ).toEqual({
      features: ["insert_conflict_target", "partial_index"],
      source: ["test"],
    });
  });

  it("spells a skip-if inverted feature exactly as the Ruby extractor does", () => {
    expect(gateFromGuardExpr('adapterSupports("rename_index")', false)).toEqual({
      guards: ["no_rename_index"],
      source: ["test"],
    });
    expect(gateFromGuardExpr('!adapterSupports("rename_index")', true)).toEqual({
      guards: ["no_rename_index"],
      source: ["test"],
    });
  });

  it("inverts a negated feature predicate in a pure run-when-true conjunction", () => {
    // `runIf(adapterType === "postgresql" && !adapterSupports("insert_returning"))`
    // is the TS twin of Rails' `if current_adapter?(:PostgreSQLAdapter) &&
    // !supports_insert_returning?`. The adapter set survives (the conjunction is
    // pure), so lumping the feature in polarity-blind would emit "runs on
    // postgresql WHERE insert_returning is supported" — the exact opposite claim.
    // It becomes a `no_` guard instead, matching the Ruby extractor.
    expect(
      gateFromGuardExpr(
        'adapterType === "postgresql" && !adapterSupports("insert_returning")',
        true,
      ),
    ).toEqual({
      adapters: ["postgresql"],
      guards: ["no_insert_returning"],
      source: ["test"],
    });
    // A POSITIVE feature in the same shape is unchanged — the intersection
    // `postgresql ∩ insert_returning?` is exactly what the two dimensions state.
    expect(
      gateFromGuardExpr(
        'adapterType === "postgresql" && adapterSupports("insert_returning")',
        true,
      ),
    ).toEqual({
      adapters: ["postgresql"],
      features: ["insert_returning"],
      source: ["test"],
    });
    // Disjunctive run condition → polarity-blind lumping stays (the run-on set is
    // a union no adapter/feature pair captures; the adapter set is dropped).
    expect(
      gateFromGuardExpr(
        'adapterType === "postgresql" || !adapterSupports("insert_returning")',
        true,
      ),
    ).toEqual({
      features: ["insert_returning"],
      source: ["test"],
    });
  });

  it("separates the polarities of two conjoined feature predicates", () => {
    // The TS twin of insert_all_test.rb:282 (`skip unless
    // supports_insert_on_duplicate_skip? && !supports_insert_conflict_target?`),
    // as insert-all.test.ts writes it: an `itIfSupports` wrapper carrying the
    // positive feature plus a `.skipIf` carrying the negated one. Under `skipIf`
    // the run condition is the negation, so the conflict target is run-NEGATED.
    expect(
      mergeGate(gateFromWrapper("itIfSupports", "insert_on_duplicate_skip") ?? undefined, {
        ...gateFromGuardExpr('adapterSupports("insert_conflict_target")', false),
      }),
    ).toEqual({
      features: ["insert_on_duplicate_skip"],
      guards: ["no_insert_conflict_target"],
      source: ["test", "wrapper"],
    });
  });

  it("combines an adapterType term and feature predicates in one compound guard", () => {
    // De-Morgan'd skip form of Rails `if supports_insert_returning? &&
    // !current_adapter?(:SQLite3Adapter)` → adapters [mysql,postgresql] + feature.
    expect(
      gateFromGuardExpr('adapterType === "sqlite" || !adapterSupports("insert_returning")', false),
    ).toEqual({
      adapters: ["mysql", "postgresql"],
      features: ["insert_returning"],
      source: ["test"],
    });
    // POSITIVE adapter + feature: `adapterType !== "mysql"` runs when true (a
    // positive mysql set). In the standard skip idiom the run condition is the
    // pure conjunction `mysql && expression_index?`, so the intersection is
    // exactly what runs — both dimensions survive, mirroring the Ruby
    // extractor's `mixed` rule for `current_adapter?(…) && supports_X?`.
    expect(
      gateFromGuardExpr('adapterType !== "mysql" || !adapterSupports("expression_index")', false),
    ).toEqual({
      adapters: ["mysql"],
      features: ["expression_index"],
      source: ["test"],
    });
  });

  it("resolves a skipIf adapter/feature disjunction in the same RUN space as the Ruby extractor", () => {
    // The twin of the Ruby extractor's `resolves a skip-if adapter/feature
    // disjunction in the same RUN space as the TS extractor`: both sides read
    // the positive-adapter drop rule against the RUN condition, so the two keys
    // are identical for this shape.
    expect(
      gateFromGuardExpr(
        '!currentAdapter("Mysql2Adapter") || !adapterSupports("expression_index")',
        false,
      ),
    ).toEqual({
      adapters: ["mysql"],
      features: ["expression_index"],
      source: ["test"],
    });
    expect(
      gateFromGuardExpr(
        'currentAdapter("Mysql2Adapter") || adapterSupports("expression_index")',
        false,
      ),
    ).toEqual({
      adapters: ["postgresql", "sqlite"],
      guards: ["no_expression_index"],
      source: ["test"],
    });
  });

  it("drops the adapter set, positive or exclusion, when the RUN condition is a disjunction", () => {
    // `runIf(A || B)` runs on `mysql ∪ default_expression?` and the De Morgan
    // twin `skipIf(A && B)` runs on the same union — neither is one adapter set,
    // so the adapter half goes, mirroring the Ruby extractor's `has_or` rule.
    expect(
      gateFromGuardExpr('adapterType === "mysql" || adapterSupports("default_expression")', true),
    ).toEqual({
      features: ["default_expression"],
      source: ["test"],
    });
    expect(
      gateFromGuardExpr('adapterType !== "mysql" && !adapterSupports("default_expression")', false),
    ).toEqual({
      guards: ["no_default_expression"],
      source: ["test"],
    });
    // An adapter EXCLUSION goes the same way: `skipIf(sqlite && !insert_returning?)`
    // runs when `!sqlite || insert_returning?`, so the test DOES run on SQLite
    // wherever the feature holds and the `[mysql,postgresql]` exclusion is unsound.
    expect(
      gateFromGuardExpr('adapterType === "sqlite" && !adapterSupports("insert_returning")', false),
    ).toEqual({
      guards: ["no_insert_returning"],
      source: ["test"],
    });
    // foreign-key.test.ts:1130 — `skipIf(adapterType === "mysql" && !supportsRenameIndex)`
    // runs when `!mysql || supportsRenameIndex`. Nothing but the adapter term is
    // recognized, so dropping the exclusion leaves the `unknown` fallback —
    // matching the Ruby side, which drops the same set once
    // `send(:supports_rename_index?)` is seen.
    expect(gateFromGuardExpr('adapterType === "mysql" && !supportsRenameIndex', false)).toEqual({
      guards: ["unknown"],
      source: ["test"],
    });
    // `runIf` mirrors it: the run condition is the expression itself, so `||` is
    // what makes the exclusion unsound there.
    expect(gateFromGuardExpr('adapterType !== "mysql" || supportsRenameIndex', true)).toEqual({
      guards: ["unknown"],
      source: ["test"],
    });
    // The conjunctive forms of the same two guards keep both dimensions.
    expect(
      gateFromGuardExpr('adapterType === "mysql" && adapterSupports("default_expression")', true),
    ).toEqual({
      adapters: ["mysql"],
      features: ["default_expression"],
      source: ["test"],
    });
    expect(
      gateFromGuardExpr('adapterType !== "mysql" || !adapterSupports("default_expression")', false),
    ).toEqual({
      adapters: ["mysql"],
      features: ["default_expression"],
      source: ["test"],
    });
  });

  it("records a mariadb guard for isMariaDb terms, dropping nothing else", () => {
    // Guard-only: `it.skipIf(isMariaDb)` (mysql2-adapter.test.ts idiom).
    expect(gateFromGuardExpr("isMariaDb", false)).toEqual({
      guards: ["mariadb"],
      source: ["test"],
    });
    // A POSITIVE adapterType term mixed with the guard: the adapter set is
    // unsound (`&&` vs `||` changes the run-on set) and is dropped, keeping
    // only the guard — mirroring the Ruby extractor's `mixed` rule for
    // `current_adapter?(…) && !mariadb?` compounds (defaults_test.rb).
    expect(gateFromGuardExpr('adapterType !== "mysql" || isMariaDb', false)).toEqual({
      guards: ["mariadb"],
      source: ["test"],
    });
    // An adapter EXCLUSION in the standard skip idiom is a pure conjunction on
    // the run side (`!sqlite && !mariadb`) — sound, so it composes with the
    // guard, exactly as Ruby keeps `!current_adapter?(:X) && mariadb?`.
    expect(gateFromGuardExpr('adapterType === "sqlite" || isMariaDb', false)).toEqual({
      adapters: ["mysql", "postgresql"],
      guards: ["mariadb"],
      source: ["test"],
    });
  });

  it("falls back to an unknown guard for unrecognized expressions", () => {
    expect(gateFromGuardExpr("!supportsConflictTarget", false)).toEqual({
      guards: ["unknown"],
      source: ["test"],
    });
  });

  it("intersects adapter sets and unions features when merging", () => {
    const merged = mergeGate(
      { adapters: ["postgresql", "mysql"], source: ["dir"] },
      { adapters: ["postgresql"], features: ["json"], source: ["body-skip"] },
    );
    expect(merged.adapters).toEqual(["postgresql"]);
    expect(merged.features).toEqual(["json"]);
    expect(merged.source).toEqual(["body-skip", "dir"]);
  });
});

describe("TS extractor gate detection", () => {
  it("threads describeIfPg/Mysql/Sqlite onto contained tests", () => {
    const g = tsGates(`
      describeIfPg("PgSuite", () => { it("a", () => {}); });
      describe.runIf(currentAdapter("Mysql2Adapter"))("MysqlSuite", () => { it("b", () => {}); });
      describe("Plain", () => { it("c", () => {}); });
    `);
    expect(g["a"]).toEqual({ adapters: ["postgresql"], source: ["wrapper"] });
    expect(g["b"]).toEqual({ adapters: ["mysql"], source: ["test"] });
    expect(g["c"]).toBeUndefined();
  });

  it("recognizes describeIfSupports + itIfSupports feature gates", () => {
    const g = tsGates(`
      describeIfSupports("json", "JsonSuite", () => { it("d", () => {}); });
      itIfSupports("savepoints", "e", () => {});
    `);
    expect(g["d"]).toEqual({ features: ["json"], source: ["wrapper"] });
    expect(g["e"]).toEqual({ features: ["savepoints"], source: ["wrapper"] });
  });

  it("resolves inline it.skipIf / runIf adapter guards", () => {
    const g = tsGates(`
      it.skipIf(adapterType === "mysql")("f", () => {});
      it.runIf(adapterType === "postgres")("g", () => {});
    `);
    expect(g["f"]).toEqual({ adapters: ["postgresql", "sqlite"], source: ["test"] });
    expect(g["g"]).toEqual({ adapters: ["postgresql"], source: ["test"] });
  });

  it("composes an adapter wrapper's .skipIf form with the inline guard", () => {
    // describeIfPg restricts to postgresql; skipIf(mysql) → runs on !mysql;
    // intersection = postgresql.
    const g = tsGates(`
      describeIfPg.skipIf(adapterType === "mysql")("S", () => { it("j", () => {}); });
    `);
    // wrapper gate (postgresql) ∩ inline guard → source unions both origins.
    expect(g["j"]).toEqual({ adapters: ["postgresql"], source: ["test", "wrapper"] });
  });

  it("preserves an empty adapter set for contradictory nested wrappers", () => {
    const g = tsGates(`
      describeIfPg("outer", () => {
        describe.runIf(currentAdapter("Mysql2Adapter"))("inner", () => { it("never", () => {}); });
      });
    `);
    // pg ∩ mysql = [] → "runs nowhere", kept distinct from an absent key.
    expect(g["never"]).toEqual({ adapters: [], source: ["test", "wrapper"] });
  });

  it("handles describeIfSupports.skipIf without losing the suite title/gate", () => {
    const info = extractTestsFromSource(
      `describeIfSupports.skipIf(adapterType === "mysql")("json", "S", () => { it("k", () => {}); });`,
      "packages/activerecord/test/cases/x.test.ts",
    );
    const k = info.testCases.find((t) => t.description === "k")!;
    // title "S" is preserved in the path; gate = feature(json) ∩ guard(!mysql).
    expect(k.path).toBe("S > k");
    expect(k.gate).toEqual({
      adapters: ["postgresql", "sqlite"],
      features: ["json"],
      source: ["test", "wrapper"],
    });
  });

  it("keeps it.skip as pending without a gate (the TODO signal)", () => {
    const info = extractTestsFromSource(
      `it.skip("h", () => {}); it("i", () => {});`,
      "packages/activerecord/test/cases/x.test.ts",
    );
    const h = info.testCases.find((t) => t.description === "h")!;
    const i = info.testCases.find((t) => t.description === "i")!;
    expect(h.pending).toBe(true);
    expect(h.gate).toBeUndefined();
    expect(i.pending).toBe(false);
  });
});

describe("dynamically-named tests", () => {
  it("records a template-literal title as a placeholder skeleton", () => {
    const info = extractTestsFromSource(
      [
        'describe("value-class visitors aliased to unsupported", () => {',
        "  for (const name of aliasNames) {",
        "    it(`${name} raises UnsupportedVisitError`, () => {});",
        "  }",
        '  it("static one", () => {});',
        "});",
      ].join("\n"),
      "packages/arel/test/visitors/to-sql.test.ts",
    );
    expect(info.testCases.map((tc) => [tc.description, tc.dynamic])).toEqual([
      ["<expr> raises UnsupportedVisitError", true],
      ["static one", undefined],
    ]);
  });

  it("recovers the skeleton through the skip/skipIf forms too", () => {
    const info = extractTestsFromSource(
      [
        "it.skip(`raises for ${label}`, () => {});",
        'it.skipIf(adapterType !== "postgres")(`casts ${type}`, () => {});',
        "test(`${a} and ${b}`, () => {});",
      ].join("\n"),
      "packages/activerecord/test/cases/x.test.ts",
    );
    expect(info.testCases.map((tc) => tc.description)).toEqual([
      "raises for <expr>",
      "casts <expr>",
      "<expr> and <expr>",
    ]);
    expect(info.testCases.every((tc) => tc.dynamic)).toBe(true);
  });
});

describe("gate stack across a same-file shared-cases helper", () => {
  // `postgresqlJsonSharedTestCases(columnType)` mirrors Rails'
  // `module PostgresqlJSONSharedTestCases` (json_test.rb:6-39), included by two
  // PostgreSQLTestCase classes (test_case.rb:303-305). The helper is declared at
  // top level, so its `it()`s used to be walked with an empty gate stack and
  // emitted ungated — three hard `[missing-gate]` rows (PR #7141).
  it("gates a top-level helper's tests with the gate its call sites agree on", () => {
    expect(
      tsGates(`
        function sharedCases(columnType) {
          it("default", () => {});
        }
        describeIfPg("PostgresqlJSONTest", () => {
          sharedCases("json");
        });
        describeIfPg("PostgresqlJSONBTest", () => {
          sharedCases("jsonb");
        });
      `),
    ).toEqual({ default: { adapters: ["postgresql"], source: ["wrapper"] } });
  });

  it("leaves the helper ungated when its call sites disagree", () => {
    expect(
      tsGates(`
        function sharedCases() {
          it("default", () => {});
        }
        describeIfPg("A", () => {
          sharedCases();
        });
        describe.runIf(currentAdapter("Mysql2Adapter"))("B", () => {
          sharedCases();
        });
      `),
    ).toEqual({ default: undefined });
  });

  it("emits a shared-cases helper's tests once, at the declaration's own path", () => {
    const info = extractTestsFromSource(
      `
        function sharedCases() {
          it("default", () => {});
        }
        describeIfPg("A", () => {
          sharedCases();
        });
        describeIfPg("B", () => {
          sharedCases();
        });
      `,
      "packages/activerecord/test/cases/x.test.ts",
    );
    expect(info.testCases.map((tc) => tc.path)).toEqual(["default"]);
  });

  it("keeps a helper declared INSIDE a suite under that suite's ancestors and gate", () => {
    const info = extractTestsFromSource(
      `
        describeIfPg("Outer", () => {
          function sharedCases() {
            it("default", () => {});
          }
          sharedCases();
        });
      `,
      "packages/activerecord/test/cases/x.test.ts",
    );
    expect(info.testCases.map((tc) => tc.path)).toEqual(["Outer > default"]);
    expect(info.testCases[0].gate).toEqual({ adapters: ["postgresql"], source: ["wrapper"] });
  });
});
