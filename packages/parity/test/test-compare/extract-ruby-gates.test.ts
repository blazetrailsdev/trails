import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import type { TestGate } from "@blazetrails/app-parity/test-compare/types";

const HERE = __dirname;

// The Ruby extractor is exercised through its real Ripper parser (shelled out)
// so the test pins the exact production behavior, not a re-implementation.
describe("Ruby extractor gate detection", () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/test-compare/extract-ruby-tests.rb");

  function rubyGates(fixtures: Record<string, string>): Record<string, TestGate | undefined> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-rb-"));
    try {
      for (const [rel, src] of Object.entries(fixtures)) {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      const rels = JSON.stringify(Object.keys(fixtures));
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = TestExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = {}
        ex.test_files.each { |f| f[:testCases].each { |tc| out[tc[:description]] = tc[:gate] } }
        puts JSON.generate(out)
      `;
      const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
      return JSON.parse(stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  /** Every extracted case in file order — `rubyGates` keys by name, which two
   * same-named arms of one conditional would collapse. */
  function rubyCases(
    fixtures: Record<string, string>,
  ): { description: string; gate?: TestGate; rubyClass?: string; ancestors: string[] }[] {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-rb-"));
    try {
      for (const [rel, src] of Object.entries(fixtures)) {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      const rels = JSON.stringify(Object.keys(fixtures));
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = TestExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = []
        ex.test_files.each { |f| f[:testCases].each { |tc| out << { description: tc[:description], gate: tc[:gate], rubyClass: tc[:rubyClass], ancestors: tc[:ancestors] } } }
        puts JSON.generate(out)
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // Fixtures are minimal — the extractor needs no class wrapper or assertion body.
  it("decides a ::Rack::RELEASE gate against trails' Rack 3", () => {
    const g = rubyGates({
      "dispatch/param_builder_test.rb": `
        if ::Rack::RELEASE.start_with?("2.")
          test "(rack 2) defaults to ignoring leading bracket" do; end
        else
          test "rack 3 arm" do; end
        end
        unless ::Rack::RELEASE.start_with?("3.")
          test "not rack 3" do; end
        end
        if ::Rack::RELEASE.start_with?(prefix)
          test "non-literal prefix" do; end
        end
      `,
    });
    expect(Object.keys(g)).toEqual(["rack 3 arm", "non-literal prefix"]);
    expect(g["rack 3 arm"]).toBeNull();
  });

  it("decides a RUBY_VERSION gate against the vendored Ruby", () => {
    const g = rubyGates({
      "core_ext/range_ext_test.rb": `
        if RUBY_VERSION < "3.4"
          test "pre 3.4 arm" do; end
        else
          test "3.4 arm" do; end
        end
        unless RUBY_VERSION >= "2.7"
          test "pre 2.7" do; end
        end
      `,
    });
    expect(Object.keys(g)).toEqual(["pre 3.4 arm"]);
    expect(g["pre 3.4 arm"]).toBeNull();
  });

  it("decides an ActiveRecord.gem_version gate against the vendored Rails", () => {
    const g = rubyGates({
      "models/skipper_spec.rb": `
        if ActiveRecord.gem_version >= Gem::Version.new("6")
          test "Rails 6 arm" do; end
        else
          test "Rails 5 arm" do; end
        end
      `,
    });
    expect(Object.keys(g)).toEqual(["Rails 6 arm"]);
    expect(g["Rails 6 arm"]).toBeNull();
  });

  it("derives gates from dir, class wrapping, and in-body skips", () => {
    const g = rubyGates({
      "cases/adapters/postgresql/foo_test.rb": `test "pg dir" do; end`,
      "cases/bar_test.rb": `
        if current_adapter?(:PostgreSQLAdapter)
          test "class gated" do; end
        end
        unless current_adapter?(:PostgreSQLAdapter)
          test "non pg" do; end
        end
        test "feature skip" do; skip "j" unless supports_json?; end
        test "skip if mysql" do; skip "m" if current_adapter?(:Mysql2Adapter, :TrilogyAdapter); end
        test "mariadb only" do; skip "mar" unless @c.mariadb?; end
        test "unconditional" do; end
      `,
    });
    expect(g["pg dir"]).toEqual({ adapters: ["postgresql"], source: ["dir"] });
    expect(g["class gated"]).toEqual({ adapters: ["postgresql"], source: ["class"] });
    expect(g["non pg"]).toEqual({ adapters: ["mysql", "sqlite"], source: ["class"] });
    expect(g["feature skip"]).toEqual({ features: ["json"], source: ["body-skip"] });
    expect(g["skip if mysql"]).toEqual({
      adapters: ["postgresql", "sqlite"],
      source: ["body-skip"],
    });
    expect(g["mariadb only"]).toEqual({ guards: ["mariadb"], source: ["body-skip"] });
    expect(g["unconditional"] ?? null).toBeNull(); // no gate key → null over JSON
  });

  it("treats prepared_statements as a guard, dropping the adapter set in a compound", () => {
    const g = rubyGates({
      "cases/bar_test.rb": `
        unless current_adapter?(:PostgreSQLAdapter) ||
            (current_adapter?(:SQLite3Adapter) && !ActiveRecord::Base.lease_connection.prepared_statements)
          test "ps compound" do; end
        end
        if current_adapter?(:PostgreSQLAdapter) && ActiveRecord::Base.lease_connection.prepared_statements
          test "pg and ps" do; end
        end
      `,
    });
    // The runtime `prepared_statements` predicate can't be evaluated statically,
    // so a compound mixing it with an adapter check drops the (unsound) adapter
    // set and keeps a non-comparable guard.
    expect(g["ps compound"]).toEqual({ guards: ["prepared_statements"], source: ["class"] });
    expect(g["pg and ps"]).toEqual({ guards: ["prepared_statements"], source: ["class"] });
  });

  it("folds statically-false Trilogy predicates out of gate conditions", () => {
    const g = rubyGates({
      // Mirrors abstract_mysql_adapter/connection_test.rb:144 — an `unless
      // TrilogyAdapter` wrapper inside a mysql-dir file must not collapse to
      // `mysql AND !mysql` = the empty adapter set.
      "cases/adapters/abstract_mysql_adapter/connection_test.rb": `
        unless current_adapter?(:TrilogyAdapter)
          def test_passing_arbitrary_flags_to_adapter; end
        end
      `,
      // Mirrors base_test.rb:871 — Trilogy drops out of the disjunction.
      "cases/base_test.rb": `
        unless current_adapter?(:PostgreSQLAdapter) || current_adapter?(:TrilogyAdapter)
          def test_no_pg_no_trilogy; end
        end
        if current_adapter?(:TrilogyAdapter)
          def test_trilogy_only; end
        end
      `,
    });
    expect(g["passing arbitrary flags to adapter"]).toEqual({
      adapters: ["mysql"],
      source: ["dir"],
    });
    expect(g["no pg no trilogy"]).toEqual({
      adapters: ["mysql", "sqlite"],
      source: ["class"],
    });
    // A Trilogy-only positive gate runs nowhere in trails: explicit empty set.
    expect(g["trilogy only"]).toEqual({ adapters: [], source: ["class"] });
  });

  it("captures a negated current_adapter? exclusion in a compound trailing-if", () => {
    const g = rubyGates({
      // Mirrors persistence_test.rb:1614 — `end if supports_X? && !current_adapter?(:SQLite3Adapter)`.
      "cases/persistence_test.rb": `
        def test_returns_pk_after_insert; end if supports_insert_returning? && !current_adapter?(:SQLite3Adapter)
        def test_pure_exclusion; end if !current_adapter?(:SQLite3Adapter)
        def test_feature_only; end if supports_insert_returning?
        def test_or_compound; end if supports_insert_returning? || !current_adapter?(:SQLite3Adapter)
      `,
    });
    // feature + adapter exclusion both surface (SQLite dropped).
    expect(g["returns pk after insert"]).toEqual({
      adapters: ["mysql", "postgresql"],
      features: ["insert_returning"],
      source: ["class"],
    });
    // a bare negated adapter is the complement adapter set.
    expect(g["pure exclusion"]).toEqual({
      adapters: ["mysql", "postgresql"],
      source: ["class"],
    });
    // unchanged: feature-only stays feature-only.
    expect(g["feature only"]).toEqual({ features: ["insert_returning"], source: ["class"] });
    // `||` makes the run-on set a disjunction → the exclusion is unsound, dropped.
    expect(g["or compound"]).toEqual({ features: ["insert_returning"], source: ["class"] });
  });

  it("keeps a positive adapter set conjoined with a feature, intersecting the class guard", () => {
    const g = rubyGates({
      // Mirrors view_test.rb:158/197 — a method-level
      // `current_adapter?(:PostgreSQLAdapter, :SQLite3Adapter) && supports_insert_returning?`
      // nested in a mysql+postgresql class guard. The true run-on set is the
      // intersection: PostgreSQL.
      "cases/view_test.rb": `
        if current_adapter?(:Mysql2Adapter, :TrilogyAdapter, :PostgreSQLAdapter)
          def test_insert_record_populates_primary_key; end if current_adapter?(:PostgreSQLAdapter, :SQLite3Adapter) && supports_insert_returning?
        end
      `,
      "cases/bar_test.rb": `
        def test_pg_and_feature; end if current_adapter?(:PostgreSQLAdapter) && supports_insert_returning?
        def test_pg_or_feature; end if current_adapter?(:PostgreSQLAdapter) || supports_insert_returning?
        def test_unless_pg_and_feature; end unless current_adapter?(:PostgreSQLAdapter) && supports_insert_returning?
      `,
    });
    expect(g["insert record populates primary key"]).toEqual({
      adapters: ["postgresql"],
      features: ["insert_returning"],
      source: ["class"],
    });
    expect(g["pg and feature"]).toEqual({
      adapters: ["postgresql"],
      features: ["insert_returning"],
      source: ["class"],
    });
    // `||` → the run-on set is a union no single adapter set captures → dropped.
    expect(g["pg or feature"]).toEqual({ features: ["insert_returning"], source: ["class"] });
    // `unless (A && feature)` negates the conjunction into that same union.
    expect(g["unless pg and feature"]).toEqual({
      guards: ["no_insert_returning"],
      source: ["class"],
    });
  });

  it("inverts a negated feature predicate in a pure `if` conjunction", () => {
    const g = rubyGates({
      "cases/bar_test.rb": `
        def test_pg_and_not_feature; end if current_adapter?(:PostgreSQLAdapter) && !supports_insert_returning?
        def test_pg_or_not_feature; end if current_adapter?(:PostgreSQLAdapter) || !supports_insert_returning?
        def test_unless_pg_and_not_feature; end unless current_adapter?(:PostgreSQLAdapter) && !supports_insert_returning?
      `,
    });
    // The adapter set survives the pure conjunction, so a polarity-blind
    // `features: [insert_returning]` would claim "runs on PostgreSQL WHERE
    // insert_returning IS supported" — the opposite of the truth. The negated
    // predicate becomes a `no_` guard, the same vocabulary the `unless` path uses.
    expect(g["pg and not feature"]).toEqual({
      adapters: ["postgresql"],
      guards: ["no_insert_returning"],
      source: ["class"],
    });
    // `||` → run-on set is a union; the adapter set is dropped and the feature
    // stays polarity-blind (the conservative "this capability is involved" claim).
    expect(g["pg or not feature"]).toEqual({ features: ["insert_returning"], source: ["class"] });
    // `unless` keeps its own handling: the whole conjunction is negated, so the
    // feature list is inverted wholesale as before.
    expect(g["unless pg and not feature"]).toEqual({
      guards: ["no_insert_returning"],
      source: ["class"],
    });
  });

  it("separates the polarities of two conjoined feature predicates", () => {
    const g = rubyGates({
      // Mirrors insert_all_test.rb:282/403 — the only sites in the vendored suite
      // that conjoin a positive and a negated feature. `skip unless X` runs when X
      // holds, so this runs on adapters that DO skip-on-duplicate and do NOT
      // support a conflict target.
      "cases/insert_all_test.rb": `
        class InsertAllTest < ActiveRecord::TestCase
          def test_insert_all_and_upsert_all_with_composite_pk
            skip unless supports_insert_on_duplicate_skip? && !supports_insert_conflict_target?
          end
        end
      `,
    });
    expect(g["insert all and upsert all with composite pk"]).toEqual({
      features: ["insert_on_duplicate_skip"],
      guards: ["no_insert_conflict_target"],
      source: ["body-skip"],
    });
  });

  it("reads a supports_X? predicate reached through send", () => {
    const g = rubyGates({
      // Mirrors migration/foreign_key_test.rb:96 — `supports_rename_index?` is
      // private, so the test reaches it via `send`. Without seeing through it the
      // skip guard looks feature-free and emits an unsound `[postgresql,sqlite]`.
      "cases/bar_test.rb": `
        class BarTest < ActiveRecord::TestCase
          def test_rename_index_send
            skip "x" if current_adapter?(:Mysql2Adapter) && !@connection.send(:supports_rename_index?)
          end
          def test_send_only
            skip "x" unless @connection.send(:supports_rename_index?)
          end
        end
      `,
    });
    // The feature makes the compound `mixed`, so the adapter set is dropped; the
    // skip-if polarity inverts the feature into a `no_` guard.
    expect(g["rename index send"]).toEqual({
      guards: ["no_rename_index"],
      source: ["body-skip"],
    });
    expect(g["send only"]).toEqual({ features: ["rename_index"], source: ["body-skip"] });
  });

  it("spells a skip-if inverted feature exactly as the TS extractor does", () => {
    const g = rubyGates({
      "cases/inverted_test.rb": `
        class InvertedTest < ActiveRecord::TestCase
          def test_skip_if_feature
            skip "x" if supports_rename_index?
          end
          def test_skip_unless_feature
            skip "x" unless supports_rename_index?
          end
        end
      `,
    });
    expect(g["skip if feature"]).toEqual({
      guards: ["no_rename_index"],
      source: ["body-skip"],
    });
    expect(g["skip unless feature"]).toEqual({
      features: ["rename_index"],
      source: ["body-skip"],
    });
  });

  it("reads feature polarity against the run condition on the skip-if path", () => {
    const g = rubyGates({
      // `skip if !supports_x?` runs on `supports_x?`. The run condition is the
      // NEGATION of the source condition, so the textually-negated predicate is
      // the one the test runs on — a plain feature gate, not a `no_` guard.
      // `has_or` is textual and never sees that inversion, hence `has_and`.
      "cases/bar_test.rb": `
        class BarTest < ActiveRecord::TestCase
          def test_skip_if_not_feature
            skip "x" if !supports_insert_returning?
          end
          def test_unless_not_feature
            skip "x" unless !supports_insert_returning?
          end
        end
      `,
    });
    expect(g["skip if not feature"]).toEqual({
      features: ["insert_returning"],
      source: ["body-skip"],
    });
    // `skip unless !feature` runs on `!supports_x?`, so the same predicate
    // inverts the other way — into the `no_` guard.
    expect(g["unless not feature"]).toEqual({
      guards: ["no_insert_returning"],
      source: ["body-skip"],
    });
  });

  it("resolves a skip-if adapter/feature disjunction in the same RUN space as the TS extractor", () => {
    const g = rubyGates({
      "cases/run_space_test.rb": `
        class RunSpaceTest < ActiveRecord::TestCase
          def test_negated_adapter_disjunct
            skip "x" if !current_adapter?(:Mysql2Adapter) || !supports_expression_index?
          end
          def test_positive_adapter_disjunct
            skip "x" if current_adapter?(:Mysql2Adapter) || supports_expression_index?
          end
        end
      `,
    });
    // `skip if !A || !ei` runs on `A && ei` — both dimensions are sound.
    expect(g["negated adapter disjunct"]).toEqual({
      adapters: ["mysql"],
      features: ["expression_index"],
      source: ["body-skip"],
    });
    // `skip if A || ei` runs on `!A && !ei`.
    expect(g["positive adapter disjunct"]).toEqual({
      adapters: ["postgresql", "sqlite"],
      guards: ["no_expression_index"],
      source: ["body-skip"],
    });
  });

  it("does not emit an adapter exclusion under `unless` (negation → disjunction)", () => {
    const g = rubyGates({
      // `unless feature && !sqlite` runs when `!feature || sqlite` — a disjunction
      // that isn't one adapter set, so only the inverted feature guard surfaces.
      "cases/bar_test.rb": `
        def test_unless_compound; end unless supports_insert_returning? && !current_adapter?(:SQLite3Adapter)
      `,
    });
    expect(g["unless compound"]).toEqual({ guards: ["no_insert_returning"], source: ["class"] });
  });

  it("reads a boolean nested under a negation in run space", () => {
    const g = rubyGates({
      "cases/bar_test.rb": `
        def test_not_pg_and_feature; end if !(current_adapter?(:PostgreSQLAdapter) && supports_insert_returning?)
        def test_unless_not_pg_or_feature; end unless !(current_adapter?(:PostgreSQLAdapter) || supports_insert_returning?)
      `,
    });
    // `if !(A && feature)` runs on `!A || !feature` — a disjunction, even though
    // the only operator in the source text is `&&`. Reading the token alone made
    // it a pure conjunction and emitted the exclusion `ALL - postgresql`, which
    // is wrong: the test also runs on PostgreSQL without the feature.
    expect(g["not pg and feature"]).toEqual({
      features: ["insert_returning"],
      source: ["class"],
    });
    // `unless !(A || feature)` runs on `A || feature` — the same union, reached
    // from the other path.
    expect(g["unless not pg or feature"]).toEqual({
      guards: ["no_insert_returning"],
      source: ["class"],
    });
  });

  it("intersects a positive adapter with a negated adapter in a pure conjunction", () => {
    const g = rubyGates({
      "cases/bar_test.rb": `
        def test_pg_not_mysql; end if current_adapter?(:PostgreSQLAdapter) && !current_adapter?(:Mysql2Adapter)
        def test_pos_neg_or; end if current_adapter?(:PostgreSQLAdapter) || !current_adapter?(:Mysql2Adapter)
      `,
    });
    // `&&` → PG minus MySQL = PG (sound intersection of the include and exclusion).
    expect(g["pg not mysql"]).toEqual({ adapters: ["postgresql"], source: ["class"] });
    // `||` mixing a positive and a negated adapter is unsound → no adapter set.
    expect(g["pos neg or"] ?? null).toBeNull();
  });

  it("intersects a dir adapter with an in-body feature skip", () => {
    const g = rubyGates({
      "cases/adapters/postgresql/combo_test.rb": `test "pg json" do; skip "x" unless supports_json?; end`,
    });
    expect(g["pg json"]).toEqual({
      adapters: ["postgresql"],
      features: ["json"],
      source: ["body-skip", "dir"],
    });
  });

  it("gates block-form / elsif conditional skips (not always_skip)", () => {
    const g = rubyGates({
      "cases/block_test.rb": `
        test "needs concurrent" do
          unless supports_concurrent_connections?; skip "no async"; end
        end
        test "json on mariadb" do
          if current_adapter?(:Mysql2Adapter, :TrilogyAdapter) && @c.mariadb?; skip "x"; end
        end
        if current_adapter?(:PostgreSQLAdapter)
          test "pg branch" do; end
        elsif current_adapter?(:Mysql2Adapter, :TrilogyAdapter)
          test "mysql branch" do; end
        end
      `,
    });
    expect(g["needs concurrent"]).toEqual({
      features: ["concurrent_connections"],
      source: ["body-skip"],
    });
    // compound `&&` → unsound adapter set dropped, mariadb guard kept
    expect(g["json on mariadb"]).toEqual({ guards: ["mariadb"], source: ["body-skip"] });
    expect(g["pg branch"]).toEqual({ adapters: ["postgresql"], source: ["class"] });
    expect(g["mysql branch"]).toEqual({ adapters: ["mysql"], source: ["class"] });
  });

  it("does not treat a receiver `.skip` (e.g. Arel OFFSET) as a test skip", () => {
    const g = rubyGates({
      "cases/offset_test.rb": `
        test "uses offset" do; manager.skip(10); relation.skip 5; end
        test "bare skip is a guard" do; skip "always"; end
      `,
    });
    expect(g["uses offset"] ?? null).toBeNull();
    expect(g["bare skip is a guard"]).toEqual({ guards: ["always_skip"], source: ["body-skip"] });
  });

  it("captures a connection `respond_to?(:X)` capability wrapper as a guard", () => {
    const g = rubyGates({
      "cases/adapter_test.rb": `
        class AdapterTest < ActiveRecord::TestCase
          if ActiveRecord::Base.lease_connection.respond_to?(:reset_pk_sequence!)
            def test_reset_empty_table; end
          end
        end
      `,
    });
    expect(g["reset empty table"]).toEqual({
      guards: ["respond_to_reset_pk_sequence"],
      source: ["class"],
    });
  });

  it("captures a connection capability predicate wrapper as a guard", () => {
    const g = rubyGates({
      "cases/adapter_test.rb": `
        if ActiveRecord::Base.lease_connection.savepoint_errors_invalidate_transactions?
          class InvalidateTransactionTest < ActiveRecord::TestCase
            def test_invalidates_transaction_on_rollback_error; end
          end
        end
        # A non-connection predicate must NOT become a guard.
        if some_flag.enabled?
          test "unrelated flag" do; end
        end
      `,
    });
    expect(g["invalidates transaction on rollback error"]).toEqual({
      guards: ["savepoint_errors_invalidate_transactions"],
      source: ["class"],
    });
    expect(g["unrelated flag"] ?? null).toBeNull();
  });

  it("does not treat a predicate on a connection METHOD RESULT as a capability guard", () => {
    const g = rubyGates({
      "cases/transaction_isolation_test.rb": `
        class TransactionIsolationTest < ActiveRecord::TestCase
          if ActiveRecord::Base.lease_connection.transaction_isolation_levels.include?(:read_uncommitted)
            test "read uncommitted" do; end
          end
        end
      `,
    });
    // \`include?\` here is Array#include? on \`…levels\`, not a connection
    // capability — only the receiver's terminal method (\`lease_connection\`) is a
    // connection, so no \`include\` guard is emitted.
    expect(g["read uncommitted"] ?? null).toBeNull();
  });

  it("propagates the including class's gate to a mixed-in module's tests", () => {
    const g = rubyGates({
      "cases/view_test.rb": `
        module ViewBehavior
          def test_reading; end
        end
        if ActiveRecord::Base.lease_connection.supports_views?
          class ViewWithPrimaryKeyTest < ActiveRecord::TestCase
            include ViewBehavior
          end
        end
      `,
    });
    expect(g["reading"]).toEqual({ features: ["views"], source: ["class"] });
  });

  it("keeps a module ungated when its first include is unconditional", () => {
    const g = rubyGates({
      "cases/transactions_test.rb": `
        module TransactionCallbacksTests
          def test_transaction_open?; end
        end
        class TransactionTest < ActiveRecord::TestCase
          include TransactionCallbacksTests
        end
        class TransactionsWithTransactionalFixturesTest < ActiveRecord::TestCase
          include TransactionCallbacksTests
        end if ActiveRecord::Base.lease_connection.supports_savepoints?
      `,
    });
    // First include (TransactionTest) is unconditional, so the module's tests
    // run on every adapter — no gate, even though a later include is gated.
    expect(g["transaction open?"] ?? null).toBeNull();
  });

  it("preserves a mixed-in module test's in-body skip guard", () => {
    const g = rubyGates({
      "cases/connection_pool_test.rb": `
        module ConnectionPoolTests
          def test_new_connection_no_query
            skip("Can't test with in-memory dbs") if in_memory_db?
          end
        end
        class ConnectionPoolTest < ActiveRecord::TestCase
          include ConnectionPoolTests
        end
      `,
    });
    expect(g["new connection no query"]).toEqual({
      guards: ["in_memory_db"],
      source: ["body-skip"],
    });
  });

  it("gates a mixed-in module's tests by the conditional they sit under", () => {
    const cases = rubyCases({
      "cases/legacy_test.rb": `
        module LegacyTestCases
          included do
            if current_adapter?(:Mysql2Adapter)
              def test_auto_incremented; end
            else
              def test_not_auto_incremented; end
            end
          end
        end
        class LegacyTest < ActiveRecord::TestCase
          include LegacyTestCases
        end
      `,
    });
    expect(cases.map((c) => [c.description, c.gate?.adapters])).toEqual([
      ["auto incremented", ["mysql"]],
      ["not auto incremented", ["postgresql", "sqlite"]],
    ]);
  });

  it("keeps a never-included module's definition-site gate", () => {
    const g = rubyGates({
      "cases/some_test.rb": `
        if ActiveRecord::Base.lease_connection.supports_views?
          module OnlyDefinedHere
            def test_defined_under_gate; end
          end
        end
      `,
    });
    // The module is never \`include\`d in this file, so it falls back to the gate
    // in force at its definition site (\`supports_views?\`) rather than ungated.
    expect(g["defined under gate"]).toEqual({ features: ["views"], source: ["class"] });
  });

  it("gates the else branch on the inverted condition", () => {
    const g = rubyGates({
      "cases/else_test.rb": `
        if ActiveRecord::Base.lease_connection.supports_validate_constraints?
          def test_supported; end
        else
          def test_unsupported; end
        end
        if current_adapter?(:PostgreSQLAdapter)
          def test_pg_only; end
        else
          def test_not_pg; end
        end
      `,
    });
    expect(g["supported"]).toEqual({ features: ["validate_constraints"], source: ["class"] });
    expect(g["unsupported"]).toEqual({
      guards: ["no_validate_constraints"],
      source: ["class"],
    });
    expect(g["pg only"]).toEqual({ adapters: ["postgresql"], source: ["class"] });
    expect(g["not pg"]).toEqual({ adapters: ["mysql", "sqlite"], source: ["class"] });
  });

  it("distinguishes same-named tests defined on both arms of a feature conditional", () => {
    const cases = rubyCases({
      "cases/foreign_key_test.rb": `
        if ActiveRecord::Base.lease_connection.supports_validate_constraints?
          def test_add_invalid_foreign_key; end
        else
          def test_add_invalid_foreign_key; end
        end
      `,
    });
    expect(cases.map((c) => [c.description, c.gate])).toEqual([
      ["add invalid foreign key", { features: ["validate_constraints"], source: ["class"] }],
      ["add invalid foreign key", { guards: ["no_validate_constraints"], source: ["class"] }],
    ]);
  });

  it("records the enclosing class, not the innermost describe label", () => {
    const cases = rubyCases({
      "cases/arel/attributes_test.rb": `
        class AttributesTest < ActiveSupport::TestCase
          describe "Attributes" do
            describe "equality" do
              def test_is_equal_with_equal_ivars; end
            end
          end
        end
      `,
    });
    expect(cases.map((c) => [c.rubyClass, c.ancestors])).toEqual([
      ["AttributesTest", ["AttributesTest", "Attributes", "equality"]],
    ]);
  });

  it("materializes string-named shared examples under a nested constant describe", () => {
    const cases = rubyCases({
      "error_spec.rb": `
        describe "Errors" do
          shared_examples "descends from BCrypt::Error" do
            specify "can be rescued" do; end
          end

          describe BCrypt::Errors::InvalidCost do
            include_examples "descends from BCrypt::Error"
          end
        end
      `,
    });
    expect(cases.map((c) => [c.description, c.ancestors])).toEqual([
      ["can be rescued", ["Errors", "BCrypt::Errors::InvalidCost"]],
    ]);
  });

  it("names the group a string-described `RSpec.describe` opens", () => {
    const cases = rubyCases({
      "encoding_spec.rb": `
        RSpec.describe "mail encoding" do
          describe "using default encoding" do
            it "encodes" do; end
          end
        end
      `,
    });
    expect(cases.map((c) => [c.description, c.ancestors])).toEqual([
      ["encodes", ["mail encoding", "using default encoding"]],
    ]);
  });

  it("keeps a shared example body's nested contexts under the call site", () => {
    const cases = rubyCases({
      "rsa_spec.rb": `
        RSpec.describe JWT::JWK::RSA do
          shared_examples "creating an RSA object" do
            context "when public parameters are given" do
              it "creates a valid RSA object" do; end
            end
          end

          describe ".create_rsa_key_using_der" do
            include_examples "creating an RSA object"
          end
        end
      `,
    });
    expect(cases.map((c) => [c.description, c.ancestors])).toEqual([
      [
        "creates a valid RSA object",
        [".create_rsa_key_using_der", "when public parameters are given"],
      ],
    ]);
  });

  it("materializes shared_examples_for like shared_examples", () => {
    const cases = rubyCases({
      "webkit_spec.rb": `
        shared_examples_for "Safari browser" do
          it "should return 'Safari' as its browser" do; end
        end

        describe "UserAgent: Safari" do
          it_behaves_like "Safari browser"
        end
      `,
    });
    expect(cases.map((c) => [c.description, c.ancestors])).toEqual([
      ["should return 'Safari' as its browser", ["UserAgent: Safari"]],
    ]);
  });
});
