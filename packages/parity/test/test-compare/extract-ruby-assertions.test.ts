import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const HERE = __dirname;

// Exercises the Ruby extractor's raw (non-deduped) assertionCount through its
// real Ripper parser (shelled out), pinning production behavior.
describe("Ruby extractor assertion-count collection", () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/test-compare/extract-ruby-tests.rb");

  function rubyAssertionCounts(
    fixtures: Record<string, string>,
  ): Record<string, number | undefined> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "assert-rb-"));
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
        ex.test_files.each { |f| f[:testCases].each { |tc| out[tc[:description]] = tc[:assertionCount] } }
        puts JSON.generate(out)
      `;
      const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
      return JSON.parse(stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("counts only the RUBY_VERSION arm the vendored Ruby takes", () => {
    const c = rubyAssertionCounts({
      "cases/foo_test.rb": `
        class FooTest < ActiveSupport::TestCase
          def test_version_arm
            if RUBY_VERSION >= "3.4"
              assert_equal 1, a
            else
              assert_equal 2, b
              assert_nil c
            end
          end

          def test_version_unless
            unless RUBY_VERSION < "3.0"
              assert_equal 1, a
            end
          end

          def test_other_condition
            if x
              assert_equal 1, a
            else
              assert_equal 2, b
            end
          end
        end
      `,
    });
    expect(c["version arm"]).toBe(2);
    expect(c["version unless"]).toBe(1);
    expect(c["other condition"]).toBe(2);
  });

  it("counts every assertion call without deduping kinds", () => {
    const c = rubyAssertionCounts({
      "cases/foo_test.rb": `
        class FooTest < ActiveSupport::TestCase
          def test_repeated_kinds
            assert_equal 1, a
            assert_equal 2, b
            assert_nil c
          end

          def test_none
            x = compute
          end

          def test_nested_block
            assert_difference "Post.count" do
              assert_equal 1, x
            end
          end

          # Ripper wraps a parenthesized call as [:method_add_arg, [:fcall,...]];
          # the raw count must not double-count the wrapper + its fcall child.
          def test_parenthesized
            assert_equal(1, a)
            assert_nil b
            assert(c)
          end
        end
      `,
    });
    expect(c["repeated kinds"]).toBe(3);
    expect(c["none"]).toBe(0);
    // assert_difference itself + the nested assert_equal = 2
    expect(c["nested block"]).toBe(2);
    // parenthesized calls count once each, not twice
    expect(c["parenthesized"]).toBe(3);
  });

  it("counts custom helpers by prefix and every Ripper call shape (vcall/command_call)", () => {
    const c = rubyAssertionCounts({
      "cases/custom_test.rb": `
        class CustomTest < ActiveSupport::TestCase
          def test_custom_helpers
            assert_queries_count(2) { Post.all.to_a }   # command w/ block
            assert_no_queries { cached.first }
            assert_not_predicate post, :valid?
            assert_not user.admin?
          end

          def test_call_shapes
            assert_auto_incremented                      # :vcall (bare)
            assert_transaction_is_not_broken             # :vcall (bare)
            sql.must_be_like %{SELECT 1}                 # :command_call
          end

          def test_lookalikes_not_counted
            assertion = build_assertion
            asserted = true
          end
        end
      `,
    });
    // assert_queries_count + assert_no_queries + assert_not_predicate + assert_not = 4
    expect(c["custom helpers"]).toBe(4);
    // 2 bare :vcall + 1 :command_call = 3
    expect(c["call shapes"]).toBe(3);
    // `assertion` / `asserted` are not assertion calls
    expect(c["lookalikes not counted"]).toBe(0);
  });

  it("expands same-file helper methods (incl. test_* used as helpers)", () => {
    const c = rubyAssertionCounts({
      "cases/copy_test.rb": `
        class CopyTest < ActiveSupport::TestCase
          def test_copy_table(from = "customers", to = "customers2")
            assert_equal row_count(to), row_count(from)
            assert_equal column_names(to), column_names(from)
          end

          def test_copy_table_with_binary_column
            test_copy_table "binaries", "binaries2"
          end
        end
      `,
    });
    // Delegating test folds in the helper's 2 asserts (copy_table symmetry trap).
    expect(c["copy table with binary column"]).toBe(2);
    // The helper-as-test still counts its own 2 directly.
    expect(c["copy table"]).toBe(2);
  });

  it("expands helpers recursively through sub-helpers (depth-capped)", () => {
    const c = rubyAssertionCounts({
      "cases/dump_test.rb": `
        class DumpTest < ActiveSupport::TestCase
          def do_dump_index_assertions_for_one_index
            assert_equal 1, a
            assert_equal 2, b
          end

          def do_dump_index_tests_for_schema
            assert_predicate top, :present?
            do_dump_index_assertions_for_one_index
            do_dump_index_assertions_for_one_index
          end

          def test_dump_indexes_for_schema_one
            do_dump_index_tests_for_schema
          end
        end
      `,
    });
    // top assert (1) + 2 sub-helper calls × 2 = 5
    expect(c["dump indexes for schema one"]).toBe(5);
  });

  it("guards against helper recursion cycles", () => {
    const c = rubyAssertionCounts({
      "cases/cycle_test.rb": `
        class CycleTest < ActiveSupport::TestCase
          def ping
            assert_equal 1, a
            pong
          end

          def pong
            assert_equal 2, b
            ping
          end

          def test_cyclic
            ping
          end
        end
      `,
    });
    // ping(1) → pong(1) → ping on path (skipped) = 2, no infinite loop
    expect(c["cyclic"]).toBe(2);
  });

  it("counts assertions in it/test-macro bodies", () => {
    const c = rubyAssertionCounts({
      "cases/bar_test.rb": `
        test "macro body" do
          assert_equal 1, a
          assert_not_nil b
        end
      `,
    });
    expect(c["macro body"]).toBe(2);
  });

  it("resolves a same-named helper to the caller's own class, not a sibling's", () => {
    const counts = rubyAssertionCounts({
      "cases/shadow_test.rb": `
        class OneTest < ActiveSupport::TestCase
          def check_row
            assert_equal 1, a
          end

          def test_one
            check_row
          end
        end

        class ThreeTest < ActiveSupport::TestCase
          def check_row
            assert_equal 1, a
            assert_equal 2, b
            assert_equal 3, c
          end

          def test_three
            check_row
          end
        end
      `,
    });
    expect(counts["one"]).toBe(1);
    expect(counts["three"]).toBe(3);
  });

  it("lets a class-local helper shadow a file-level one of the same name", () => {
    const counts = rubyAssertionCounts({
      "cases/outer_test.rb": `
        def check_row
          assert_equal 1, a
        end

        class InnerTest < ActiveSupport::TestCase
          def check_row
            assert_equal 1, a
            assert_equal 2, b
          end

          def test_shadowed
            check_row
          end
        end
      `,
    });
    expect(counts["shadowed"]).toBe(2);
  });

  it("still expands an unambiguous helper defined in an included module", () => {
    const counts = rubyAssertionCounts({
      "cases/mixin_test.rb": `
        module RowAssertions
          def check_row
            assert_equal 1, a
            assert_equal 2, b
          end
        end

        class MixinTest < ActiveSupport::TestCase
          include RowAssertions

          def test_mixed_in
            check_row
          end
        end
      `,
    });
    // The def's scope path is ["RowAssertions"], which does not enclose the
    // caller — but it is the file's only definition, so the pre-scope flat
    // behavior is preserved and the mixin's asserts still fold in.
    expect(counts["mixed in"]).toBe(2);
  });

  it("resolves a sub-helper from the calling helper's own class scope", () => {
    const counts = rubyAssertionCounts({
      "cases/nested_test.rb": `
        def leaf
          assert_equal 1, a
        end

        class NestedTest < ActiveSupport::TestCase
          def leaf
            assert_equal 1, a
            assert_equal 2, b
          end

          def branch
            leaf
          end

          def test_nested
            branch
          end
        end
      `,
    });
    // branch -> leaf must pick the class-local leaf (2), not the file-level one.
    expect(counts["nested"]).toBe(2);
  });

  it("prefers the including class's override over a mixin module's own helper", () => {
    const counts = rubyAssertionCounts({
      "cases/mro_test.rb": `
        module SharedTests
          def test_blocked
            check_blocked { post :index }
          end

          def check_blocked
            assert_nil session[:x], "still present"
            assert_response :success
          end
        end

        class UsingExceptionTest < ActionController::TestCase
          include SharedTests

          def check_blocked(&block)
            assert_raises(SomeError, &block)
          end
        end
      `,
    });
    // The module's tests run as instances of the including class, so Ruby's
    // method lookup finds that class's check_blocked (1 assertion), not the
    // module's own default (2). Same shape as actionpack's
    // request_forgery_protection_test.rb, but with a helper whose name is not
    // assert_*-prefixed — an assert_*-named override is counted as a single
    // assertion and never expanded, so it cannot diverge either way.
    expect(counts["blocked"]).toBe(1);
  });

  it("finds the includer of a nested module included by qualified constant", () => {
    const counts = rubyAssertionCounts({
      "cases/nested_mixin_test.rb": `
        module SharedTests
          module WithRoutingSharedTests
            def test_reachable
              check_route
            end

            def check_route
              assert_equal 1, a
              assert_equal 2, b
            end
          end
        end

        class WithRoutingTest < ActionDispatch::IntegrationTest
          include SharedTests::WithRoutingSharedTests

          def check_route
            assert_equal 1, a
          end
        end
      `,
    });
    expect(counts["reachable"]).toBe(1);
  });

  it("finds the includer of a module included by ::-rooted constant", () => {
    const counts = rubyAssertionCounts({
      "cases/rooted_mixin_test.rb": `
        module SharedTests
          def test_reachable
            check_route
          end

          def check_route
            assert_equal 1, a
            assert_equal 2, b
          end
        end

        class RootedTest < ActionDispatch::IntegrationTest
          include ::SharedTests

          def check_route
            assert_equal 1, a
          end
        end
      `,
    });
    expect(counts["reachable"]).toBe(1);
  });

  it("finds the includer of a nested module included from the enclosing scope", () => {
    const counts = rubyAssertionCounts({
      "cases/enclosing_mixin_test.rb": `
        module Outer
          module SharedTests
            def test_reachable
              check_route
            end

            def check_route
              assert_equal 1, a
              assert_equal 2, b
            end
          end

          class EnclosingTest < ActionDispatch::IntegrationTest
            include SharedTests

            def check_route
              assert_equal 1, a
            end
          end
        end
      `,
    });
    expect(counts["reachable"]).toBe(1);
  });

  it("finds the includer of a nested module included by partially-qualified constant", () => {
    const counts = rubyAssertionCounts({
      "cases/partial_mixin_test.rb": `
        module Outer
          module SharedTests
            module Inner
              def test_reachable
                check_route
              end

              def check_route
                assert_equal 1, a
                assert_equal 2, b
              end
            end
          end

          class PartialTest < ActionDispatch::IntegrationTest
            include SharedTests::Inner

            def check_route
              assert_equal 1, a
            end
          end
        end
      `,
    });
    expect(counts["reachable"]).toBe(1);
  });

  it("does not attribute a module to an unrelated same-basename includer", () => {
    const counts = rubyAssertionCounts({
      "cases/collision_mixin_test.rb": `
        module Alpha
          module Shared
            def test_reachable
              check_route
            end

            def check_route
              assert_equal 1, a
              assert_equal 2, b
            end
          end
        end

        module Beta
          module Shared
            def check_route
              assert_equal 1, a
            end
          end

          class BetaTest < ActionDispatch::IntegrationTest
            include Shared

            def check_route
              assert_equal 1, a
              assert_equal 2, b
              assert_equal 3, c
            end
          end
        end
      `,
    });
    expect(counts["reachable"]).toBe(2);
  });
});

// Exercises the Ruby extractor's literal expected-VALUE capture (assertionValues)
// through the real Ripper parser, pinning the tagged-token encoding and the
// per-assertion expected-argument selection (arg 0, or arg 1 for *_includes).
describe("Ruby extractor assertion-value collection", () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/test-compare/extract-ruby-tests.rb");

  function rubyAssertionValues(
    fixtures: Record<string, string>,
  ): Record<string, (string | null)[] | undefined> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "assert-rb-val-"));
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
        ex.test_files.each { |f| f[:testCases].each { |tc| out[tc[:description]] = tc[:assertionValues] } }
        puts JSON.generate(out)
      `;
      const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
      return JSON.parse(stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("captures the first positional literal as a tagged token, lockstep with kinds", () => {
    const v = rubyAssertionValues({
      "cases/vals_test.rb": `
        class ValsTest < ActiveSupport::TestCase
          def test_literals
            assert_equal 5, a
            assert_equal "hi", b
            assert_equal true, c
            assert_equal :sym, d
            assert_nil e
          end
        end
      `,
    });
    // A symbol folds to the same s: token as a string; assert_nil's arg is a
    // variable (non-literal) → null. Length matches the 5 assertionKinds.
    expect(v["literals"]).toEqual(["n:5", "s:hi", "b:true", "s:sym", null]);
  });

  it("names an operator-named symbol by its operator text", () => {
    const v = rubyAssertionValues({
      "cases/ops_test.rb": `
        class OpsTest < ActiveSupport::TestCase
          def test_operators
            assert_equal :+, a
            assert_equal :-, b
            assert_equal :<=>, c
          end
        end
      `,
    });
    // `:+` lexes as [:@op, "+"], which the ident-name path cannot name — it
    // used to yield the empty token `s:` and read as a value divergence
    // against a port asserting "+".
    expect(v["operators"]).toEqual(["s:+", "s:-", "s:<=>"]);
  });

  it("captures negative numeric literals and the parenthesized form", () => {
    const v = rubyAssertionValues({
      "cases/paren_test.rb": `
        class ParenTest < ActiveSupport::TestCase
          def test_paren
            assert_equal(-3, a)
            assert_equal(1.5, b)
          end
        end
      `,
    });
    expect(v["paren"]).toEqual(["n:-3", "n:1.5"]);
  });

  it("captures the membership arg (index 1) for the *_includes family", () => {
    const v = rubyAssertionValues({
      "cases/incl_test.rb": `
        class InclTest < ActiveSupport::TestCase
          def test_incl
            assert_includes coll, "member"
            assert_not_includes other, :sym
          end
        end
      `,
    });
    expect(v["incl"]).toEqual(["s:member", "s:sym"]);
  });

  it("emits null for a non-literal expected argument", () => {
    const v = rubyAssertionValues({
      "cases/computed_test.rb": `
        class ComputedTest < ActiveSupport::TestCase
          def test_computed
            assert_equal compute(x), y
            assert_equal 7, z
          end
        end
      `,
    });
    expect(v["computed"]).toEqual([null, "n:7"]);
  });

  it("captures values through helper expansion in lockstep with kinds", () => {
    const v = rubyAssertionValues({
      "cases/helper_test.rb": `
        class HelperTest < ActiveSupport::TestCase
          def check_row
            assert_equal 1, a
            assert_equal 2, b
          end

          def test_delegates
            check_row
          end
        end
      `,
    });
    expect(v["delegates"]).toEqual(["n:1", "n:2"]);
  });

  it("captures the literal expected value of receiver-form assertions", () => {
    const v = rubyAssertionValues({
      "cases/recv_test.rb": `
        class RecvTest < ActiveSupport::TestCase
          def test_recv
            a.must_equal 5
            b.must_equal("hi")
            c.wont_equal :sym
            d.must_equal other
          end
        end
      `,
    });
    // `:command_call` (a.must_equal 5) and parenthesized `:call`
    // (b.must_equal("hi")) both capture their sole positional arg; a non-literal
    // receiver arg → null. Length matches the 4 assertionKinds.
    expect(v["recv"]).toEqual(["n:5", "s:hi", "s:sym", null]);
  });
});

describe("Ruby extractor mocha expectation collection", () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/test-compare/extract-ruby-tests.rb");

  function rubyAssertionKinds(
    fixtures: Record<string, string>,
  ): Record<string, string[] | undefined> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "assert-rb-mocha-"));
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
        ex.test_files.each { |f| f[:testCases].each { |tc| out[tc[:description]] = tc[:assertionKinds] } }
        puts JSON.generate(out)
      `;
      const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
      return JSON.parse(stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("counts mocha expects as an assertion and tags the never modifier", () => {
    const k = rubyAssertionKinds({
      "cases/mocha_test.rb": `
        class MochaTest < ActiveSupport::TestCase
          def test_expects
            I18n.backend.expects(:translate).with('de', :foo, {})
            I18n.translate :foo, :locale => 'de'
          end

          def test_never
            I18n.exception_handler.expects(:call).never
            assert_raises(ArgumentError) { I18n.transliterate("x") }
          end

          def test_stubs_are_not_expectations
            Transliterator.stubs(:get).raises(ArgumentError)
          end
        end
      `,
    });
    expect(k["expects"]).toEqual(["expects"]);
    expect(k["never"]).toEqual(["expects_never", "assert_raises"]);
    expect(k["stubs are not expectations"]).toEqual([]);
  });

  it("names an RSpec expectation chain by its matcher, in place of the bare expect", () => {
    const k = rubyAssertionKinds({
      "actions_spec.rb": `
        describe Thor::Actions do
          it "matchers" do
            expect(runner.find("doc")).to eq(File.expand_path("doc", root))
            expect(paths).not_to include("fixtures")
            expect(paths).to_not match(/doc/)
            expect(File.exist?(file)).to be true
            expect(paths).to be_empty
            expect(runner.shell.base).to be nil
            expect(command.options[:foo]).to be
            expect(defined?(Blat)).not_to be
            expect(task).to be(other)
            expect(invoke!("doc/README")).to(
              eq("   unchanged  doc/README\\n")
            )
          end

          it "blocks" do
            expect do
              A.new.find_in_source_paths("foo")
            end.to raise_error(Thor::Error, /Currently you have no source paths/)
            expect { runner.find("README") }.not_to raise_error
          end

          specify "operators" do
            expect(count).to be > 3
            expect(described_class).to be < BCrypt::Error
          end

          it "chains" do
            expect(shell).to receive(:say).and_return(nil)
            expect(shell).to receive(:say)
            expect(editor).to receive(:readline).with("> ", anything).and_return("yes")
            expect(shell).not_to receive :exit
            expect { wrap_text }.to output(expected).to_stdout
            expect do
              script.start
            end.not_to output.to_stderr
            expect(paths).to include("doc").and include("lib")
          end

          it "predicates" do
            expect(option).to be_required
            expect(file).not_to be_identical
          end

          it "changes" do
            expect { a.b = 1 }.to change { a.c }.from(0).to(1)
            expect { a.b = 1 }.to change { a.c }.to(1)
            expect { a.b = 1 }.to change { a.c }.to "x"
            expect { a.b = 1 }.to change { a.c }
            expect { a.b = 1 }.to change { a.c }.by(1)
          end

          it "stays a bare expect" do
            mock.expect(:call, nil)
          end
        end
      `,
    });
    expect(k["matchers"]).toEqual([
      "expect_to_eq",
      "expect_not_to_include",
      "expect_not_to_match",
      "expect_to_be",
      "expect_to_be_empty",
      "expect_to_be_nil",
      "expect_to_be_truthy",
      "expect_not_to_be_truthy",
      "expect_to_be",
      "expect_to_eq",
    ]);
    expect(k["changes"]).toEqual([
      "expect_to_change_from_to",
      "expect_to_change_from_to",
      "expect_to_change_from_to",
      "expect_to_change",
      "expect_to_change",
    ]);
    expect(k["blocks"]).toEqual(["expect_to_raise_error", "expect_not_to_raise_error"]);
    expect(k["operators"]).toEqual(["expect_to_be_>", "expect_to_be_kind_of"]);
    expect(k["chains"]).toEqual([
      "expect_to_receive",
      "expect_to_receive",
      "expect_to_receive",
      "expect_not_to_receive",
      "expect_to_output",
      "expect_not_to_output",
      "expect_to_include",
    ]);
    expect(k["predicates"]).toEqual(["expect_to_be_required", "expect_not_to_be_identical"]);
    expect(k["stays a bare expect"]).toEqual(["expect"]);
  });
});
