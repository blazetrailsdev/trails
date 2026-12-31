#!/usr/bin/env ruby
# frozen_string_literal: true

# Extracts test metadata from Rails test files using Ripper.
# Handles three test styles:
#   1. Minitest::Spec: describe/it blocks (used in Arel tests, and by the
#      RSpec-shaped mspec files of ruby/spec — same `describe`/`it` syntax,
#      so the `def test_` name mapping the gem suites use does not apply)
#   2. test macro: test "description" do (ActiveModel, ActiveRecord)
#   3. def test_xxx: older-style test methods
#
# Outputs output/rails-tests.json

require "ripper"
require "json"
require "pathname"
require "set"
require "time"
require "fileutils"
require_relative "../extraction-cache"

SCRIPT_DIR = File.dirname(__FILE__)
PARITY_OUTPUT_DIR = ENV.fetch("PARITY_OUTPUT_DIR", "")
OUTPUT_DIR = ENV.fetch("TEST_COMPARE_OUTPUT_DIR") do
  PARITY_OUTPUT_DIR.empty? ? File.join(SCRIPT_DIR, "output") : File.join(PARITY_OUTPUT_DIR, "test-compare")
end
LOCKFILE = ENV.fetch("LOCKFILE_PATH") { File.expand_path("../../../../vendor/sources.lock.json", __dir__) }
EXTRACTION_CACHE = ExtractionCache.new(LOCKFILE)

# PACKAGE_TEST_DIRS is fed by the caller via TEST_PATHS_JSON (a JSON map of
# {package_name: absolute_test_dir}). Built by vendor:fetch --print-test-paths
# from vendor/sources.ts so this Ruby script doesn't carry a parallel package
# table that drifts from the registry.
#
# Resolved lazily (inside `run`) so the file can be `require`d by tests
# without the env var set — see packages/parity/test/test-compare/extract-gates.test.ts.
def package_test_dirs
  json = ENV.fetch("TEST_PATHS_JSON") do
    abort "extract-ruby-tests.rb: TEST_PATHS_JSON env var not set. Caller must export " \
          "it via `TEST_PATHS_JSON=$(pnpm --silent vendor:fetch --print-test-paths)`."
  end
  parsed = JSON.parse(json)
  unless parsed.is_a?(Hash) && parsed.values.all? { |v| v.is_a?(String) }
    abort "extract-ruby-tests.rb: TEST_PATHS_JSON must be a JSON object of " \
          "{string: string}; got #{parsed.class}. Re-run vendor:fetch --print-test-paths."
  end
  parsed
rescue JSON::ParserError => e
  abort "extract-ruby-tests.rb: TEST_PATHS_JSON is not valid JSON (#{e.message}). " \
        "If you set it manually, re-run via `TEST_PATHS_JSON=$(pnpm --silent vendor:fetch --print-test-paths)`."
end

# A package's `extraTestPaths` (vendor/sources.ts), as {package_name:
# [absolute_test_dir]}: further suite roots, each a sibling of the package's
# test dir, whose files are recorded relative to it (`../api/current_test.rb`).
def package_extra_test_dirs
  parsed = JSON.parse(ENV.fetch("TEST_EXTRA_PATHS_JSON", "{}"))
  unless parsed.is_a?(Hash) && parsed.values.all? { |v| v.is_a?(Array) && v.all?(String) }
    abort "extract-ruby-tests.rb: TEST_EXTRA_PATHS_JSON must be a JSON object of " \
          "{string: [string]}; got #{parsed.class}."
  end
  parsed
rescue JSON::ParserError => e
  abort "extract-ruby-tests.rb: TEST_EXTRA_PATHS_JSON is not valid JSON (#{e.message})."
end

# Files/directories to skip (infrastructure, not actual tests).
#
# Match FILES, not directories: `test/cases/migration/` looks like a support
# tree but is ~20 real test files, and skipping the whole directory silently
# demoted every ported case there to a TS-only "extra". Its one infrastructure
# file, migration/helper.rb, is already covered by the /helper\.rb$/ entry.
SKIP_PATTERNS = [
  /\/helper\.rb$/,
  /\/support\//,
  /\/fixtures\//,
  /\/test_case\.rb$/,
  /\/abstract_unit\.rb$/,
  /\/config\.rb$/,
]

# ruby-compat's spec selection (see the pkg_name == "ruby-compat" branch in
# `run`), one entry per ported TYPE naming its ported MEMBERS. ruby-compat ports
# no type whole — `Hash` is 16 of ruby/spec's 69 files, `Range` 13 of 30,
# `Rational` 14 of 33, `Comparable` 6 of 7 — so the unit is the member
# everywhere, and ruby/spec is one file per member.
#
# A `<type>/<member>_spec.rb` is usually a one-line `it_behaves_like` shell
# whose body is a shared file, which collect_shared_example /
# materialize_shared_example re-parent under the shell's own describe. Those
# bodies sit in EITHER `core/<type>/shared/` or the suite-level
# `shared/<type>/`, and all of Rational's are in the latter
# (`core/rational/plus_spec.rb:2` requires `../../shared/rational/plus`), so
# both locations are globbed.
#
# Aliases are listed with their principal because they share one shared body:
# `Hash#include?`/`#member?`/`#key?` are `#has_key?` (include_spec.rb:6
# `it_behaves_like :hash_key_p`), `Range#member?` is `#include?`, `String#next`
# is `#succ` (next_spec.rb:6), `Regexp.quote` is `.escape` (quote_spec.rb:6) and
# `Symbol#to_s` shares `Symbol#id2name`'s body (to_s_spec.rb:5).
# `Rational#numerator`/`#denominator` and `Range#begin`/`#end`/`#exclude_end?`
# are ported as public readonly fields (`rational.ts:96` cites
# `vendor/ruby/v3.3.11/rational.c:580` `nurat_numerator`), so they count as ported.
RUBY_COMPAT_SPECS = {
  "comparable" => %w[between equal_value gt gte lt lte],
  "hash" => %w[
    default default_proc delete_if each_key each_pair except fetch has_key
    include key member merge reject slice transform_values update
  ],
  "kernel" => %w[catch throw],
  "range" => %w[
    begin case_compare cover end equal_value exclude_end first include last
    max member min to_s
  ],
  "rational" => %w[
    comparison denominator div inspect modulo multiply numerator plus quo round
    to_f to_i to_s zero
  ],
  "regexp" => %w[escape quote],
  "string" => %w[next succ],
  "symbol" => %w[name to_s],
}.freeze

# ruby/spec's `library/<name>/` specs ruby-compat enrolls, by stdlib library.
RUBY_COMPAT_LIBRARY_SPECS = {
  "yaml" => %w[dump load load_file to_yaml unsafe_load],
}.freeze

LIBRARY_GUARD_METHODS = %w[assert_valid_keys! assert_exclusive_keys!].freeze

# Is `name` an assertion call? Matched by PREFIX (not a fixed list), the twin of
# TS isAssertionCallee (extract-ts-core.ts), so both sides count the full breadth
# of Rails assertions: the `assert_*`/`refute_*` families incl. custom helpers
# (assert_queries_count, assert_no_queries, assert_cycle, …) a whitelist kept
# missing, the `must_*`/`wont_*` spec forms, and `expect`. The `(_|\z)`/`_`
# anchors keep look-alikes (`asserted`, `assertion`) out.
#
# `expects` is mocha's `Mocha::API#expects` — a mock expectation verified at
# teardown rather than inline, so minitest's own assertion counter never sees it.
# It is still an assertion of the test's intent, and the trails ports spell it as
# an explicit `expect(spy).toHaveBeenCalledWith(...)`, so we count it here to keep
# the two sides' assertion COUNTS in step. Both sides' kind tokens stay unmapped
# in assertion-kinds.ts (see `expects-canonical-kind-enrollment`): mapping
# `toHaveBeenCalled*` onto a canonical kind surfaces ~97 pre-existing port
# divergences across activerecord/activesupport and is its own burndown.
# `stubs` is NOT an expectation — it only installs a return value — and stays
# uncounted. RSpec's `expect_any_instance_of(K).to receive` is the
# `expect(obj).to receive` expectation set on every instance of `K`, so it
# counts as one too, and so does its older spelling `obj.should_receive`;
# `allow_any_instance_of` only stubs, and does not.
def assertion_method?(name)
  return false if name.nil? || LIBRARY_GUARD_METHODS.include?(name)
  name == "expect" || name == "expects" || name == "expect_any_instance_of" ||
    name == "should_receive" || name == "should_not_receive" ||
    name.match?(/\A(assert|refute)(_|\z)/) ||
    (name.match?(/\A(must|wont)_/) && !name.end_with?("?"))
end

# Depth cap for recursive helper expansion (see count_assertions). The twin of
# TS MAX_HELPER_DEPTH (extract-ts-core.ts). Deep enough for real helper chains
# (`do_dump_index_tests_for_schema` → `do_dump_index_assertions_for_one_index`)
# without runaway recursion; the per-path `visiting` list already breaks cycles.
MAX_HELPER_DEPTH = 5

# ---- Test gating (adapter / feature conditionals) ----
#
# Mirrors packages/app-parity/lib/test-compare/gates.ts. We derive, per test, the static
# answer to "under which adapters / DB features does Rails run this?" from
# three sources: the adapters/<db>/ directory, `if/unless current_adapter?`
# wrapping, and in-body `skip "..." (if|unless) <pred>` guards.

ALL_ADAPTERS = %w[mysql postgresql sqlite].freeze

# Ruby `current_adapter?(:Sym)` argument → normalized adapter family.
ADAPTER_SYMBOL_MAP = {
  "PostgreSQLAdapter" => "postgresql",
  "PostgreSQL" => "postgresql",
  "Mysql2Adapter" => "mysql",
  "Mysql2" => "mysql",
  # Trilogy is a distinct MySQL DRIVER, not a member of trails' adapter set —
  # trails' mysql family runs the mysql2 driver, so `current_adapter?(:Trilogy*)`
  # is statically false here. Mapped to a pseudo family (not in ALL_ADAPTERS)
  # that gate_from_run_condition folds away, so `unless TrilogyAdapter` inside a
  # mysql-dir file no longer collapses to `mysql AND !mysql` = the empty set.
  "TrilogyAdapter" => "trilogy",
  "Trilogy" => "trilogy",
  "AbstractMysqlAdapter" => "mysql",
  "SQLite3Adapter" => "sqlite",
  "SQLite3" => "sqlite",
}.freeze

# A loop element written as a Symbol literal (`[:passthrough, :marshal_7_0]`).
# It still reads as its name everywhere a bound String does; only `inspect`
# answers differently, `:passthrough` rather than `"passthrough"`
# (activesupport/test/cache/serializer_with_fallback_test.rb:42-43).
class LoopSymbolName < String; end

# An Integer or Float loop member, held as its `to_s` and told from a String by `inspect`.
class LoopNumber < String
  def self.from_literal(node)
    new((node[0] == :@int ? Integer(node[1]) : Float(node[1])).to_s)
  end
end

LoopTestEncoding = Struct.new(:name) do
  def to_method
    name.downcase.gsub("-", "_")
  end
end

LOOP_OPAQUE_HASH = Object.new.freeze

LOOP_OPAQUE_CELL = Object.new.freeze
LOOP_FALSY = { "nil" => Object.new.freeze, "false" => Object.new.freeze }.freeze

def vendored_ruby_version
  EXTRACTION_CACHE.ref("ruby")&.delete_prefix("v")&.tr("_", ".") || RUBY_VERSION
end

def rails_release
  Gem::Version.new(EXTRACTION_CACHE.ref("rails").delete_prefix("v"))
end

def rack_release
  EXTRACTION_CACHE.ref("rack")&.delete_prefix("v")
end

class TestExtractor
  attr_reader :test_files, :unexpanded_loops

  def initialize
    @test_files = []
    # `describe :symbol, shared: true` bodies, keyed by symbol name, for
    # `it_behaves_like` to re-parent at its call site. Package-wide rather than
    # per-file: a shared body lives in a different file from its callers.
    @shared_examples = {}
    # `[...].each { define_method("test_...") }` loops whose cases can't be
    # expanded statically, as "file:line" — reported rather than dropped silently.
    @unexpanded_loops = []
    @line_offset = 0
  end

  def process_file(filepath, package_root)
    source = File.read(filepath)
    sexp = Ripper.sexp(source)
    return unless sexp

    rel_path = Pathname.new(filepath).relative_path_from(Pathname.new(package_root)).to_s

    @current_file = rel_path
    @current_filepath = filepath
    @describe_stack = []
    # Enclosing class/module names only (the describe_stack also carries block
    # descriptions) — the scope path helper resolution matches against.
    @class_stack = []
    @in_non_test_class = false
    @non_test_classes = []
    @block_depth = 0
    @test_cases = []
    @interpolated_names = {}.compare_by_identity
    @source_lines = source.lines
    @quote_styles = build_quote_styles(source)
    @spec_file = source.scrub.match?(/^\s*describe\b/)
    # RSpec's own expectation syntax, which Minitest::Spec does not have. RSpec
    # never runs a `def test_*`: in such a file it is a helper of the examples,
    # and `spec_helper.rb` holds helpers only.
    @rspec_file = File.basename(filepath) == "spec_helper.rb" ||
      (@spec_file && source.scrub.match?(/\bexpect\b.*\)\.(?:to|not_to|to_not)\b/))
    @probatio = source.scrub.match?(/^group\s.+\sdo$/)
    @gate_stack = []
    @file_adapter_gate = dir_adapter_gate(rel_path)
    # Modules that define `def test_*` (e.g. an `ActiveSupport::Concern` mixed
    # into a test case) are not test cases themselves — their tests run once per
    # including class, inheriting that class's gate. Collect them here keyed by
    # name; `@module_collect` is the live bucket while walking a module body.
    @modules = {}
    @module_collect = nil
    @module_includes = {}
    @module_def_gates = {}
    # Every class this file defines, in definition order, with the tests its own
    # body emitted, for `replay_inherited_tests`.
    @class_defs = []

    # Same-file non-assertion helper `def`s, keyed by name → list of definitions,
    # so a test that delegates its assertions to a helper (e.g. `test_copy_table`,
    # `do_dump_index_tests_for_schema`) folds the helper's asserts into its count.
    # The TS twin collects same-file functions (extract-ts-core.ts collectHelpers).
    # Pre-collected before walk() so a helper defined below its caller still
    # resolves. SCOPE-AWARE: each definition records its enclosing class/module
    # path and resolve_helper picks the innermost one visible from the call site,
    # so two same-named helpers in different classes no longer collide. The TS
    # twin resolves symmetrically, by innermost enclosing source range.
    @helper_defs = {}
    collect_helper_defs(sexp, [])

    # Same-file `CONST = [...]` array literals, so a loop whose receiver names a
    # constant (`CASES.each do |pattern, expected_tokens|`,
    # journey/route/definition/scanner_test.rb:70) resolves the same way an
    # inline array literal does.
    @const_arrays = {}
    @const_array_nodes = {}
    collect_const_arrays(sexp)
    required_relative_paths(sexp).each do |required|
      path = File.expand_path("#{required}.rb", File.dirname(filepath))
      next unless File.file?(path)
      required_sexp = Ripper.sexp(File.read(path))
      next unless required_sexp
      own = @const_arrays
      @const_arrays = {}
      collect_const_arrays(required_sexp)
      @const_arrays = @const_arrays.merge(own)
    end

    @loop_helpers = {}
    collect_loop_helpers(sexp)

    @module_defs = Set.new
    collect_module_defs(sexp, [])

    @module_includers = {}
    collect_module_includers(sexp, [])

    walk(sexp)

    replay_inherited_tests
    collect_lib_modules(filepath)
    collect_required_modules(sexp, filepath)
    collect_included_hook_modules(package_root)
    collect_lint_modules(package_root)
    flush_collected_modules

    return if @test_cases.empty?

    @test_cases.each do |tc|
      segments = tc[:ancestors] + [tc[:description]]
      next unless segments.any? { |name| @interpolated_names.key?(name) }
      tc[:pattern] = segments.map { |name| @interpolated_names.fetch(name, name) }
    end

    # Determine top-level class name from file path
    class_name = File.basename(rel_path, "_test.rb")
      .split("_")
      .map(&:capitalize)
      .join

    @test_files << {
      file: rel_path,
      className: class_name,
      testCases: @test_cases,
      testCount: @test_cases.length,
    }
  end

  private

  def walk(node)
    return unless node.is_a?(Array)

    case node[0]
    when :method_add_block
      process_method_add_block(node)
    when :command
      process_command(node)
    when :method_add_arg
      process_method_add_arg(node)
    when :def
      process_def(node)
    when :vcall, :var_ref
      process_visibility(node)
    when :sclass, :do_block, :brace_block
      prev_private = @in_private
      @in_private = false
      @block_depth += 1
      node.each { |child| walk(child) if child.is_a?(Array) }
      @block_depth -= 1
      @in_private = prev_private
    when :class
      process_class(node)
    when :module
      process_module(node)
    when :if, :unless, :if_mod, :unless_mod, :elsif
      process_conditional(node)
    when :program, :bodystmt, :body_stmt, :stmts_add, :stmts_new,
         :begin, :else,
         :rescue, :ensure, :while, :until, :case, :when
      node.each { |child| walk(child) if child.is_a?(Array) }
    else
      node.each { |child| walk(child) if child.is_a?(Array) }
    end
  end

  # Handle :method_add_block — wraps a command/fcall with a do_block/brace_block.
  # This is how `describe "foo" do ... end` is parsed: the :command is child [1]
  # and the :do_block with the body is child [2].
  def process_method_add_block(node)
    inner = node[1]
    block = node[2]

    # Check if inner is a command (describe/it/test)
    if inner.is_a?(Array) && inner[0] == :command
      cmd_name = ident_name(inner[1])
      case cmd_name
      when "describe", "context", "sub_test_case"
        desc = extract_first_string(inner[2])
        return if desc.nil? && collect_shared_example(inner[2], node)
        desc ||= const_name_from_args(inner[2]) unless @describe_stack.empty?
        if desc
          @describe_stack.push(desc)
          walk(block) if block.is_a?(Array)
          @describe_stack.pop
          return
        end
      when "shared_examples", "shared_examples_for"
        name = extract_first_string(inner[2])
        return define_shared_example(name, node) if name
      when "it", "specify"
        # Pass outer node so assertion extraction can walk the block body
        process_it(inner[2], node)
        return
      when "its"
        process_its(inner[2], node)
        return
      when "test"
        process_test_macro(inner[2], node)
        return
      end
    end

    if inner.is_a?(Array) && inner[0] == :command_call &&
        %w[shared_examples shared_examples_for].include?(ident_name(inner[3])) &&
        const_name_from_args(inner[1]) == "RSpec"
      name = extract_first_string(inner[4])
      return define_shared_example(name, node) if name
    end

    if inner.is_a?(Array) && inner[0] == :command_call &&
        ident_name(inner[3]) == "describe" && const_name_from_args(inner[1]) == "RSpec"
      desc = extract_first_string(inner[4])
      if desc
        @describe_stack.push(desc)
        walk(block) if block.is_a?(Array)
        @describe_stack.pop
        return
      end
    end

    # Check if inner is a method_add_arg (parenthesized form)
    if inner.is_a?(Array) && inner[0] == :method_add_arg
      if inner[1].is_a?(Array) && inner[1][0] == :fcall
        cmd_name = ident_name(inner[1][1])
        case cmd_name
        when "describe", "context", "sub_test_case"
          desc = extract_string_from_arg_paren(inner[2])
          if desc
            @describe_stack.push(desc)
            walk(block) if block.is_a?(Array)
            @describe_stack.pop
            return
          end
        when "it", "specify"
          # Pass inner for desc extraction, outer node includes block for assertions
          process_it_paren(inner, node)
          return
        when "its"
          process_its(inner[2], node)
          return
        when "test"
          process_test_macro_paren(inner, node)
          return
        end
      end
    end

    if @module_collect && inner.is_a?(Array) && inner[0] == :command_call &&
        ident_name(inner[3]) == "test"
      desc = extract_first_string(inner[4])
      if desc
        assertion_kinds, assertion_values = collect_assertion_kinds(node)
        @module_collect << {
          description: desc, line: extract_line(node), assertions: assertion_kinds.uniq,
          assertion_count: assertion_kinds.length, assertion_kinds: assertion_kinds,
          assertion_values: assertion_values,
          gates: @gate_stack.drop(@module_gate_base),
          body_gate: body_skip_gate(node)
        }
        return
      end
    end

    # A class-body `define_method("test_=~_operator_...") do ... end`, whose
    # literal name no `def` can spell (tzinfo's tc_country.rb:175-184).
    define_args =
      if inner.is_a?(Array) && inner[0] == :command && ident_name(inner[1]) == "define_method"
        inner[2]
      elsif inner.is_a?(Array) && inner[0] == :method_add_arg &&
            inner[1].is_a?(Array) && inner[1][0] == :fcall && ident_name(inner[1][1]) == "define_method"
        inner[2]
      end
    name_node = define_args && define_method_name_node(define_args)
    name = name_node && test_prefixed_name?(name_node) && interpolated_name(name_node, {})
    if name
      emit_define_method_case(name, node)
      return
    end

    # `[A, B].each do |klass| define_method("test_#{...}") do ... end end`.
    # Any iterator taking a block qualifies, not just `each` — the loop is only
    # claimed once its body is found to define test methods.
    iterator = inner if inner.is_a?(Array) && inner[0] == :call
    if inner.is_a?(Array) && inner[0] == :method_add_arg && inner[1].is_a?(Array) && inner[1][0] == :call
      iterator = inner[1]
    end
    if iterator
      return if process_define_method_loop(iterator, block, node, inner)
      return if process_class_eval_loop(iterator, block, node)
      return if process_test_macro_loop(iterator, block, node)
    end

    # Fallback: walk children
    node.each { |child| walk(child) if child.is_a?(Array) }
  end

  NON_TEST_SUPERCLASSES = %w[
    ActionController::Base
    ActionController::API
    ActionController::Metal
    ApplicationController
    ActionMailer::Base
  ].freeze

  def process_class(node)
    name = const_name(node[1])
    return unless name

    @describe_stack.push(name)
    @class_stack.push(name)
    # A class whose superclass is a controller or mailer base, or a class this
    # file already defined as one, is not a test case: Minitest never runs its
    # `def test_*`, which are actions (`LiveTestController#test_action`,
    # actionpack/test/controller/render_test.rb:980; `TestHelperMailer#test_parameter_args`,
    # actionmailer/test/test_helper_test.rb:27). Decided by the superclass
    # the file shows, never by the class name; a superclass named `*Controller`
    # is a controller too (`SessionsInheritedController <
    # Devise::SessionsController`, devise/test/controllers/inherited_controller_i18n_messages_test.rb:5).
    # `TestErrorsInController <
    # ActionDispatch::IntegrationTest` (dispatch/routing_test.rb) is a test case.
    superclass = const_name(node[2])
    prev_non_test = @in_non_test_class
    prev_private = @in_private
    @in_private = false
    @in_non_test_class = !superclass.nil? &&
      (NON_TEST_SUPERCLASSES.include?(superclass) || @non_test_classes.include?(superclass) ||
        superclass.end_with?("Controller"))
    @non_test_classes << name << name.split("::").last if @in_non_test_class
    # A class body always emits its `def test_*` directly (even a class nested
    # inside a module is a real test case), so suspend any module collection.
    prev = @module_collect
    @module_collect = nil
    class_def = { name: name, superclass: superclass, ancestors: @describe_stack.dup, tests: [] }
    @class_defs << class_def unless @in_non_test_class
    first = @test_cases.length
    walk_body(node[3] || node[2])
    class_def[:tests] = @test_cases[first..].select { |tc| tc[:ancestors] == class_def[:ancestors] }
    @module_collect = prev
    @in_non_test_class = prev_non_test
    @in_private = prev_private
    @class_stack.pop
    @describe_stack.pop
  end

  def process_visibility(node)
    ident = node[1]
    return unless ident.is_a?(Array) && ident[0] == :@ident
    case ident[1]
    when "private", "protected" then @in_private = true
    when "public" then @in_private = false
    end
  end

  # Minitest runs every `test_*` a test class answers, inherited ones included
  # (`Minitest::Runnable.methods_matching`), so `ForeignKeyChangeColumnWithPrefixTest
  # < ForeignKeyChangeColumnTest` (activerecord/test/cases/migration/foreign_key_test.rb:145)
  # runs its superclass's six tests under its own name. Each same-file
  # superclass's tests are replayed under the subclass, in definition order so a
  # superclass already holds what it inherited; a redefined test is not copied.
  # A reopened class (no `<`) is not a test superclass defined here.
  def replay_inherited_tests
    @class_defs.each do |class_def|
      superclass = class_def[:superclass]
      next unless superclass
      parent = @class_defs.take_while { |other| !other.equal?(class_def) }.reverse
        .find { |other| other[:superclass] && other[:name].split("::").last == superclass.split("::").last }
      next unless parent
      own = class_def[:tests].map { |tc| tc[:description] }
      inherited = parent[:tests].reject { |tc| own.include?(tc[:description]) }.map do |tc|
        tc.merge(
          path: (class_def[:ancestors] + [tc[:description]]).join(" > "),
          ancestors: class_def[:ancestors].dup,
        )
      end
      class_def[:tests] += inherited
      @test_cases.concat(inherited)
    end
  end

  # `module Foo ... end` — when its body defines `def test_*`, the module is a
  # mixin, not a test case. Stash those tests under the module name; they are
  # materialized (with the including class's gate) wherever the module is
  # `include`d. Non-test module bodies (nested classes, helpers) walk normally.
  def process_module(node)
    name = const_name(node[1])
    prev = @module_collect
    prev_base = @module_gate_base
    @module_collect = []
    @module_gate_base = @gate_stack.length
    prev_private = @in_private
    @in_private = false
    @class_stack.push(name) if name
    walk_body(node[2])
    @class_stack.pop if name
    @in_private = prev_private
    collected = @module_collect
    @module_collect = prev
    @module_gate_base = prev_base
    if name && !collected.empty?
      @modules[name] = (@modules[name] || []) + collected
      # Remember the gate in force at the definition site, used as a fallback for
      # a module that is never `include`d in this file (mixed in from elsewhere,
      # or defined under an `if supports_X?` it textually sits inside) so it keeps
      # its definition-site gate rather than emitting ungated.
      @module_def_gates[name] ||= @gate_stack.dup
    end
  end

  # `include SomeModule` inside a class body — record the enclosing gate so the
  # module's tests inherit it when flushed. The tests are emitted once (bare),
  # which the comparator suffix-matches to the FIRST including class block, so
  # the FIRST include's gate wins. Crucially this means a module mixed into an
  # ungated class first (e.g. `TransactionCallbacksTests` into the unconditional
  # `TransactionTest`) stays ungated even if a later include is gated — those
  # tests really do run on every adapter.
  def process_include(args, node)
    name = const_name_from_args(args)
    return unless name
    @module_includes[name] ||= @gate_stack.dup
  end

  LIB_TEST_MODULES = %w[ActiveModel::Lint::Tests I18n::Tests::Basics I18n::Tests::Defaults I18n::Tests::Interpolation I18n::Tests::Link I18n::Tests::Lookup I18n::Tests::Pluralization I18n::Tests::Procs I18n::Tests::Localization::Date I18n::Tests::Localization::DateTime I18n::Tests::Localization::Time I18n::Tests::Localization::Procs Flipper::Test::SharedAdapterTests].freeze

  # A `LIB_TEST_MODULES` file that is not the module's underscored name.
  LIB_TEST_MODULE_PATHS = { "Flipper::Test::SharedAdapterTests" => "flipper/test/shared_adapter_test" }.freeze

  def collect_lib_modules(filepath)
    @module_includes.keys.each do |name|
      next if @modules.key?(name) || !LIB_TEST_MODULES.include?(name)
      path = lib_module_path(name, filepath)
      sexp = path && Ripper.sexp(File.read(path))
      next unless sexp
      own = @modules
      @modules = {}
      walk(sexp)
      tests = @modules[name.split("::").last]
      @modules = own
      @modules[name] = tests if tests
    end
  end

  # A test module defined in a `require_relative`d sibling and `include`d here
  # (actioncable's `subscription_adapter/common.rb` and `channel_prefix.rb`):
  # Minitest runs its `test_*` once per including class, so each including file
  # owns the cases and its TS twin ports them. Enrolled by module name, as
  # `LIB_TEST_MODULES` is. activesupport's `ConnectionPoolBehavior` has no TS
  # twin yet and stays unenrolled.
  REQUIRED_TEST_MODULES = %w[CommonSubscriptionAdapterTest ChannelPrefixTest MessagePackSharedSerializerTests FileUpdateCheckerSharedTests CacheStoreBehavior CacheStoreVersionBehavior CacheStoreCoderBehavior CacheStoreCompressionBehavior CacheStoreFormatVersionBehavior CacheStoreSerializerBehavior CacheDeleteMatchedBehavior CacheIncrementDecrementBehavior CacheInstrumentationBehavior CacheLoggingBehavior ConnectionPoolBehavior EncodedKeyCacheBehavior FailureSafetyBehavior FailureRaisingBehavior LocalCacheBehavior].freeze

  def collect_required_modules(sexp, filepath)
    missing = @module_includes.keys.select do |name|
      !@modules.key?(name) && REQUIRED_TEST_MODULES.include?(name)
    end
    return if missing.empty?
    collect_required_modules_from(sexp, filepath, missing, {})
  end

  def collect_required_modules_from(sexp, filepath, missing, seen, nested = false)
    paths = if nested
      Array(sexp[1]).select { |stmt| stmt.is_a?(Array) && stmt[0] == :command }.flat_map { |stmt| required_relative_paths(stmt) }
    else
      required_relative_paths(sexp)
    end
    paths.each do |required|
      path = File.expand_path("#{required}.rb", File.dirname(filepath))
      next if seen[path]
      seen[path] = true
      required_sexp = File.file?(path) && Ripper.sexp(File.read(path))
      next unless required_sexp
      own = [@modules, @test_cases, @module_includes, @module_def_gates]
      @modules = {}
      @test_cases = []
      @module_includes = {}
      @module_def_gates = {}
      walk(required_sexp)
      found = @modules
      @modules, @test_cases, @module_includes, @module_def_gates = own
      missing.each { |name| @modules[name] ||= found[name] if found[name] }
      collect_required_modules_from(required_sexp, path, missing, seen, true)
    end
  end

  # A module whose `self.included` hook mixes its nested modules' `test "..."`
  # cases into the including class, in a file `helper.rb` loads by glob
  # (omniauth-facebook/test/support/shared_examples.rb:2-11). Minitest runs them in
  # that class, so the including file owns them. Module name to its file.
  INCLUDED_HOOK_TEST_MODULES = { "OAuth2StrategyTests" => "support/shared_examples.rb" }.freeze

  def collect_included_hook_modules(package_root)
    @module_includes.keys.each do |name|
      rel_path = INCLUDED_HOOK_TEST_MODULES[name]
      next if rel_path.nil? || @modules.key?(name)
      source = File.read(File.join(package_root, rel_path))
      own = @quote_styles
      @quote_styles = build_quote_styles(source)
      walk(Ripper.sexp(source))
      @quote_styles = own
    end
  end

  LINT_TEST_MODULES = %w[
    Arrays Authentication Bless BlockingCommands Hashes Himport HyperLogLog Json
    Lists Search Sets SortedSets Streams Strings ValueTypes VectorSets
  ].to_h { |name| ["Lint::#{name}", "lint/#{name.gsub(/([a-z])([A-Z])/, '\1_\2').downcase}.rb"] }.freeze

  def collect_lint_modules(package_root)
    @module_includes.keys.each do |name|
      rel_path = LINT_TEST_MODULES[name]
      path = rel_path && File.join(package_root, rel_path)
      next unless path && File.file?(path)
      overridden = @test_cases.map { |tc| tc[:description] }
      own = @modules
      @modules = {}
      walk(Ripper.sexp(File.read(path)))
      tests = @modules[name.split("::").last]
      @modules = own
      @modules[name] = tests.reject { |t| overridden.include?(t[:description]) } if tests
    end
  end

  def lib_module_path(name, filepath)
    segments = LIB_TEST_MODULE_PATHS[name]&.split("/") || name.split("::").map { |s| s.gsub(/([a-z\d])([A-Z])/, '\1_\2').downcase }
    gem = File.dirname(filepath)
    gem = File.dirname(gem) until File.directory?(File.join(gem, "lib")) || gem == File.dirname(gem)
    until segments.empty?
      found = Dir.glob("#{File.join(File.dirname(gem), "*", "lib", *segments)}.rb").first
      return found if found
      segments.pop
    end
    nil
  end

  # Emit every collected mixin module's tests once (bare — no class ancestor, as
  # before), but stamped with the gate of the class(es) it is `include`d into.
  # A module mixed into a class under `if supports_views?` thus yields tests
  # gated `features:[views]`, matching the class's own `def test_*`.
  def flush_collected_modules
    @modules.each do |name, tests|
      gate_stack = @module_includes[name] || @module_def_gates[name] || []
      saved = @gate_stack
      tests.each do |t|
        @gate_stack = gate_stack + t[:gates]
        @test_cases << materialize_module_test(t)
      end
      @gate_stack = saved
    end
  end

  # ruby/spec writes a reusable body as `describe :symbol, shared: true do ... end`
  # (`core/string/shared/succ.rb:2`) and a caller mounts it with
  # `it_behaves_like :symbol, :method` (`core/string/next_spec.rb:6`), which at
  # runtime re-parents the body's examples under the CALLING file's describe.
  # The name is a Symbol, not a String, so `extract_first_string` returns nil and
  # the body would otherwise emit as unparented, effectively-anonymous tests.
  #
  # So a shared definition is COLLECTED, never emitted where it is defined, and
  # `materialize_shared_example` re-parents it at each call site — the cross-file
  # twin of process_module/flush_collected_modules. The registry is a package-wide
  # accessor because the definition lives in a different FILE from its callers.
  def collect_shared_example(args, node)
    name = shared_example_name(args)
    name ? define_shared_example(name, node) : false
  end

  def define_shared_example(name, node)
    saved_cases = @test_cases
    saved_stack = @describe_stack
    @test_cases = []
    @describe_stack = []
    walk_block_body(node)
    @shared_examples[name] = @test_cases
    @test_cases = saved_cases
    @describe_stack = saved_stack
    true
  end

  # `line` is re-stamped to the `it_behaves_like` call site, NOT left at the
  # shared body's own line: the manifest files this case under the CALLING file
  # (`process_file` groups by the file being walked, and rails-find/core.ts:131
  # pairs that path with this line), so the body's line would point past EOF of
  # an 8-line shell. The call site is a real line in that file and names the
  # shared body, which is the one hop a reader wants.
  def materialize_shared_example(args, node)
    name = [first_symbol_name(args), extract_first_string(args)].find { |n| @shared_examples.key?(n) }
    return unless name
    line = extract_line(node)
    @shared_examples[name].each do |t|
      ancestors = @describe_stack + t[:ancestors]
      @test_cases << t.merge(
        path: (ancestors + [t[:description]]).join(" > "),
        ancestors: ancestors,
        file: @current_file,
        line: line,
        shared: true,
      )
    end
  end

  # A describe whose first argument is a Symbol and whose args carry a `shared:`
  # keyword — the shape ruby/spec uses and the only one treated as a definition.
  def shared_example_name(args)
    return nil unless args.is_a?(Array)
    return nil unless has_shared_kwarg?(args)
    first_symbol_name(args)
  end

  def has_shared_kwarg?(node)
    return false unless node.is_a?(Array)
    return true if node[0] == :@label && node[1] == "shared:"
    node.any? { |child| child.is_a?(Array) && has_shared_kwarg?(child) }
  end

  def first_symbol_name(node)
    return nil unless node.is_a?(Array)
    if node[0] == :symbol_literal
      inner = node[1]
      return ident_name(inner[1]) if inner.is_a?(Array) && inner[0] == :symbol
    end
    node.each do |child|
      next unless child.is_a?(Array)
      found = first_symbol_name(child)
      return found if found
    end
    nil
  end

  def materialize_module_test(t)
    path = (@describe_stack + [t[:description]]).join(" > ")
    add_gate({
      path: path,
      description: t[:description],
      ancestors: @describe_stack.dup,
      file: @current_file,
      line: t[:line],
      style: "def_test",
      assertions: t[:assertions],
      assertionCount: t[:assertion_count],
      assertionKinds: t[:assertion_kinds],
      assertionValues: t[:assertion_values],
    }, nil, body_gate: t[:body_gate])
  end

  def process_command(node)
    cmd_name = ident_name(node[1])
    args = node[2]

    case cmd_name
    when "describe", "context", "sub_test_case"
      process_describe(args, node)
    when "it_behaves_like", "it_should_behave_like", "include_examples"
      materialize_shared_example(args, node)
    when "it", "specify"
      process_it(args, node)
    when "test"
      process_test_macro(args, node)
    when "include"
      process_include(args, node)
    when "prepend"
      process_include(args, node) if LIB_TEST_MODULES.include?(const_name_from_args(args))
    end
  end

  def process_method_add_arg(node)
    # Handle describe("...") { } and it("...") { } with parenthesized args
    if node[1].is_a?(Array) && node[1][0] == :fcall
      cmd_name = ident_name(node[1][1])
      case cmd_name
      when "describe", "context", "sub_test_case"
        process_describe_paren(node)
      when "it", "specify"
        process_it_paren(node)
      when "test"
        process_test_macro_paren(node)
      end
    else
      walk(node[1]) if node[1].is_a?(Array)
      walk(node[2]) if node[2].is_a?(Array)
    end
  end

  def process_describe(args, node)
    desc = extract_first_string(args)
    return if desc.nil? && collect_shared_example(args, node)
    return unless desc

    line = extract_line(node)
    @describe_stack.push(desc)

    # Walk the block body
    walk_block_body(node)

    @describe_stack.pop
  end

  def process_describe_paren(node)
    desc = extract_string_from_arg_paren(node[2])
    return unless desc

    line = extract_line(node)
    @describe_stack.push(desc)

    # Walk the block body — look for do_block or brace_block in the outer structure
    walk_children(node)

    @describe_stack.pop
  end

  def process_it(args, node)
    desc = extract_first_string(args)
    return unless desc

    line = extract_line(node)
    assertion_kinds, assertion_values = collect_assertion_kinds(node)

    path = (@describe_stack + [desc]).join(" > ")

    @test_cases << add_gate({
      path: path,
      description: desc,
      ancestors: @describe_stack.dup,
      file: @current_file,
      line: line,
      style: "it",
      assertions: assertion_kinds.uniq,
      assertionCount: assertion_kinds.length,
      assertionKinds: assertion_kinds,
      assertionValues: assertion_values,
    }, node)
  end

  def process_it_paren(node, outer_node = nil)
    desc = extract_string_from_arg_paren(node[2])
    desc ||= generated_description(outer_node) if outer_node
    return unless desc

    line = extract_line(node)
    body_node = outer_node || node
    assertion_kinds, assertion_values = collect_assertion_kinds(body_node)

    path = (@describe_stack + [desc]).join(" > ")

    @test_cases << add_gate({
      path: path,
      description: desc,
      ancestors: @describe_stack.dup,
      file: @current_file,
      line: line,
      style: "it",
      assertions: assertion_kinds.uniq,
      assertionCount: assertion_kinds.length,
      assertionKinds: assertion_kinds,
      assertionValues: assertion_values,
    }, body_node)
  end

  def process_its(args, node)
    attribute = its_attribute(args)
    return unless attribute

    @describe_stack.push(attribute)
    process_it_paren([:method_add_arg, node[1], nil], node)
    @describe_stack.pop
  end

  def its_attribute(args)
    attribute = (positional_args(args) || []).first
    return nil unless attribute.is_a?(Array)
    if attribute[0] == :array
      elements = (attribute[1] || []).map { |element| its_array_element(element) }
      return elements.any?(&:nil?) ? nil : "[#{elements.join(", ")}]"
    end

    extract_symbol_args(attribute).first || extract_string_from_arg_paren(attribute)
  end

  def its_array_element(node)
    return node[1][1] if node[0] == :var_ref && node[1][0] == :@kw

    value = array_element_value(node)
    value.is_a?(String) ? inspect_loop_value(value) : nil
  end

  def inspect_loop_value(value)
    case value
    when LoopNumber then String.new(value)
    when LoopSymbolName then value.to_sym.inspect
    else String.new(value).inspect
    end
  end

  # A description-less RSpec example (`it { is_expected.to eq "x" }`,
  # `it { should eq "x" }`, `it { locale_file.should eq "x" }`) is named by
  # RSpec from its matcher, `is expected to eq "x"`
  # (rspec-core `RSpec::Matchers.generated_description`). The stand-in spells
  # the matcher as its source text, which is what that description renders for
  # a literal argument; nil when the body is not a single expectation.
  def generated_description(node)
    block = node[2]
    return nil unless block.is_a?(Array) && %i[brace_block do_block].include?(block[0])
    stmts = block[0] == :do_block ? block[2] && block[2][1] : block[2]
    return nil unless stmts.is_a?(Array) && stmts.length == 1
    stmt = stmts[0]
    return nil unless stmt.is_a?(Array)
    return expect_description(stmt) if stmt[0] == :command_call && expect_receiver?(stmt[1])
    verb, args = undescribed_expectation(stmt)
    matcher = args && (positional_args(args) || args).first
    text = matcher && source_from(matcher)
    text && "is expected #{verb} #{text}"
  end

  IMPLICIT_SUBJECT_VERBS = { "should" => "to", "should_not" => "not to" }.freeze
  IS_EXPECTED_VERBS = { "to" => "to", "not_to" => "not to", "to_not" => "not to" }.freeze

  # The verb and matcher arguments of `should m`, `x.should m` and `is_expected.to m`.
  def undescribed_expectation(stmt)
    case stmt[0]
    when :command
      verb = IMPLICIT_SUBJECT_VERBS[ident_name(stmt[1])]
      verb && [verb, stmt[2]]
    when :command_call
      recv = stmt[1]
      is_expected = recv.is_a?(Array) && recv[0] == :vcall && ident_name(recv[1]) == "is_expected"
      verb = (is_expected ? IS_EXPECTED_VERBS : IMPLICIT_SUBJECT_VERBS)[ident_name(stmt[3])]
      verb && [verb, stmt[4]]
    end
  end

  # A one-line block's source from `node` to the block's end, with the lines a
  # trailing `.` chains onto it.
  def source_from(node)
    line, col = first_token_pos(node)
    source = line && @source_lines[line - 1]
    return nil unless source
    source = source.byteslice(col..).rstrip
    while source.end_with?(".") && (chained = @source_lines[line])
      source += chained.strip
      line += 1
    end
    source.sub(/\s*\}\z/, "")
  end

  def first_token_pos(node)
    return nil unless node.is_a?(Array)
    return node[2] if node[0].is_a?(Symbol) && node[0].start_with?("@")
    node.each do |child|
      pos = first_token_pos(child)
      return pos if pos
    end
    nil
  end

  # `it { expect(subject.added).to eq({}) }` renders as `is expected to eq {}`
  # in RSpec, which repeats inside one context, so the example is named by its
  # statement's source text instead: `expect(subject.added).to eq({})`.
  def expect_receiver?(recv)
    recv.is_a?(Array) && recv[0] == :method_add_arg && recv[1].is_a?(Array) &&
      recv[1][0] == :fcall && ident_name(recv[1][1]) == "expect"
  end

  def expect_description(stmt)
    return nil unless %w[to not_to to_not].include?(ident_name(stmt[3]))
    return nil unless stmt[4].is_a?(Array)
    line, col = stmt[1][1][1][2]
    source = @source_lines[line - 1]
    return nil unless source
    source[col..].rstrip.sub(/\s*\}\z/, "")
  end

  def process_test_macro(args, node)
    desc = extract_first_string(args)
    return unless desc

    line = extract_line(node)
    assertion_kinds, assertion_values = collect_assertion_kinds(node)

    if @module_collect && REQUIRED_TEST_MODULES.include?(@class_stack.last)
      @module_collect << {
        description: desc, line: line, assertions: assertion_kinds.uniq,
        assertion_count: assertion_kinds.length, assertion_kinds: assertion_kinds,
        assertion_values: assertion_values,
        gates: @gate_stack.drop(@module_gate_base),
        body_gate: body_skip_gate(node)
      }
      return
    end

    path = (@describe_stack + [desc]).join(" > ")

    @test_cases << add_gate({
      path: path,
      description: desc,
      ancestors: @describe_stack.dup,
      file: @current_file,
      line: line,
      style: "test",
      assertions: assertion_kinds.uniq,
      assertionCount: assertion_kinds.length,
      assertionKinds: assertion_kinds,
      assertionValues: assertion_values,
    }, node)
  end

  def process_test_macro_paren(node, outer_node = nil)
    desc = extract_string_from_arg_paren(node[2])
    return unless desc

    line = extract_line(node)
    body_node = outer_node || node
    assertion_kinds, assertion_values = collect_assertion_kinds(body_node)

    path = (@describe_stack + [desc]).join(" > ")

    @test_cases << add_gate({
      path: path,
      description: desc,
      ancestors: @describe_stack.dup,
      file: @current_file,
      line: line,
      style: "test",
      assertions: assertion_kinds.uniq,
      assertionCount: assertion_kinds.length,
      assertionKinds: assertion_kinds,
      assertionValues: assertion_values,
    }, body_node)
  end

  def process_def(node)
    name_node = node[1]
    name = ident_name(name_node)
    return unless name
    return unless name.start_with?("test_")
    return if @in_non_test_class
    return if @in_private
    return if @spec_file && @class_stack.empty? && @block_depth.zero?
    return if @rspec_file
    # Minitest invokes test methods with no arguments, so a `def test_*` that
    # declares a *required* parameter (e.g. the private helper
    # `test_lock_free(lock_name)`) can never be run as a test — skip it so it
    # doesn't register as a phantom missing test. Methods callable with zero
    # args (only-default positionals, *rest, keyword-with-default, &block) are
    # still real tests — e.g. `test_copy_table(from = "customers")` — and are
    # kept.
    return if def_has_required_params?(node[2])

    # Convert test_foo_bar to "foo bar"
    desc = name.sub(/^test_/, "").tr("_", " ")
    line = extract_line(node)
    assertion_kinds, assertion_values = collect_assertion_kinds(node)

    # Inside a mixin module body: stash, don't emit. Materialized at end of file
    # by flush_collected_modules, with the include-site gate from process_include.
    if @module_collect
      # Capture the in-body `skip … if/unless` gate now — the raw sexp isn't
      # retained past collection, so it can't be recomputed at materialization.
      @module_collect << {
        description: desc, line: line, assertions: assertion_kinds.uniq,
        assertion_count: assertion_kinds.length, assertion_kinds: assertion_kinds,
        assertion_values: assertion_values,
        gates: @gate_stack.drop(@module_gate_base),
        body_gate: body_skip_gate(node)
      }
      return
    end

    path = (@describe_stack + [desc]).join(" > ")

    @test_cases << add_gate({
      path: path,
      description: desc,
      ancestors: @describe_stack.dup,
      file: @current_file,
      line: line,
      style: "def_test",
      assertions: assertion_kinds.uniq,
      assertionCount: assertion_kinds.length,
      assertionKinds: assertion_kinds,
      assertionValues: assertion_values,
    }, node)
  end

  # ---- define_method loops ----

  # Rails generates whole families of test methods from a literal array:
  #
  #   [Nodes::Sum, Nodes::Exists].each do |klass|
  #     define_method("test_#{klass.name.gsub('::', '_')}") { ... }
  #   end
  #
  # (arel's visitors/dot_test.rb:18-30, :39-55, :58-81, :84-93). Ripper sees no
  # `def test_*`, so without expanding the loop the file scores against a TS twin
  # that is missing two thirds of its cases. Expand statically when the receiver
  # is a literal array and the generated name resolves; report the loop
  # otherwise. Returns true when the node was handled.
  def process_define_method_loop(call, block, node, inner = nil)
    return false unless block.is_a?(Array) && %i[do_block brace_block].include?(block[0])

    defines = []
    collect_define_methods(block[2], defines)
    # A loop generating ordinary helpers (`define_method "fail_#{i}"` at
    # actionpack/test/controller/filters_test.rb:53-57) defines no cases, so it
    # is neither expanded nor reported.
    defines.select! { |name_node, _| test_prefixed_name?(name_node) }
    return false if defines.empty?

    # Past this point the loop generates methods, so it is ours to account for
    # whatever its receiver is: a receiver that isn't a literal array or hash (a
    # call chain at inflector_test.rb:68) is reported, not dropped.
    vars = block_var_names(block[1])
    @define_method_loop = true
    elements = ident_name(call[3]) == "upto" ? upto_elements(call[1], inner) : loop_elements(call[1])
    if vars.nil? || elements.nil?
      report_unexpanded_loop(node)
      return true
    end
    elements = elements.each_with_index.map { |value, index| [value, index.to_s] } if ident_name(call[3]) == "each_with_index"

    defines.each do |name_node, define_node, nested, guards|
      names = elements.flat_map do |value|
        bindings = loop_bindings(vars, value)
        next [nil] if bindings.nil?
        nested_bindings(bindings, nested).flat_map do |bound|
          next [nil] if bound.nil?
          taken = guards_taken?(guards, bound)
          next [nil] if taken.nil?
          taken ? [interpolated_name(name_node, bound)] : []
        end
      end
      if names.any?(&:nil?)
        report_unexpanded_loop(node)
        next
      end
      names.each do |name|
        next unless name.start_with?("test_")
        emit_define_method_case(name, define_node)
      end
    end
    true
  ensure
    @define_method_loop = false
  end

  # ---- class_eval heredoc loops ----

  # Rails also generates families by evaluating a heredoc per element:
  #
  #   %w( references includes ).each do |method|
  #     class_eval <<~RUBY
  #       def test_no_arguments_to_#{method}_raise_errors
  #
  # (activerecord/test/cases/relations_test.rb:562-570,
  # activesupport/test/inflector_test.rb:477-484). The heredoc is a string to
  # Ripper, so each element's source is interpolated and parsed on its own, and
  # the `def test_*` it holds are extracted as ordinary methods. Returns true
  # when the node was handled.
  def process_class_eval_loop(call, block, node)
    return false unless block.is_a?(Array) && %i[do_block brace_block].include?(block[0])

    heredocs = []
    collect_class_evals(block[2], heredocs)
    heredocs.select! { |heredoc| heredoc.flatten.any? { |leaf| leaf.is_a?(String) && leaf.match?(/\bdef test_/) } }
    return false if heredocs.empty?

    vars = block_var_names(block[1])
    elements = loop_elements(call[1])
    if vars.nil? || elements.nil?
      report_unexpanded_loop(node)
      return true
    end

    heredocs.each do |heredoc|
      sexps = elements.map do |value|
        bindings = loop_bindings(vars, value)
        source = bindings && interpolated_name(heredoc, bindings)
        source && Ripper.sexp(source.gsub('\\"', '"'))
      end
      if sexps.any?(&:nil?)
        report_unexpanded_loop(node)
        next
      end
      begin
        @line_offset = extract_line(heredoc) - 1
        sexps.each { |sexp| walk(sexp) }
      ensure
        @line_offset = 0
      end
    end
    true
  end

  # Every `class_eval <<~RUBY` / `class_eval(<<-RUBY, __FILE__, __LINE__ + 1)`
  # in a block body, as the heredoc's string_literal node.
  def collect_class_evals(node, out)
    return unless node.is_a?(Array)

    args =
      if node[0] == :command && ident_name(node[1]) == "class_eval"
        node[2]
      elsif node[0] == :method_add_arg && node[1].is_a?(Array) && node[1][0] == :fcall &&
            ident_name(node[1][1]) == "class_eval"
        node[2]
      end
    if args
      heredoc = string_literal_node(args)
      out << heredoc if heredoc
      return
    end

    node.each { |child| collect_class_evals(child, out) if child.is_a?(Array) }
  end

  # Rails also generates whole families from a literal table with the `test`
  # macro rather than `define_method`:
  #
  #   CASES.each do |pattern, expected_tokens|
  #     test "Scanning `#{pattern}`" do
  #
  # (journey/route/definition/scanner_test.rb:70-75, 25 entries). Without
  # expanding the loop the interpolation collapses to its literal prefix and the
  # whole family scores as ONE Rails test against a TS twin that ports every
  # entry. Expand statically when the receiver resolves to a literal array and
  # every generated description resolves; otherwise return false so the caller's
  # fallback walk keeps the previous single-row behaviour. Returns true when the
  # node was handled.
  def process_test_macro_loop(call, block, node)
    return false unless block.is_a?(Array) && %i[do_block brace_block].include?(block[0])

    macros = []
    collect_test_macros(block[2], macros)
    return false if macros.empty? || macros.include?(:group)

    vars = block_var_names(block[1])
    elements = loop_elements(call[1])
    return false if vars.nil? || elements.nil?

    expanded = []
    macros.each do |name_node, macro_node, style|
      elements.each do |value|
        bindings = loop_bindings(vars, value)
        return false if bindings.nil?
        desc = interpolated_name(name_node, bindings)
        return false if desc.nil?
        expanded << [desc, macro_node, style]
      end
    end

    expanded.each { |desc, macro_node, style| emit_test_macro_case(desc, macro_node, style) }
    true
  end

  # Every `test(<name>) do ... end`, and RSpec's `it` / `specify`, in a block
  # body, as [name-argument string_literal node, method_add_block node, style].
  TEST_MACRO_STYLES = { "test" => "test", "it" => "it", "specify" => "it" }.freeze

  def collect_test_macros(node, out)
    return unless node.is_a?(Array)

    if node[0] == :method_add_block
      inner = node[1]
      name, args =
        if inner.is_a?(Array) && inner[0] == :command
          [ident_name(inner[1]), inner[2]]
        elsif inner.is_a?(Array) && inner[0] == :method_add_arg &&
              inner[1].is_a?(Array) && inner[1][0] == :fcall
          [ident_name(inner[1][1]), inner[2]]
        end
      return out << :group if %w[describe context sub_test_case].include?(name)
      style = TEST_MACRO_STYLES[name]
      style = nil if style == "it" && @current_file.end_with?("_test.rb")
      if style && args
        name_node = string_literal_node(args)
        if name_node
          out << [name_node, node, style]
          return
        end
      end
    end

    node.each { |child| collect_test_macros(child, out) if child.is_a?(Array) }
  end

  # The first `:string_literal` node under an argument list, which is what the
  # `test` macro takes and what `interpolated_name` walks.
  def string_literal_node(args)
    return nil unless args.is_a?(Array)
    return args if args[0] == :string_literal
    return args if args[0] == :string_concat
    return args if args[0] == :binary && args[2] == :+ && string_literal_node(args[1])

    args.each do |child|
      next unless child.is_a?(Array)
      found = string_literal_node(child)
      return found if found
    end
    nil
  end

  # The values a loop iterates: an inline array literal, an inline hash literal
  # (Ruby yields each pair as a two-element array, which the destructuring
  # `loop_bindings` binds exactly as it binds an array-of-rows row), or a
  # same-file `CONST = [...]` the receiver names.
  def loop_elements(receiver)
    return nil unless receiver.is_a?(Array)
    return array_literal_values(receiver[1]) if receiver[0] == :array
    return hash_literal_pairs(receiver) if %i[hash bare_assoc_hash].include?(receiver[0])
    return test_encodings_values(receiver) || zip_literal_pairs(receiver) if receiver[0] == :method_add_arg

    path = const_path(receiver)
    return nil unless path && path[:segments].length == 1
    name = path[:segments].first
    return array_literal_values(@const_array_nodes[name]) if @const_arrays[name].nil? && @define_method_loop && @const_array_nodes.key?(name)
    @const_arrays[name]
  end

  def nested_loop_elements(receiver, bindings)
    if receiver.is_a?(Array) && %i[var_ref vcall].include?(receiver[0]) && bindings.key?(ident_name(receiver[1]))
      bound = bindings[ident_name(receiver[1])]
      return bound.is_a?(Array) ? bound : nil
    end
    if receiver.is_a?(Array) && receiver[0] == :paren && receiver[1].is_a?(Array) && receiver[1].length == 1
      range = receiver[1][0]
      if range.is_a?(Array) && %i[dot2 dot3].include?(range[0]) && [range[1], range[2]].all? { |bound| bound.is_a?(Array) && bound[0] == :@int }
        last = Integer(range[2][1])
        last -= 1 if range[0] == :dot3
        return (Integer(range[1][1])..last).map(&:to_s)
      end
    end
    loop_elements(receiver)
  end

  def collect_loop_helpers(node)
    return unless node.is_a?(Array)

    if node[0] == :def
      name = ident_name(node[1])
      params = node[2].is_a?(Array) && node[2][0] == :paren ? node[2][1] : node[2]
      required = params.is_a?(Array) && params[0] == :params ? params[1] : nil
      body = node[3].is_a?(Array) && node[3][0] == :bodystmt ? node[3][1] : nil
      names = required.is_a?(Array) ? required.map { |param| ident_name(param) } : nil
      if name && names && names.none?(&:nil?) && params[2..].all? { |rest| rest.nil? || rest == [] } &&
         body.is_a?(Array) && body.length == 1
        @loop_helpers[name] = [names, body[0]]
      end
    end

    node.each { |child| collect_loop_helpers(child) if child.is_a?(Array) }
  end

  def upto_elements(from, inner)
    return nil unless from.is_a?(Array) && from[0] == :@int
    return nil unless inner.is_a?(Array) && inner[0] == :method_add_arg
    args = positional_args(inner[2])
    return nil unless args && args.length == 1 && args[0].is_a?(Array) && args[0][0] == :@int
    (Integer(from[1])..Integer(args[0][1])).map(&:to_s)
  end

  def test_encodings_values(receiver)
    call = receiver[1]
    return nil unless call.is_a?(Array) && call[0] == :fcall && ident_name(call[1]) == "test_encodings"
    args = positional_args(receiver[2])
    names = args && args.map { |arg| extract_string_content(arg) }
    return nil if names.nil? || names.any?(&:nil?)
    names.map { |name| LoopTestEncoding.new(name) }
  end

  # `[a, b].zip([c, d])`: Array#zip pairs each element with the one at the same
  # index of the argument, nil past its end (`vendor/ruby/v3.3.11/array.c:4422`).
  def zip_literal_pairs(receiver)
    call = receiver[1]
    return nil unless call.is_a?(Array) && call[0] == :call && ident_name(call[3]) == "zip"
    return nil unless call[1].is_a?(Array) && call[1][0] == :array
    paren = receiver[2]
    return nil unless paren.is_a?(Array) && paren[0] == :arg_paren
    args = paren[1].is_a?(Array) && paren[1][0] == :args_add_block ? paren[1][1] : nil
    return nil unless args.is_a?(Array) && args.length == 1 && args[0].is_a?(Array) && args[0][0] == :array

    left = array_literal_values(call[1][1])
    right = array_literal_values(args[0][1])
    return nil if left.nil? || right.nil?
    left.each_with_index.map { |value, index| [value, right[index]] }
  end

  # Bind the block parameters to one element: a single parameter takes the whole
  # element, several destructure it, exactly as Ruby's block arity does.
  def loop_bindings(vars, value)
    return { vars.first => value } if vars.length == 1 && !vars.first.is_a?(Array)
    return loop_bindings(vars.first, value) if vars.length == 1
    return nil unless value.is_a?(Array) && value.length >= vars.length
    vars.each_with_index.reduce({}) do |bound, (var, index)|
      next bound.merge(var => value[index]) unless var.is_a?(Array)
      inner = loop_bindings(var, value[index])
      return nil if inner.nil?
      bound.merge(inner)
    end
  end

  def guards_taken?(guards, bindings)
    guards.each do |cond, polarity|
      value = eval_loop_condition(cond, bindings)
      return nil if value.nil?
      return false unless value == polarity
    end
    true
  end

  def eval_loop_cell_truthiness(node, bindings)
    name = ident_name(node[1])
    return nil unless bindings.key?(name)
    bound = bindings[name]
    return false if LOOP_FALSY.value?(bound)
    return true if bound.is_a?(String)
    nil
  end

  LOOP_KIND_OF_CLASSES = { "Array" => Array, "Hash" => Hash, "String" => String, "Symbol" => LoopSymbolName }.freeze

  def eval_loop_condition(node, bindings)
    return eval_loop_kind_of(node, bindings) if node.is_a?(Array) && node[0] == :method_add_arg
    return eval_loop_cell_truthiness(node, bindings) if @define_method_loop && node.is_a?(Array) && %i[var_ref vcall].include?(node[0])
    return nil unless node.is_a?(Array) && node[0] == :binary
    _, left, op, right = node
    if @define_method_loop && op == :== && left.is_a?(Array) && %i[var_ref vcall].include?(left[0]) &&
       right.is_a?(Array) && right[0] == :@int
      bound = bindings[ident_name(left[1])]
      return bound.is_a?(String) && bound.match?(/\A-?\d+\z/) ? Integer(bound) == Integer(right[1]) : nil
    end
    return nil unless left.is_a?(Array) && left[0] == :call && %w[length size].include?(ident_name(left[3]))
    receiver = left[1]
    return nil unless receiver.is_a?(Array) && %i[var_ref vcall].include?(receiver[0])
    bound = bindings[ident_name(receiver[1])]
    return nil unless bound.is_a?(Array) && right.is_a?(Array) && right[0] == :@int
    %i[> >= < <= ==].include?(op) ? bound.length.public_send(op, Integer(right[1])) : nil
  end

  def eval_loop_kind_of(node, bindings)
    call = node[1]
    return nil unless call.is_a?(Array) && call[0] == :call && %w[kind_of? is_a?].include?(ident_name(call[3]))
    receiver = call[1]
    return nil unless receiver.is_a?(Array) && %i[var_ref vcall].include?(receiver[0])
    args = positional_args(node[2])
    path = args && args.length == 1 ? const_path(args[0]) : nil
    klass = path && path[:segments].length == 1 ? LOOP_KIND_OF_CLASSES[path[:segments].first] : nil
    name = ident_name(receiver[1])
    return nil unless klass && bindings.key?(name)
    bound = bindings[name]
    klass == String ? bound.instance_of?(String) : bound.is_a?(klass)
  end

  # Collect every same-file `CONST = [...]`, name → the array's literal element
  # values (nil-valued when an element does not resolve, which `loop_elements`
  # then reports as unexpandable).
  def collect_const_arrays(node)
    return unless node.is_a?(Array)

    if node[0] == :assign
      target = node[1]
      value = node[2]
      name = target.is_a?(Array) && target[0] == :var_field ? const_name(target[1]) : nil
      if name && value.is_a?(Array) && value[0] == :array
        @const_array_nodes[name] ||= value[1]
        values = array_literal_values(value[1])
        @const_arrays[name] = values if values
      elsif name && value.is_a?(Array) && value[0] == :hash
        pairs = hash_literal_pairs(value)
        @const_arrays[name] = pairs if pairs
      end
    end

    node.each { |child| collect_const_arrays(child) if child.is_a?(Array) }
  end

  def required_relative_paths(node, out = [])
    return out unless node.is_a?(Array)

    if node[0] == :command && ident_name(node[1]) == "require_relative"
      args = node[2]
      args = args[1] if args.is_a?(Array) && args[0] == :args_add_block
      arg = args.is_a?(Array) ? args.first : nil
      path = arg.is_a?(Array) && arg[0] == :string_literal ? extract_string_content(arg) : nil
      out << path if path
    end

    node.each { |child| required_relative_paths(child, out) if child.is_a?(Array) }
    out
  end

  def emit_test_macro_case(desc, node, style = "test")
    line = extract_line(node)
    assertion_kinds, assertion_values = collect_assertion_kinds(node)

    if @module_collect
      @module_collect << {
        description: desc, line: line, assertions: assertion_kinds.uniq,
        assertion_count: assertion_kinds.length, assertion_kinds: assertion_kinds,
        assertion_values: assertion_values,
        gates: @gate_stack.drop(@module_gate_base),
        body_gate: body_skip_gate(node)
      }
      return
    end

    @test_cases << add_gate({
      path: (@describe_stack + [desc]).join(" > "),
      description: desc,
      ancestors: @describe_stack.dup,
      file: @current_file,
      line: line,
      style: style,
      assertions: assertion_kinds.uniq,
      assertionCount: assertion_kinds.length,
      assertionKinds: assertion_kinds,
      assertionValues: assertion_values,
    }, node)
  end

  # Every `define_method(<name>) do ... end` in a block body, as
  # [name-argument node, method_add_block node].
  def collect_define_methods(node, out, nested = [], guards = [])
    return unless node.is_a?(Array)

    if %i[if elsif].include?(node[0])
      cond = node[1]
      collect_define_methods(node[2], out, nested, guards + [[cond, true]])
      rest = node[3].is_a?(Array) && node[3][0] == :else ? node[3][1] : node[3]
      collect_define_methods(rest, out, nested, guards + [[cond, false]])
      return
    end

    if node[0] == :method_add_block
      inner = node[1]
      args =
        if inner.is_a?(Array) && inner[0] == :command && ident_name(inner[1]) == "define_method"
          inner[2]
        elsif inner.is_a?(Array) && inner[0] == :method_add_arg &&
              inner[1].is_a?(Array) && inner[1][0] == :fcall &&
              ident_name(inner[1][1]) == "define_method"
          inner[2]
        end
      if args
        name_node = define_method_name_node(args)
        out << [name_node, node, nested, guards] if name_node
        return
      end

      block = node[2]
      iterator = inner if inner.is_a?(Array) && inner[0] == :call
      if iterator && %w[each each_with_index].include?(ident_name(iterator[3])) &&
         block.is_a?(Array) && %i[do_block brace_block].include?(block[0])
        each_loop = [:each, block_var_names(block[1]), iterator[1], ident_name(iterator[3]) == "each_with_index"]
        collect_define_methods(block[2], out, nested + [each_loop], guards)
        return
      end
    end

    if node.all? { |child| child.is_a?(Array) }
      node.each do |child|
        collect_define_methods(child, out, nested, guards)
        target = child[0] == :assign && child[1].is_a?(Array) && child[1][0] == :var_field ? ident_name(child[1][1]) : nil
        nested += [[:assign, target, child[2]]] if target
      end
      return
    end

    node.each { |child| collect_define_methods(child, out, nested, guards) if child.is_a?(Array) }
  end

  def nested_bindings(bindings, nested)
    nested.reduce([bindings]) do |acc, (kind, vars, receiver, with_index)|
      if kind == :assign
        next acc.map do |outer|
          value = eval_loop_expr(receiver, outer)
          value.nil? ? outer.except(vars) : outer.merge(vars => value)
        end
      end
      return [nil] if vars.nil?
      acc.flat_map do |outer|
        elements = nested_loop_elements(receiver, outer)
        return [nil] if elements.nil?
        elements = elements.each_with_index.map { |value, index| [value, index.to_s] } if with_index
        elements.map do |value|
          inner = loop_bindings(vars, value)
          return [nil] if inner.nil?
          outer.merge(inner)
        end
      end
    end
  end

  # The first argument of `define_method`, which Rails spells either as a string
  # literal (`"test_#{k}"`) or a dynamic symbol (`:"test_to_regexp_#{path}"`).
  def define_method_name_node(args)
    return nil unless args.is_a?(Array)
    case args[0]
    when :string_literal, :dyna_symbol
      args
    else
      args.each do |child|
        next unless child.is_a?(Array)
        found = define_method_name_node(child)
        return found if found
      end
      nil
    end
  end

  # Whether a `define_method` name literal begins with a literal "test_".
  def test_prefixed_name?(name_node)
    content = name_node[1]
    return false unless content.is_a?(Array)
    first = content[0] == :string_content ? content[1] : content
    first.is_a?(Array) && first[0] == :@tstring_content && first[1].start_with?("test_")
  end

  # The single block parameter (`do |klass|`), or nil when the block takes none
  # or takes several — neither is expandable.
  def block_var_name(block_var)
    names = block_var_names(block_var)
    names && names.length == 1 ? names.first : nil
  end

  # Every required block parameter (`do |pattern, expected_tokens|`), or nil
  # when the block declares none — a loop with no parameter interpolates nothing.
  def block_var_names(block_var)
    return nil unless block_var.is_a?(Array) && block_var[0] == :block_var
    params = block_var[1]
    return nil unless params.is_a?(Array) && params[0] == :params
    required = params[1]
    return nil unless required.is_a?(Array) && !required.empty?
    # A nested destructuring parameter (`do |name, (request_path, expected)|` at
    # journey/router_test.rb:341) consumes a position without binding a name the
    # generated name can interpolate.
    names = required.map { |param| block_param_name(param) }
    names.any?(&:nil?) ? nil : names
  end

  def block_param_name(param)
    return ident_name(param) unless param.is_a?(Array) && param[0] == :mlhs
    names = param[1..].map { |inner| block_param_name(inner) }
    names.any?(&:nil?) ? nil : names
  end

  # The literal values of an array literal's elements, or nil if any element is
  # not a constant path, symbol or string.
  def array_literal_values(elements)
    return [] if elements.nil?
    return nil unless elements.is_a?(Array)

    values = elements.map { |element| array_element_value(element) }
    values.any?(&:nil?) ? nil : values
  end

  def array_element_value(node)
    return nil unless node.is_a?(Array)
    if node[0] == :var_ref && node[1].is_a?(Array) && node[1][0] == :@kw && LOOP_FALSY.key?(node[1][1])
      return LOOP_FALSY[node[1][1]]
    end
    return "true" if @define_method_loop && node[0] == :var_ref && node[1].is_a?(Array) && node[1][0] == :@kw && node[1][1] == "true"
    case node[0]
    when :var_ref, :const_ref, :const_path_ref, :top_const_ref, :@const
      path = const_path(node)
      path && qualified_const_name(path)
    when :symbol_literal
      symbol = node[1].is_a?(Array) && node[1][0] == :symbol ? node[1][1] : node[1]
      name = ident_name(symbol) || (symbol.is_a?(Array) && symbol[0] == :@op ? symbol[1] : nil)
      name && LoopSymbolName.new(name)
    when :dyna_symbol
      name = extract_string_content([:string_literal, node[1]])
      name && LoopSymbolName.new(name)
    when :string_literal
      content = extract_string_content(node)
      content && unescape_string_literal(content, double_quoted_literal?(node))
    when :@tstring_content
      # `%w(a b)` / `%i(a b)` elements, which Ripper emits bare.
      node[1]
    when :@int, :@float
      LoopNumber.from_literal(node)
    when :unary
      operand = node[2]
      @define_method_loop && node[1] == :-@ && operand.is_a?(Array) && %i[@int @float].include?(operand[0]) ? LoopNumber.new("-#{LoopNumber.from_literal(operand)}") : nil
    when :array
      # A table row (`["/", [:SLASH]]`) — resolved so a destructuring loop can
      return array_literal_values(node[1]) unless @define_method_loop
      return [] if node[1].nil?
      node[1].map { |cell| array_element_value(cell) || LOOP_OPAQUE_CELL }
    when :hash, :bare_assoc_hash
      # A hash VALUE (`{ controller: "content" }` at journey/router_test.rb:320)
      # resolves only when every key and value does, since the loop reads it
      # whole (`expected.keys`).
      pairs = hash_literal_pairs(node)
      return nil if pairs.nil?
      pairs.none? { |(key, value)| key.nil? || value.nil? } ? pairs.to_h : LOOP_OPAQUE_HASH
    end
  end

  # The literal key/value pairs of a hash literal, or nil when the node is not a
  # hash literal. A key or value that does not resolve is kept as nil rather
  # than failing the hash: `{ path => %r{...} }.each do
  # |path, expected|` (journey/path/pattern_test.rb:16) interpolates only the
  # key, and `interpolated_name` still returns nil — reporting the loop — for a
  # name that does read the unresolved binding.
  def hash_literal_pairs(node)
    return nil unless node.is_a?(Array)
    assocs =
      case node[0]
      when :hash
        inner = node[1]
        if inner.nil?
          []
        elsif inner.is_a?(Array) && inner[0] == :assoclist_from_args
          inner[1]
        end
      when :bare_assoc_hash
        node[1]
      end
    return nil unless assocs.is_a?(Array)

    pairs = assocs.map do |assoc|
      return nil unless assoc.is_a?(Array) && assoc[0] == :assoc_new
      [hash_key_value(assoc[1]), array_element_value(assoc[2])]
    end
    pairs
  end

  # A hash key: `controller:` is Ripper's `@label`, anything else resolves as an
  # array element does.
  def hash_key_value(node)
    return nil unless node.is_a?(Array)
    return node[1].sub(/:\z/, "") if node[0] == :@label
    array_element_value(node)
  end

  # `Module#name` (and `"#{klass}"`) is the constant's FULLY QUALIFIED name, not
  # the path the source wrote: inside `module Arel; module Visitors; class TestDot`,
  # `Nodes::Sum.name` is "Arel::Nodes::Sum", so dot_test.rb:18-30 generates
  # `test_Arel_Nodes_Sum`, not `test_Nodes_Sum`. Ruby's lookup walks the lexical
  # nesting innermost-first, which isn't decidable from the source, but every
  # constant Rails names this way lives directly under the gem's top-level module
  # — so qualify with the outermost enclosing namespace unless the path already
  # starts there. A rooted `::Foo` and a file with no namespace above the test
  # class are taken as written.
  def qualified_const_name(path)
    name = path[:segments].join("::")
    return name if path[:rooted] || @class_stack.length < 2

    outermost = @class_stack.first
    path[:segments].first == outermost ? name : "#{outermost}::#{name}"
  end

  # The name `define_method` (or the `test` macro) receives with the block
  # variables bound, or nil when a segment doesn't resolve statically.
  def interpolated_name(name_node, bindings)
    if name_node[0] == :binary
      return nil unless name_node[2] == :+
      left = interpolated_name(name_node[1], bindings)
      right = name_node[3][0] == :string_literal ? interpolated_name(name_node[3], bindings) : eval_loop_expr(name_node[3], bindings)
      return left && right ? left + right : nil
    end
    if name_node[0] == :string_concat
      left = interpolated_name(name_node[1], bindings)
      right = interpolated_name(name_node[2], bindings)
      return left && right ? left + right : nil
    end
    content = name_node[1]
    return nil unless content.is_a?(Array)
    parts = content[0] == :string_content ? content[1..] : [content]

    out = +""
    parts.each do |part|
      next unless part.is_a?(Array)
      case part[0]
      when :@tstring_content
        out << part[1]
      when :string_embexpr
        stmts = part[1]
        return nil unless stmts.is_a?(Array) && stmts.length == 1
        resolved = eval_loop_expr(stmts[0], bindings)
        return nil if resolved.nil?
        out << resolved
      else
        return nil
      end
    end
    out
  end

  # Evaluates the handful of expressions Rails interpolates into a generated test
  # name: the block variable itself, `.name` / `.to_s` / `.inspect` on it, `.gsub` with two
  # string literals (`klass.name.gsub('::', '_')`), `Regexp.escape` on a bound
  # string (`:"test_to_regexp_#{Regexp.escape(path)}"` at
  # journey/path/pattern_test.rb:28) and `.keys.map(&:to_s).join(<literal>)` on a
  # bound hash (`"test_recognize_#{expected.keys.map(&:to_s).join('_')}"` at
  # journey/router_test.rb:320).
  def eval_loop_expr(node, bindings)
    return nil unless node.is_a?(Array)
    case node[0]
    when :var_ref, :vcall
      bound = bindings[ident_name(node[1])]
      bound.is_a?(String) ? bound : nil
    when :string_literal
      interpolated_name(node, bindings)
    when :binary
      _, left, op, right = node
      if @define_method_loop && op == :+
        operands = [left, right].map do |operand|
          literal = operand.is_a?(Array) && operand[0] == :string_literal
          value = eval_loop_expr(operand, bindings)
          next nil if value.nil?
          next nil if !literal && value.match?(/\A[-+]?(0[xX]\h[\h_]*|0[bB][01_]+|0[oO]?[0-7_]+|\d[\d_]*(\.\d[\d_]*)?([eE][-+]?\d+)?)\z/)
          value
        end
        return operands.all? ? operands.join : nil
      end
      return nil unless op == :"||"
      if left.is_a?(Array) && %i[var_ref vcall].include?(left[0]) && LOOP_FALSY.value?(bindings[ident_name(left[1])])
        eval_loop_expr(right, bindings)
      else
        eval_loop_expr(left, bindings)
      end
    when :ifop
      taken = eval_loop_condition(node[1], bindings)
      return nil if taken.nil?
      eval_loop_expr(taken ? node[2] : node[3], bindings)
    when :call
      var = node[1]
      if var.is_a?(Array) && %i[var_ref vcall].include?(var[0]) && ident_name(node[3]) == "inspect"
        falsy = LOOP_FALSY.key(bindings[ident_name(var[1])])
        return falsy if falsy
      end
      if var.is_a?(Array) && %i[var_ref vcall].include?(var[0]) && ident_name(node[3]) == "to_method"
        bound = bindings[ident_name(var[1])]
        return bound.is_a?(LoopTestEncoding) ? bound.to_method : nil
      end
      receiver = eval_loop_expr(node[1], bindings)
      return nil if receiver.nil?
      case ident_name(node[3])
      when "name", "to_s", "to_sym" then receiver
      when "downcase" then @define_method_loop ? receiver.downcase : nil
      when "inspect"
        inspect_loop_value(receiver)
      end
    when :method_add_arg
      inner = node[1]
      if @define_method_loop && inner.is_a?(Array) && inner[0] == :fcall && @loop_helpers.key?(ident_name(inner[1]))
        params, body = @loop_helpers[ident_name(inner[1])]
        args = positional_args(node[2])
        return nil unless args && args.length == params.length
        helper_bindings = {}
        params.zip(args) do |param, arg|
          if arg.is_a?(Array) && %i[var_ref vcall].include?(arg[0]) && bindings.key?(ident_name(arg[1]))
            helper_bindings[param] = bindings[ident_name(arg[1])]
          else
            value = eval_loop_expr(arg, bindings)
            return nil if value.nil?
            helper_bindings[param] = value
          end
        end
        return eval_loop_expr(body, helper_bindings)
      end
      return nil unless inner.is_a?(Array) && inner[0] == :call
      args = positional_args(node[2])
      case ident_name(inner[3])
      when "gsub"
        receiver = eval_loop_expr(inner[1], bindings)
        return nil if receiver.nil?
        return nil unless args && args.length == 2
        pattern = extract_string_content(args[0]) || regexp_literal_value(args[0])
        replacement = extract_string_content(args[1])
        return nil if pattern.nil? || replacement.nil?
        receiver.gsub(pattern, replacement)
      when "escape"
        path = const_path(inner[1])
        return nil unless path && !path[:rooted] && path[:segments] == ["Regexp"]
        return nil unless args && args.length == 1
        value = eval_loop_expr(args[0], bindings)
        return nil if value.nil?
        Regexp.escape(value)
      when "join"
        keys = eval_loop_key_strings(inner[1], bindings)
        return nil if keys.nil?
        return nil unless args && args.length == 1
        separator = extract_string_content(args[0])
        return nil if separator.nil?
        keys.join(separator)
      end
    end
  end

  def regexp_literal_value(node)
    return nil unless node.is_a?(Array) && node[0] == :regexp_literal
    parts = node[1]
    return nil unless parts.is_a?(Array) && parts.all? { |part| part.is_a?(Array) && part[0] == :@tstring_content }
    flags = node[2].is_a?(Array) && node[2][0] == :@regexp_end ? node[2][1][1..] : ""
    options = 0
    options |= Regexp::IGNORECASE if flags.include?("i")
    options |= Regexp::EXTENDED if flags.include?("x")
    options |= Regexp::MULTILINE if flags.include?("m")
    Regexp.new(parts.map { |part| part[1] }.join, options)
  end

  # `<var>.keys.map(&:to_s)` over a bound hash, or nil for any other receiver —
  # the one chain Rails interpolates a hash through
  # (journey/router_test.rb:320).
  def eval_loop_key_strings(node, bindings)
    return nil unless node.is_a?(Array) && node[0] == :method_add_arg
    map_call = node[1]
    return nil unless map_call.is_a?(Array) && map_call[0] == :call
    return nil unless ident_name(map_call[3]) == "map"
    return nil unless block_pass_symbol(node[2]) == "to_s"

    keys_call = map_call[1]
    return nil unless keys_call.is_a?(Array) && keys_call[0] == :call
    return nil unless ident_name(keys_call[3]) == "keys"
    receiver = keys_call[1]
    return nil unless receiver.is_a?(Array) && %i[var_ref vcall].include?(receiver[0])
    bound = bindings[ident_name(receiver[1])]
    bound.is_a?(Hash) ? bound.keys.map(&:to_s) : nil
  end

  # The symbol of a `&:sym` block-pass argument (`map(&:to_s)`), or nil.
  def block_pass_symbol(node)
    return nil unless node.is_a?(Array)
    inner = node[0] == :arg_paren ? node[1] : node
    return nil unless inner.is_a?(Array) && inner[0] == :args_add_block
    symbol = inner[2]
    return nil unless symbol.is_a?(Array) && symbol[0] == :symbol_literal
    ident_name(symbol[1].is_a?(Array) && symbol[1][0] == :symbol ? symbol[1][1] : symbol[1])
  end

  def emit_define_method_case(name, define_node)
    desc = name.sub(/^test_/, "").tr("_", " ")
    line = extract_line(define_node)
    assertion_kinds, assertion_values = collect_assertion_kinds(define_node)

    if @module_collect
      @module_collect << {
        description: desc, line: line, assertions: assertion_kinds.uniq,
        assertion_count: assertion_kinds.length, assertion_kinds: assertion_kinds,
        assertion_values: assertion_values,
        gates: @gate_stack.drop(@module_gate_base),
        body_gate: body_skip_gate(define_node)
      }
      return
    end

    @test_cases << add_gate({
      path: (@describe_stack + [desc]).join(" > "),
      description: desc,
      ancestors: @describe_stack.dup,
      file: @current_file,
      line: line,
      style: "define_method",
      assertions: assertion_kinds.uniq,
      assertionCount: assertion_kinds.length,
      assertionKinds: assertion_kinds,
      assertionValues: assertion_values,
    }, define_node)
  end

  def report_unexpanded_loop(node)
    @unexpanded_loops << "#{@current_file}:#{extract_line(node)}"
  end

  # ---- Test gating (adapter / feature conditionals) ----

  # adapters/<db>/ directory → the adapter family those tests are scoped to.
  def dir_adapter_gate(rel_path)
    case rel_path
    when %r{adapters/postgresql/} then ["postgresql"]
    when %r{adapters/(mysql2|abstract_mysql_adapter|trilogy)/} then ["mysql"]
    when %r{adapters/sqlite3/} then ["sqlite"]
    end
  end

  # Intercept `if/unless current_adapter?(...)` (and modifier forms) so every
  # test in the guarded body inherits the restriction. The else branch runs on
  # the INVERTED condition, so it is walked under the gate the same condition
  # derives at the opposite parity: `foreign_key_test.rb:453-535` defines
  # `test_add_invalid_foreign_key` on both arms of
  # `if ... supports_validate_constraints?`, and walking the else arm ungated
  # made the two indistinguishable to the matcher.
  def process_conditional(node)
    kind = node[0]
    cond = node[1]
    body = node[2]
    els  = node[3] # nil for *_mod forms
    # Body runs when COND is true for if/elsif, false for unless.
    positive = kind != :unless && kind != :unless_mod
    release = rack_release_condition(cond)
    release = ruby_version_condition(cond) if release.nil?
    release = event_reporter_log_subscribers_condition(cond) if release.nil?
    release = active_record_gem_version_condition(cond) if release.nil?
    unless release.nil?
      taken = release == positive ? body : els
      walk(taken) if taken.is_a?(Array)
      return
    end
    gate = gate_from_run_condition(cond, positive)

    if gate
      @gate_stack.push(gate)
      walk(body) if body.is_a?(Array)
      @gate_stack.pop
    else
      walk(body) if body.is_a?(Array)
    end
    return unless els.is_a?(Array)

    else_gate = gate_from_run_condition(cond, !positive)
    if else_gate
      @gate_stack.push(else_gate)
      walk(els)
      @gate_stack.pop
    else
      walk(els)
    end
  end

  def rack_release_condition(cond)
    return nil unless cond.is_a?(Array) && cond[0] == :method_add_arg
    call = cond[1]
    return nil unless call.is_a?(Array) && call[0] == :call && call[3].is_a?(Array) && call[3][0..1] == [:@ident, "start_with?"]
    recv = call[1]
    return nil unless recv.is_a?(Array) && recv[0] == :const_path_ref &&
                      recv[1].is_a?(Array) && recv[1][0] == :top_const_ref &&
                      recv[1][1][1] == "Rack" && recv[2][1] == "RELEASE"
    args = cond[2].is_a?(Array) && cond[2][1].is_a?(Array) ? cond[2][1][1] : nil
    return nil unless args.is_a?(Array) && args.length == 1
    lit = args[0]
    return nil unless lit.is_a?(Array) && lit[0] == :string_literal && lit[1].is_a?(Array) && lit[1].length == 2 &&
                      lit[1][1][0] == :@tstring_content
    rack_release&.start_with?(lit[1][1][1])
  end

  # `if ActiveRecord.gem_version >= Gem::Version.new("6")`
  def active_record_gem_version_condition(cond)
    return nil unless cond.is_a?(Array) && cond[0] == :binary && %i[>= > < <=].include?(cond[2])
    recv = cond[1]
    required = cond[3]
    return nil unless recv.is_a?(Array) && recv[0] == :call && ident_name(recv[3]) == "gem_version" &&
                      recv[1].is_a?(Array) && recv[1][0] == :var_ref && recv[1][1][1] == "ActiveRecord"
    version = required.flatten.each_cons(2).find { |type, _| type == :@tstring_content }&.last
    version && rails_release.public_send(cond[2], Gem::Version.new(version))
  end

  def event_reporter_log_subscribers_condition(cond)
    return nil unless cond.is_a?(Array) && %i[var_ref vcall].include?(cond[0]) &&
                      cond[1].is_a?(Array) && cond[1][1] == "event_reporter_log_subscribers"
    rails_release >= Gem::Version.new("8.2.a")
  end

  # Attach a :gate to a test_case from its dir gate, the enclosing
  # `current_adapter?` stack, and any in-body `skip ... if/unless` guards, plus
  # the enclosing test CLASS. `ancestors` cannot stand in for the class: it is
  # `@describe_stack`, which minitest-spec `describe`/`context` blocks push onto
  # too (arel/attributes_test.rb:6,15 nests two inside one class), so its last
  # entry is a describe label there rather than the class name.
  # `body_gate` defaults to `:compute` (derive from `body_node`); module tests
  # pass their precomputed in-body skip gate instead, since the sexp is gone.
  def add_gate(test_case, body_node, body_gate: :compute)
    unless @class_stack.empty?
      test_case[:rubyClass] = @class_stack.last
      test_case[:rubyClassPath] = @class_stack.join("::") if @class_stack.length > 1
    end
    parts = []
    parts << { adapters: @file_adapter_gate } if @file_adapter_gate
    @gate_stack.each { |g| parts << g }
    sources = []
    sources << "dir" if @file_adapter_gate
    sources << "class" unless @gate_stack.empty?
    body_gate = body_skip_gate(body_node) if body_gate == :compute
    if body_gate
      parts << body_gate
      sources << "body-skip"
    end
    return test_case if parts.empty?

    merged = parts.reduce(nil) { |acc, g| merge_two(acc, g) }
    return test_case if merged.nil? || merged.empty?

    test_case[:gate] = finalize_gate(merged, sources)
    test_case
  end

  # Derive a gate from a condition under which the test RUNS. `positive` is
  # whether the body runs when the condition is true (`if` → true, `unless` → false).
  def gate_from_run_condition(cond, positive)
    acc = { adapter_syms: [], neg_adapter_syms: [], features: [], neg_features: [], guards: [],
            or_true: false, or_false: false }
    scan_run_condition(cond, acc)

    # A NEGATED feature predicate only decomposes when the RUN condition is a pure
    # conjunction: there the test runs on an intersection, which a surviving
    # adapter set plus a `no_y` guard states exactly — while lumping `y` into
    # `:features` would claim the OPPOSITE capability alongside that adapter set.
    # Elsewhere the run-on set isn't that intersection, so the polarity-blind
    # lumping stays.
    #
    # `scan_run_condition` records each boolean in RUN space at its own negation
    # parity: `or_true` is "the source condition is a disjunction", `or_false`
    # is "its negation is" — which is what the `unless` path runs on (`unless
    # A && B` runs on `!A || B`). Every rule below reads THIS boolean, so the
    # whole method resolves in RUN space, the space `gates.ts` already reads
    # (`runIsDisjunctive`). The two extractors used to disagree here — Ruby read
    # the drop rules in SOURCE space — and produced different keys for the
    # `skip if A || B` shape.
    run_has_or = positive ? acc[:or_true] : acc[:or_false]
    split = !run_has_or
    # Feature polarity is read against the RUN condition: on the `unless` path a
    # textually-negated predicate is the one the test RUNS on (`skip if
    # !supports_x?` runs on `supports_x?`), so the two buckets swap.
    run_features = positive ? acc[:features] : acc[:neg_features]
    run_neg_features = positive ? acc[:neg_features] : acc[:features]
    features = split ? run_features : acc[:features] + acc[:neg_features]
    inverted_features = split ? run_neg_features : []
    any_feature = !features.empty? || !inverted_features.empty?

    # Adapter polarity is read against the RUN condition too: on the `unless`
    # path a textually-negated predicate is the one the test RUNS on (`skip if
    # !current_adapter?(:X)` runs on X), so the two buckets swap exactly as the
    # feature buckets above do.
    source_adapters = acc[:adapter_syms].map { |s| ADAPTER_SYMBOL_MAP[s] }.compact.uniq
    source_neg_adapters = acc[:neg_adapter_syms].map { |s| ADAPTER_SYMBOL_MAP[s] }.compact.uniq
    adapters = positive ? source_adapters : source_neg_adapters
    neg_adapters = positive ? source_neg_adapters : source_adapters
    # `current_adapter?(:Trilogy*)` is statically false in trails (see
    # ADAPTER_SYMBOL_MAP): an exclusion (`unless Trilogy`) excludes nothing and
    # a disjunct (`if Mysql2 || Trilogy`) reduces to the remaining adapters, so
    # fold the pseudo family out of both sets before deriving the gate.
    trilogy_only = !adapters.empty? && (adapters - ["trilogy"]).empty?
    adapters -= ["trilogy"]
    neg_adapters -= ["trilogy"]
    gate = {}
    # A condition that is ONLY Trilogy-positive runs nowhere in trails: emit the
    # explicit empty adapter set (distinct from "no gate" = runs everywhere).
    # Restricted to pure adapter conditions: a compound like `if Trilogy &&
    # supports_x?` keeps its feature/guard gate instead — conservative, but
    # comparable, and no such compound exists in the Rails suite today.
    if trilogy_only && !any_feature && acc[:guards].empty?
      gate[:adapters] = []
    end
    # A POSITIVE adapter set isn't sound — and must be dropped — when the RUN
    # condition mixes it with a feature under `||` (`current_adapter?(:A) ||
    # supports_X?` runs on a union no single adapter set captures, and `unless A
    # && supports_X?` negates the conjunction into exactly such a union); when it
    # mixes with a guard at all (a guard is a runtime predicate the extractor
    # deliberately treats as non-comparable, so a partial adapter restriction
    # alongside it would over-claim); or when it
    # mixes with a negated adapter under `||` (`current_adapter?(:A) ||
    # !current_adapter?(:B)` is the complement of B, not A). A pure positive
    # `||` (`A || B`) stays sound — it is the union the concat already
    # collected. A pure CONJUNCTION with a feature (`if A && supports_X?`) is
    # also sound: the test runs on `A ∩ supports_X?`, which the adapter set plus
    # the feature gate expresses exactly — the same reasoning the
    # negated-adapter branch below uses.
    mixed = !adapters.empty? &&
            (!acc[:guards].empty? ||
             (any_feature && run_has_or) ||
             (run_has_or && !neg_adapters.empty?))
    if !adapters.empty? && !mixed
      gate[:adapters] = adapters
    end
    # A NEGATED adapter predicate (`!current_adapter?(:X)`) in a pure conjunction
    # (`&&`, no `||`) is a sound adapter EXCLUSION that composes with a feature
    # gate: e.g. `end if supports_insert_returning? && !current_adapter?(:SQLite3Adapter)`
    # runs on every adapter that supports the feature, minus SQLite. Both the
    # exclusion and `run_has_or` are read in RUN space, so the `unless` path is
    # covered by the same test: there the negation turns a conjunction into a
    # disjunction, which `run_has_or` reports and which drops the exclusion.
    if !neg_adapters.empty? && !run_has_or
      base = gate[:adapters] || ALL_ADAPTERS
      gate[:adapters] = base - neg_adapters
    end
    unless features.empty?
      if positive || split
        gate[:features] = features.uniq
      else
        gate[:guards] = (gate[:guards] || []) + features.map { |f| "no_#{f}" }
      end
    end
    unless inverted_features.empty?
      gate[:guards] = (gate[:guards] || []) + inverted_features.uniq.map { |f| "no_#{f}" }
    end
    unless acc[:guards].empty?
      gate[:guards] = ((gate[:guards] || []) + acc[:guards]).uniq
    end
    gate.empty? ? nil : gate
  end

  # Scan a condition sexp for adapter / feature / guard predicates. `negated`
  # tracks the boolean parity of `!`/`not` wrappers so a `!current_adapter?(...)`
  # is recorded as an adapter EXCLUSION rather than an inclusion, and a
  # `!supports_X?` lands in `neg_features` rather than claiming the capability.
  def scan_run_condition(node, acc, negated = false)
    return unless node.is_a?(Array)
    if node[0] == :unary && (node[1] == :! || node[1] == :not)
      scan_run_condition(node[2], acc, !negated)
      return
    end
    # A disjunction makes the run-on adapter set a union; record it so a
    # negated-adapter exclusion isn't unsoundly emitted from a compound. Which
    # operator a node contributes is read in RUN space, not source space: an
    # enclosing `!` De Morgans it, so `!(A && B)` is a disjunction and
    # `!(A || B)` is a conjunction. `negated` is the same parity the adapter and
    # feature predicates below already read, so a boolean nested under a `!` is
    # no longer counted as the operator its token spells.
    if node[0] == :binary
      or_op = node[2] == :"||" || node[2] == :or
      and_op = node[2] == :"&&" || node[2] == :and
      if or_op || and_op
        # The operator this node presents when the SOURCE condition is true.
        eff_or = negated ? and_op : or_op
        # ...and when it is false, which is what the `unless` path runs on.
        if eff_or
          acc[:or_true] = true
        else
          acc[:or_false] = true
        end
      end
    end
    name = call_ident_name(node)
    if name
      # Once a predicate is identified, stop: recursing into its own receiver/args
      # would re-match the same call (e.g. the `:fcall` inside a `:method_add_arg`)
      # and double-count it.
      if name == "current_adapter?"
        (negated ? acc[:neg_adapter_syms] : acc[:adapter_syms]).concat(extract_symbol_args(node))
        return
      elsif name =~ /\Asupports_.+\?\z/
        bucket = negated ? acc[:neg_features] : acc[:features]
        bucket << name.sub(/\Asupports_/, "").sub(/\?\z/, "")
        return
      elsif name == "send" || name == "public_send"
        # `@connection.send(:supports_rename_index?)` (foreign_key_test.rb) — a
        # feature predicate reached through `send` because it is private. Read the
        # symbol argument so the feature is recorded, exactly as the direct call
        # would be; otherwise the condition looks feature-free and a compound like
        # `mysql? && !send(:supports_rename_index?)` emits an unsound adapter set.
        syms = extract_symbol_args(node).grep(/\Asupports_.+\?\z/)
        unless syms.empty?
          bucket = negated ? acc[:neg_features] : acc[:features]
          syms.each { |s| bucket << s.sub(/\Asupports_/, "").sub(/\?\z/, "") }
          return
        end
      elsif name == "prepared_statements" || name == "prepared_statements?"
        # A runtime predicate (per-connection config) the extractor cannot
        # evaluate statically. Recording it as a guard makes any compound that
        # mixes it with an adapter predicate (e.g. adapter_test.rb's
        # `unless PG || (SQLite3 && !prepared_statements)`) a non-comparable
        # gate — rather than silently dropping the qualifier and over/under-
        # restricting the adapter set.
        acc[:guards] << "prepared_statements"
        return
      elsif name == "mariadb?"
        acc[:guards] << "mariadb"
        return
      elsif name == "in_memory_db?"
        acc[:guards] << "in_memory_db"
        return
      elsif name == "database_version"
        acc[:guards] << "version"
        return
      elsif name == "respond_to?" && connection_receiver?(node)
        # `connection.respond_to?(:reset_pk_sequence!)` — a capability probe the
        # extractor can't evaluate statically. Record one guard per probed
        # method (stripped of its `!`/`?` suffix) so the wrapper is captured.
        extract_symbol_args(node).each do |s|
          acc[:guards] << "respond_to_#{s.sub(/[!?]+\z/, "")}"
        end
        return
      elsif name.end_with?("?") && connection_receiver?(node)
        # Any other connection capability predicate, e.g.
        # `connection.savepoint_errors_invalidate_transactions?`. Captured as a
        # guard (incomparable but not unconditional), so a faithful TS gate on
        # the same wrapper isn't flagged over-gated.
        acc[:guards] << name.sub(/\?\z/, "")
        return
      end
    end
    node.each { |c| scan_run_condition(c, acc, negated) if c.is_a?(Array) }
  end

  # In-body `skip "..." (if|unless) <pred>` guards (and bare unconditional
  # `skip`). Merged into one gate for the test.
  def body_skip_gate(node)
    gates = []
    find_skip_guards(node, gates)
    return nil if gates.empty?
    gates.reduce(nil) { |acc, g| merge_two(acc, g) }
  end

  def find_skip_guards(node, out)
    return unless node.is_a?(Array)

    case node[0]
    when :if_mod, :unless_mod
      # `skip ... if/unless COND` — modifier form. `unless` runs when COND true.
      if skip_call?(node[2])
        g = gate_from_run_condition(node[1], node[0] == :unless_mod)
        out << g if g
        return
      end
      find_skip_guards(node[2], out) # body only — never scan the condition
      return
    when :if, :unless, :elsif
      # Block form `if/unless COND; skip; end`: a `skip` reached only under COND
      # is gated by it, NOT always_skip. (`elsif` gated by its own COND only.)
      cond, body, els = node[1], node[2], node[3]
      if stmts_have_skip?(body)
        g = gate_from_run_condition(cond, node[0] == :unless)
        out << g if g
      else
        find_skip_guards(body, out)
      end
      find_skip_guards(els, out)
      return
    end

    if skip_call?(node)
      out << { guards: ["always_skip"] }
      return
    end

    node.each { |c| find_skip_guards(c, out) if c.is_a?(Array) }
  end

  # Does the conditional body's immediate statement list contain a bare `skip`?
  def stmts_have_skip?(body)
    return false unless body.is_a?(Array)
    return true if skip_call?(body)
    body.any? { |s| s.is_a?(Array) && skip_call?(s) }
  end

  # minitest `skip` is always a bare call — never a method on a receiver.
  # Excluding receiver forms avoids false matches on unrelated `.skip` methods
  # (Arel's OFFSET builder, a user-defined `klass.skip`). Contrast
  # `call_ident_name`, kept permissive so `@connection.supports_json?` matches.
  def skip_call?(node)
    return false unless node.is_a?(Array)
    case node[0]
    when :command, :fcall, :vcall
      ident_name(node[1]) == "skip"
    when :method_add_arg
      node[1].is_a?(Array) && node[1][0] == :fcall && ident_name(node[1][1]) == "skip"
    else
      false
    end
  end

  # Resolve the method name of a call-ish sexp. For receiver forms the method
  # name is the third child, not the receiver in the first.
  def call_ident_name(node)
    return nil unless node.is_a?(Array)
    case node[0]
    when :command then ident_name(node[1])
    when :command_call then ident_name(node[3])
    when :fcall, :vcall then ident_name(node[1])
    when :method_add_arg
      # Recurse so a receiver call with args — `conn.respond_to?(:x)` parses as
      # `[:method_add_arg, [:call, ...], [:arg_paren, ...]]` — resolves to its
      # method name, not just the parenless `:fcall` form.
      node[1].is_a?(Array) ? call_ident_name(node[1]) : nil
    when :method_add_block
      node[1].is_a?(Array) ? call_ident_name(node[1]) : nil
    when :call then ident_name(node[3])
    end
  end

  # Receiver sexp of a call-ish node (nil for argument-less fcalls / vcalls).
  def call_receiver(node)
    return nil unless node.is_a?(Array)
    case node[0]
    when :call, :command_call then node[1]
    when :method_add_arg, :method_add_block then call_receiver(node[1])
    end
  end

  CONNECTION_RECEIVER_IDENTS = %w[connection lease_connection conn @connection].freeze

  # Is this call's receiver DIRECTLY a database connection? Recognizes the idioms
  # used to reach one in Rails tests — `@connection`, `connection`,
  # `lease_connection`, `conn`, `ActiveRecord::Base.lease_connection` — so a
  # capability predicate (`respond_to?(:x)`,
  # `savepoint_errors_invalidate_transactions?`) on it can be captured as a guard
  # rather than treated as an opaque conditional. Only the receiver's TERMINAL
  # method/ident is checked, so `connection.transaction_isolation_levels.include?`
  # (an `Array#include?`, not a connection capability) is correctly excluded.
  def connection_receiver?(node)
    name = receiver_terminal_name(call_receiver(node))
    !name.nil? && CONNECTION_RECEIVER_IDENTS.include?(name)
  end

  # The trailing method/ident of a receiver chain — `lease_connection` for
  # `ActiveRecord::Base.lease_connection`, `@connection` for the ivar.
  def receiver_terminal_name(node)
    return nil unless node.is_a?(Array)
    case node[0]
    when :@ident, :@const, :@ivar then node[1]
    when :var_ref, :vcall then receiver_terminal_name(node[1])
    when :call, :command_call then ident_name(node[3])
    when :method_add_arg, :method_add_block then receiver_terminal_name(node[1])
    end
  end

  def extract_symbol_args(node)
    syms = []
    collect_symbols(node, syms)
    syms
  end

  def collect_symbols(node, out)
    return unless node.is_a?(Array)
    if node[0] == :symbol_literal
      name = symbol_name(node[1])
      out << name if name
      return
    end
    node.each { |c| collect_symbols(c, out) if c.is_a?(Array) }
  end

  def symbol_name(node)
    return nil unless node.is_a?(Array)
    ident_name(node[1]) if node[0] == :symbol
  end

  def merge_two(a, b)
    return b.dup if a.nil?
    out = {}
    if a[:adapters] && b[:adapters]
      out[:adapters] = a[:adapters] & b[:adapters]
    elsif a[:adapters] || b[:adapters]
      out[:adapters] = (a[:adapters] || []) | (b[:adapters] || [])
    end
    feats = (a[:features] || []) | (b[:features] || [])
    out[:features] = feats unless feats.empty?
    guards = (a[:guards] || []) | (b[:guards] || [])
    out[:guards] = guards unless guards.empty?
    out
  end

  def finalize_gate(merged, sources)
    out = {}
    # Empty `adapters` (contradictory gates → "runs on no adapter") is kept
    # distinct from an absent key (= "runs on all").
    out[:adapters] = merged[:adapters].sort if merged.key?(:adapters)
    out[:features] = merged[:features].sort if merged[:features] && !merged[:features].empty?
    out[:guards] = merged[:guards].sort if merged[:guards] && !merged[:guards].empty?
    out[:source] = sources.uniq.sort
    out
  end

  # Ripper shapes a method's parameter list as the 3rd `:def` child: either a
  # bare `[:params, ...]` (no parens) or `[:paren, [:params, ...]]`. The
  # `:params` slots are [reqd, optional, rest, post, keywords, kwrest, block].
  # Only required parameters stop minitest from invoking the method with zero
  # args: required positionals (`reqd`), required post-splat positionals
  # (`post`), and keyword args declared without a default (Ripper records their
  # value as `false`). Optional/default/rest/block params leave the method
  # zero-arg-callable, so they don't disqualify it as a test.
  def def_has_required_params?(params_node)
    return false unless params_node.is_a?(Array)
    inner = params_node[0] == :paren ? params_node[1] : params_node
    return false unless inner.is_a?(Array) && inner[0] == :params
    reqd, _optional, _rest, post, keywords, = inner.drop(1)
    return true if reqd.is_a?(Array) && !reqd.empty?
    return true if post.is_a?(Array) && !post.empty?
    return true if keywords.is_a?(Array) && keywords.any? { |_label, default| default == false }
    false
  end

  # ---- Assertion extraction ----

  # Raw (non-deduped) count of assertion calls in a test body, folding in calls
  # to same-file non-assertion helpers (recursively, depth-capped, with a
  # per-path cycle guard). This counts every call incl. helper-delegated ones,
  # which is what parity:test's assertion-count comparison needs (exact-count
  # parity with the Rails counterpart). See extract-ts-core.ts for the TS twin.
  def count_assertions(node)
    count_assertions_expanded(node, [], 0, @class_stack.dup)
  end

  # Recursively count assertion calls, expanding self-calls (fcall/vcall/command,
  # i.e. implicit `self`) to known same-file helpers. Blocks passed to a helper
  # are counted lexically (they sit in the test body); the helper's OWN body is
  # expanded once per call site. `visiting` is the current recursion path (cycle
  # guard); `depth` is bounded by MAX_HELPER_DEPTH. Loops/`yield` are counted
  # statically (as written), not per runtime iteration — matching the TS side.
  def count_assertions_expanded(node, visiting, depth, scope)
    return 0 unless node.is_a?(Array)

    if (arm = ruby_version_arm(node))
      return count_assertions_expanded(arm[0], visiting, depth, scope)
    end

    count = 0
    name = self_call_name(node) unless mspec_should_kind(node)
    if name
      if assertion_method?(name)
        count += 1 unless spec_value_receiver?(node)
      elsif depth < MAX_HELPER_DEPTH && !visiting.include?(name)
        resolved = resolve_helper(name, scope)
        if resolved
          visiting.push(name)
          count += count_assertions_expanded(resolved[0], visiting, depth + 1, resolved[1])
          visiting.pop
        end
      end
    elsif receiver_call_assertion?(node)
      # `x.must_equal y` / `sql.must_be_like %{…}` — receiver-form assertions
      # (never expanded as helpers, but still counted).
      count += 1
    elsif mspec_should_kind(node)
      count += 1
    end

    node.each { |child| count += count_assertions_expanded(child, visiting, depth, scope) if child.is_a?(Array) }
    count
  end

  RUBY_VERSION_OPERATORS = %i[>= > <= < == !=].freeze

  def ruby_version_arm(node)
    return nil unless %i[if unless elsif].include?(node[0])
    taken = ruby_version_condition(node[1])
    return nil if taken.nil?
    taken = !taken if node[0] == :unless
    arm = taken ? node[2] : node[3]
    arm = arm[1] if arm.is_a?(Array) && arm[0] == :else
    [arm]
  end

  def ruby_version_condition(cond)
    return nil unless cond.is_a?(Array) && cond[0] == :binary && RUBY_VERSION_OPERATORS.include?(cond[2])
    lhs, rhs = cond[1], cond[3]
    return nil unless lhs.is_a?(Array) && lhs[0] == :var_ref && lhs[1] == [:@const, "RUBY_VERSION", lhs[1][2]]
    return nil unless rhs.is_a?(Array) && rhs[0] == :string_literal && rhs[1].is_a?(Array) &&
                      rhs[1].length == 2 && rhs[1][1][0] == :@tstring_content
    vendored_ruby_version.public_send(cond[2], rhs[1][1][1])
  end

  # Name of an implicit-`self` call (fcall/vcall/command) at this node, else nil.
  # These are the only shapes eligible for helper expansion.
  def self_call_name(node)
    case node[0]
    when :command, :fcall, :vcall
      ident_name(node[1])
    end
  end

  # Is this node a receiver-form (`:call`/`:command_call`) assertion call?
  def receiver_call_assertion?(node)
    if node[0] == :method_add_arg && node[1].is_a?(Array) && node[1][0] == :call
      (@mock_expects ||= {}.compare_by_identity)[node[1]] = true if mock_expect_args?(node[2])
      return false
    end
    return false unless node[0] == :call || node[0] == :command_call
    name = node[3] && ident_name(node[3])
    return false unless name && assertion_method?(name)
    if name == "expect"
      args = node[0] == :command_call ? node[4] : nil
      return false unless @mock_expects&.key?(node) || (args && mock_expect_args?(args))
    end
    mark_spec_value_receiver(node[1])
    true
  end

  def mark_spec_value_receiver(recv)
    recv = recv[1] if recv.is_a?(Array) && recv[0] == :method_add_arg
    return unless recv.is_a?(Array) && recv[0] == :fcall && ident_name(recv[1]) == "expect"
    (@spec_values ||= {}.compare_by_identity)[recv] = true
  end

  def spec_value_receiver?(node)
    @spec_values&.key?(node)
  end

  MSPEC_SHOULD = %w[should should_not].freeze

  def mspec_should_kind(node)
    if node[0] == :command && MSPEC_SHOULD.include?(ident_name(node[1]))
      node = [:command_call, nil, nil, node[1], node[2]]
    end
    if node[0] == :binary && node[1].is_a?(Array) && node[1][0] == :call &&
       MSPEC_SHOULD.include?(ident_name(node[1][3]))
      "#{ident_name(node[1][3])}_#{node[2]}"
    elsif node[0] == :binary && insist_block?(node[1])
      "should_#{node[2]}"
    elsif node[0] == :command_call && MSPEC_SHOULD.include?(ident_name(node[3]))
      args = node[4]
      matcher = args.is_a?(Array) && args[0].is_a?(Array) ? args[0] : positional_args(args)&.first
      matcher = matcher[1] if matcher.is_a?(Array) && matcher[0] == :method_add_block
      matcher = matcher[1] if matcher.is_a?(Array) && matcher[0] == :method_add_arg
      name = matcher.is_a?(Array) && %i[fcall vcall command].include?(matcher[0]) ? ident_name(matcher[1]) : nil
      name = "be_#{matcher.dig(2, 1, 0, 1, 1)}" if name == "be" && matcher[0] == :command &&
        %w[true false].include?(matcher.dig(2, 1, 0, 1, 1))
      name ? "#{ident_name(node[3])}_#{name}" : nil
    end
  end

  def insist_block?(node)
    return false unless node.is_a?(Array) && node[0] == :method_add_block
    callee = node[1]
    callee = callee[1] if callee.is_a?(Array) && callee[0] == :method_add_arg
    callee.is_a?(Array) && callee[0] == :fcall && ident_name(callee[1]) == "insist"
  end

  RSPEC_TO = { "to" => "to", "not_to" => "not_to", "to_not" => "not_to" }.freeze
  RSPEC_MATCHER_CHAIN = %i[method_add_arg method_add_block call command_call].freeze

  def rspec_expectation(node)
    if node[0] == :method_add_arg && node[1].is_a?(Array) && node[1][0] == :call &&
       node[2].is_a?(Array) && node[2][0] == :arg_paren
      node = [:command_call, node[1][1], node[1][2], node[1][3], node[2][1]]
    end
    return nil unless node[0] == :command_call && (to = RSPEC_TO[ident_name(node[3])])
    recv = node[1]
    recv = recv[1] if recv.is_a?(Array) && recv[0] == :method_add_block
    recv = recv[1] if recv.is_a?(Array) && recv[0] == :method_add_arg
    return nil unless recv.is_a?(Array) &&
      ((recv[0] == :fcall && %w[expect expect_any_instance_of block_is_expected].include?(ident_name(recv[1]))) ||
       (recv[0] == :vcall && %w[is_expected block_is_expected].include?(ident_name(recv[1]))))
    matcher = (positional_args(node[4]) || node[4])&.first
    matcher = matcher[1] if matcher.is_a?(Array) && matcher[0] == :method_add_block
    if matcher.is_a?(Array) && matcher[0] == :binary && matcher[1].is_a?(Array) &&
       matcher[1][0] == :vcall && ident_name(matcher[1][1]) == "be"
      rhs = matcher[3]
      const = rhs.is_a?(Array) && (rhs[0] == :const_path_ref || (rhs[0] == :var_ref && rhs[1][0] == :@const))
      name = const && %i[< <=].include?(matcher[2]) ? "be_kind_of" : "be_#{matcher[2]}"
      return ["expect_#{to}_#{name}", recv, nil]
    end
    args = nil
    from_to = false
    while matcher.is_a?(Array) && RSPEC_MATCHER_CHAIN.include?(matcher[0])
      from_to = true if %i[call command_call].include?(matcher[0]) && %w[from to].include?(ident_name(matcher[3]))
      args = matcher[0] == :method_add_arg ? matcher[2] : nil
      matcher = matcher[1]
    end
    args = matcher[2] if matcher.is_a?(Array) && matcher[0] == :command
    return nil unless matcher.is_a?(Array) && %i[fcall vcall command].include?(matcher[0])
    name = ident_name(matcher[1])
    name = "be_nil" if name == "be" && literal_token(positional_args(args)&.first) == "x:nil"
    name = "be_truthy" if name == "be" && matcher[0] == :vcall
    name = "change_from_to" if name == "change" && from_to
    name ? ["expect_#{to}_#{name}", recv, args] : nil
  end

  # Collect every same-file `def name` → { scope:, body: } (node[3] is the
  # bodystmt), where `scope` is the enclosing class/module name path. Includes
  # `test_*` methods too: a test method is itself a valid helper when another
  # test delegates to it (e.g. `test_copy_table`).
  def collect_helper_defs(node, scope)
    return unless node.is_a?(Array)
    if node[0] == :def
      name = ident_name(node[1])
      if name && node[3]
        (@helper_defs[name] ||= []) << { scope: scope, body: node[3] }
      end
    elsif node[0] == :class || node[0] == :module
      name = const_name(node[1])
      inner = name ? scope + [name] : scope
      node.each { |child| collect_helper_defs(child, inner) if child.is_a?(Array) }
      return
    end
    node.each { |child| collect_helper_defs(child, scope) if child.is_a?(Array) }
  end

  def collect_module_defs(node, scope)
    return unless node.is_a?(Array)
    if node[0] == :class || node[0] == :module
      name = const_name(node[1])
      inner = name ? scope + [name] : scope
      @module_defs << inner if node[0] == :module && name
      node.each { |child| collect_module_defs(child, inner) if child.is_a?(Array) }
      return
    end
    node.each { |child| collect_module_defs(child, scope) if child.is_a?(Array) }
  end

  def collect_module_includers(node, scope)
    return unless node.is_a?(Array)
    if node[0] == :class || node[0] == :module
      name = const_name(node[1])
      inner = name ? scope + [name] : scope
      node.each { |child| collect_module_includers(child, inner) if child.is_a?(Array) }
      return
    elsif node[0] == :command && ident_name(node[1]) == "include"
      target = resolve_include_target(node[2], scope)
      @module_includers[target] ||= scope if target && !scope.empty?
    end
    node.each { |child| collect_module_includers(child, scope) if child.is_a?(Array) }
  end

  def resolve_include_target(args, scope)
    path = const_path_from_args(args)
    return nil unless path
    segments = path[:segments]
    return nil if segments.empty?
    return @module_defs.include?(segments) ? segments : nil if path[:rooted]

    prefix = scope.dup
    loop do
      candidate = prefix + segments
      return candidate if @module_defs.include?(candidate)
      break if prefix.empty?
      prefix = prefix[0...-1]
    end
    nil
  end

  def const_path(node)
    return nil unless node.is_a?(Array)
    case node[0]
    when :@const
      { segments: [node[1]], rooted: false }
    when :const_ref, :var_ref
      const_path(node[1])
    when :top_const_ref
      inner = const_path(node[1])
      inner && { segments: inner[:segments], rooted: true }
    when :const_path_ref
      left = const_path(node[1])
      right = const_path(node[2])
      return nil unless left && right
      { segments: left[:segments] + right[:segments], rooted: left[:rooted] }
    end
  end

  def const_path_from_args(args)
    return nil unless args.is_a?(Array)
    if %i[var_ref const_ref const_path_ref top_const_ref].include?(args[0])
      return const_path(args)
    end
    args.each do |child|
      next unless child.is_a?(Array)
      result = const_path_from_args(child)
      return result if result
    end
    nil
  end

  # Scope paths to search, in Ruby method-resolution order, for a call made from
  # `scope`. A test defined in a mixin module runs as an instance of the class
  # that `include`s it, so that class's overrides win over the module's own defs
  # — e.g. actionpack's request_forgery_protection_test.rb, where
  # RequestForgeryProtectionTests#assert_blocked is overridden by both including
  # classes. Searching the includer first reproduces that lookup; the module
  # itself stays in the chain as the fallback (its default definition).
  def lookup_scopes(scope)
    return [scope] if scope.empty?

    includer = @module_includers[scope]
    includer && includer != scope ? [includer, scope] : [scope]
  end

  # The definition of `name` visible from a call site inside class/module path
  # `scope` — the innermost enclosing definition wins, so a class-local helper
  # shadows a file-level one of the same name. Returns [body, def_scope] or nil.
  #
  # Scopes are searched in Ruby method-resolution order (see lookup_scopes), so
  # an including class's override beats a mixin module's own definition.
  #
  # When no enclosing definition exists, an UNAMBIGUOUS (single) definition
  # elsewhere in the file still resolves: the old flat behavior, kept so a helper
  # defined in a same-file `module` that the test class `include`s keeps folding
  # in. Scope only disambiguates the genuinely colliding case — several
  # same-named defs — which is the wrong-body risk this resolution removes.
  # The TS twin (extract-ts-core.ts resolveHelper) falls back identically.
  def resolve_helper(name, scope)
    defs = @helper_defs[name] || []
    return nil if defs.empty?

    lookup_scopes(scope).each do |lookup|
      best = nil
      defs.each do |d|
        next unless lookup[0, d[:scope].length] == d[:scope]
        best = d if best.nil? || d[:scope].length > best[:scope].length
      end
      next unless best

      # Resolved through an includer: keep searching from that class's scope so
      # nested helper calls also see its overrides.
      return [best[:body], lookup == scope ? best[:scope] : lookup]
    end

    defs.length == 1 ? [defs.first[:body], defs.first[:scope]] : nil
  end

  # Raw (non-deduped) list of assertion *kind* tokens (method names) in a test
  # body — one per call, same length as (and same helper expansion / cycle guard
  # / depth cap as) count_assertions. Feeds parity:test's assertion-kind
  # histogram (assertion-kinds.ts); `assertions` is this list deduped.
  #
  # Returns `[kinds, values]`: `values` is a lockstep array (one per kind) of the
  # assertion's literal expected-value token (see literal_token) or nil for a
  # non-literal argument. Feeds the literal expected-VALUE comparison
  # (assertion-values.ts). Value capture is additive — it never changes which
  # kinds are recorded, so count/kind lockstep is untouched.
  def collect_assertion_kinds(node)
    kinds = []
    values = []
    collect_assertion_kinds_expanded(node, kinds, values, [], 0, nil, @class_stack.dup, false)
    [kinds, values]
  end

  # Kind-collecting twin of count_assertions_expanded: same self-call / helper /
  # receiver-form handling, but records each assertion's method name instead of
  # bumping a counter. Kept in lockstep so assertionKinds.length == assertionCount.
  #
  # `pending_args` threads a parenthesized call's arg node down from its
  # `:method_add_arg` parent to the inner `:fcall`/`:call` where the name is
  # recorded, so `assert_equal(5, foo)` / `foo.must_equal(5)` can capture their
  # expected value without moving the (lockstep-critical) recording site. The
  # `:command` (`assert_equal 5, foo`) and `:command_call` (`foo.must_equal 5`)
  # forms carry their args on the node directly (node[2] / node[4]).
  # `pending_never` threads mocha's `.never` modifier down from the chain's outer
  # `:call` to the inner `expects`, so `foo.expects(:bar).never` records the
  # negated kind — the twin of the port's `expect(spy).not.toHaveBeenCalled()`.
  def collect_assertion_kinds_expanded(node, results, values, visiting, depth, pending_args, scope, pending_never = false)
    return unless node.is_a?(Array)

    if (arm = ruby_version_arm(node))
      return collect_assertion_kinds_expanded(arm[0], results, values, visiting, depth, nil, scope, false)
    end

    if (rspec = rspec_expectation(node))
      kind, expect_node, matcher_args = rspec
      (@rspec_expects ||= {}.compare_by_identity)[expect_node] = true
      results << kind
      expected = positional_args(matcher_args)&.first
      expected = nil if results.last.end_with?("have_http_status") && expected&.first == :symbol_literal
      values << literal_token(expected)
    end

    name = self_call_name(node) unless mspec_should_kind(node)
    if name
      if assertion_method?(name)
        # A parenthesized call `assert_equal(a, b)` is `[:method_add_arg,
        # [:fcall, ...], ...]`; self_call_name matches the inner :fcall, and the
        # recursion below descends into it — so the wrapper is not double-counted.
        unless @rspec_expects&.key?(node) || spec_value_receiver?(node)
          args = node[0] == :command ? node[2] : pending_args
          name = "assert_predicate" if name == "assert_operator" && predicate_operator?(positional_args(args))
          name = "assert_match" if name == "assert_contain" && positional_args(args)&.dig(0, 0) == :regexp_literal
          jack = probatio_jack(name, positional_args(args))
          results << (pending_never ? "#{name}_never" : jack || name)
          values << literal_token(jack ? positional_args(args)[1] : expected_arg(args, name))
        end
      elsif depth < MAX_HELPER_DEPTH && !visiting.include?(name)
        resolved = resolve_helper(name, scope)
        if resolved
          visiting.push(name)
          collect_assertion_kinds_expanded(resolved[0], results, values, visiting, depth + 1, nil, resolved[1], false)
          visiting.pop
        end
      end
    elsif receiver_call_assertion?(node)
      # `x.must_equal y` / `x.must_equal(y)` — receiver-form assertions (never
      # expanded as helpers, but still recorded). The expected value is the sole
      # positional argument: `:command_call` carries it at node[4] directly, the
      # parenthesized `:call` form gets it threaded via `pending_args` from its
      # `:method_add_arg` parent (mirroring the self-call path).
      rname = ident_name(node[3])
      args = node[0] == :command_call ? node[4] : pending_args
      rname = predicate_form(rname, positional_args(args)) if PREDICATE_FORMS.key?(rname)
      results << (pending_never ? "#{rname}_never" : rname)
      values << literal_token(expected_arg(args, rname))
    elsif (mname = mspec_should_kind(node))
      results << mname
      values << nil
    end

    # Thread a `:method_add_arg`'s arg node (node[2]) to its `:fcall`/`:call`
    # callee (node[1]) so the value is available at the recording site, then
    # recurse the args normally. Every other node recurses its children unchanged.
    if node[0] == :method_add_arg && node[1].is_a?(Array) && %i[fcall call].include?(node[1][0])
      collect_assertion_kinds_expanded(node[1], results, values, visiting, depth, node[2], scope, pending_never)
      collect_assertion_kinds_expanded(node[2], results, values, visiting, depth, nil, scope)
    elsif node[0] == :call && ident_name(node[3]) == "never"
      collect_assertion_kinds_expanded(node[1], results, values, visiting, depth, nil, scope, true)
    else
      node.each do |child|
        collect_assertion_kinds_expanded(child, results, values, visiting, depth, nil, scope) if child.is_a?(Array)
      end
    end
  end

  PREDICATE_FORMS = { "must_be" => "assert_predicate", "wont_be" => "refute_predicate" }.freeze
  NIL_PREDICATE_FORMS = { "must_be" => "assert_nil", "wont_be" => "refute_nil" }.freeze

  def probatio_jack(name, list)
    return nil unless @probatio && name == "assert" && list && list.length > 1
    list.any? { |arg| arg.is_a?(Array) && arg[0] == :regexp_literal } ? "assert_match" : "assert_equal"
  end

  def predicate_operator?(list)
    op = list&.[](1)
    op.is_a?(Array) && op[0] == :symbol_literal && op.flatten.any? { |t| t.is_a?(String) && t.end_with?("?") }
  end

  def predicate_form(name, list)
    return name unless list&.length == 1
    nil_pred = list[0].is_a?(Array) && list[0][0] == :symbol_literal && list[0].flatten.include?("nil?")
    (nil_pred ? NIL_PREDICATE_FORMS : PREDICATE_FORMS).fetch(name)
  end

  # Assertion method names whose comparable expected value is NOT the first
  # positional argument. `assert_includes(collection, member)` /
  # `refute_includes(...)` assert membership — the value is the second arg (the
  # member), lining up with trails' `expect(collection).toContain(member)`.
  INCLUDES_ASSERTIONS = %w[
    assert_includes assert_not_includes refute_includes
  ].freeze

  # The expected-value argument node for a `name` assertion, from its arg list
  # node (`:arg_paren` or `:args_add_block`), or nil. Index 0 for most mapped
  # assertions; index 1 for the `*_includes` membership family.
  def expected_arg(args_node, name)
    list = positional_args(args_node)
    return nil unless list
    idx = INCLUDES_ASSERTIONS.include?(name) ? 1 : 0
    list[idx]
  end

  # Positional argument nodes from an `:arg_paren` / `:args_add_block` wrapper, or
  # nil when the shape isn't a plain positional list.
  def mock_expect_args?(args)
    list = positional_args(args)
    return false unless list && list.length >= 2
    list[0].is_a?(Array) && list[0][0] == :symbol_literal &&
      !(list[1].is_a?(Array) && %i[symbol_literal array hash bare_assoc_hash].include?(list[1][0]))
  end

  def positional_args(node)
    return nil unless node.is_a?(Array)
    inner = node[0] == :arg_paren ? node[1] : node
    return nil unless inner.is_a?(Array) && inner[0] == :args_add_block
    inner[1].is_a?(Array) ? inner[1] : nil
  end

  # Normalize a literal argument node to a tagged token shared with the TS twin
  # (extract-ts-core.ts literalToken): `n:<num>` int/float (incl. negative),
  # `s:<text>` string, `y:<name>` symbol (compare folds it to the string token,
  # except against a data-position `Symbol.for("name")`), `b:true`/`b:false`, `x:nil`.
  # Anything else (variable, method call, array/hash/regex) → nil (non-literal).
  def literal_token(node)
    return nil unless node.is_a?(Array)
    case node[0]
    when :@int, :@float
      "n:#{node[1].delete('_')}"
    when :unary
      # `-3` / `-1.5` — unary minus over a numeric leaf; other unaries are non-literal.
      if node[1] == :-@ && node[2].is_a?(Array) && %i[@int @float].include?(node[2][0])
        "n:-#{node[2][1].delete('_')}"
      end
    when :string_literal
      content = extract_string_content(node)
      content ? "s:#{unescape_string_literal(content, double_quoted_literal?(node))}" : nil
    when :symbol_literal
      sym = node[1]
      return nil unless sym.is_a?(Array) && sym[0] == :symbol && sym[1].is_a?(Array)
      # An operator-named Symbol (`:+`, `:-`, `:<=>`) lexes as `[:@op, "+"]`,
      # which `ident_name` does not name — its name IS the operator text.
      # Without this arm `assert_equal :+, op.operator` yielded the EMPTY token
      # `s:`, which read as a value divergence against a port asserting `"+"`.
      name = sym[1][0] == :@op ? sym[1][1] : ident_name(sym[1])
      name ? "y:#{name}" : nil
    when :var_ref
      kw = node[1]
      if kw.is_a?(Array) && kw[0] == :@kw
        { "true" => "b:true", "false" => "b:false", "nil" => "x:nil" }[kw[1]]
      end
    end
  end

  ESCAPES = {
    "n" => "\n", "t" => "\t", "r" => "\r", "s" => " ",
    "a" => "\a", "b" => "\b", "e" => "\e", "f" => "\f", "v" => "\v"
  }.freeze

  def double_quoted_literal?(node)
    pos = first_tstring_pos(node)
    return true unless pos
    @quote_styles.fetch(pos, :double) == :double
  end

  def build_quote_styles(source)
    styles = {}
    open_stack = []
    heredocs = []
    Ripper.lex(source).each do |pos, type, tok, _state|
      case type
      when :on_tstring_beg, :on_words_beg, :on_qwords_beg,
           :on_symbols_beg, :on_qsymbols_beg, :on_regexp_beg, :on_backtick
        open_stack.push(delimiter_style(tok))
      when :on_symbeg
        # A bare symbol (`:foo`, token ":") has no closing token; only the
        # quoting forms (`:"..."`, `:'...'`, `%s(...)`) close with tstring_end.
        open_stack.push(delimiter_style(tok)) unless tok == ":"
      when :on_tstring_end, :on_label_end, :on_regexp_end
        open_stack.pop
      when :on_heredoc_beg
        heredocs.push(delimiter_style(tok))
      when :on_heredoc_end
        heredocs.shift
      when :on_tstring_content
        styles[pos] = open_stack.last || heredocs.first || :double
      end
    end
    styles
  end

  def delimiter_style(tok)
    return :single if tok.start_with?("'", ":'")
    return :single if tok.match?(/\A%[qwis]/)
    return :single if tok.start_with?("<<") && tok.include?("'")
    :double
  end

  def first_tstring_pos(node)
    return nil unless node.is_a?(Array)
    return node[2] if node[0] == :@tstring_content
    node.each do |child|
      next unless child.is_a?(Array)
      pos = first_tstring_pos(child)
      return pos if pos
    end
    nil
  end

  def escape_byte(escape)
    escape.start_with?("\\x") ? escape[2..].to_i(16) : escape[1..].to_i(8)
  end

  def unescape_string_literal(text, double_quoted = true)
    return text.gsub(/\\([\\'])/, '\\1') unless double_quoted

    text = text.gsub(/\\\\|(?:\\(?:x[0-9a-fA-F]{1,2}|[0-7]{1,3}))+/) do |run|
      next run if run == "\\\\"
      escapes = run.scan(/\\(?:x[0-9a-fA-F]{1,2}|[0-7]{1,3})/)
      escapes.chunk_while { |a, b| escape_byte(a) > 0x7F && escape_byte(b) > 0x7F }.map do |group|
        bytes = group.map { |escape| escape_byte(escape) }
        decoded = bytes.pack("C*").force_encoding(Encoding::UTF_8)
        bytes.all? { |b| b > 0x7F } && decoded.valid_encoding? ? decoded : group.join
      end.join
    end
    text.gsub(/\\(u\{[0-9a-fA-F ]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{1,2}|[0-7]{1,3}|.)/m) do
      seq = Regexp.last_match(1)
      if seq.start_with?("u{")
        seq[2..-2].split.map { |cp| cp.to_i(16).chr(Encoding::UTF_8) }.join
      elsif seq.start_with?("u")
        seq[1..].to_i(16).chr(Encoding::UTF_8)
      elsif seq.start_with?("x")
        seq[1..].to_i(16).chr(Encoding::UTF_8)
      elsif seq.match?(/\A[0-7]+\z/)
        seq.to_i(8).chr(Encoding::UTF_8)
      else
        ESCAPES.fetch(seq, seq)
      end
    end
  end

  # ---- String extraction helpers ----

  def extract_first_string(args)
    return nil unless args.is_a?(Array)
    unescape_name_quotes(traverse_for_string(args), double_quoted_literal?(args))
  end

  def extract_string_from_arg_paren(args)
    return nil unless args.is_a?(Array)
    unescape_name_quotes(traverse_for_string(args), double_quoted_literal?(args))
  end

  def unescape_name_quotes(name, double_quoted = true)
    quote = double_quoted ? /\\(['"\\])/ : /\\(['\\])/
    return name unless name&.match?(quote)
    unescaped = name.gsub(quote, '\\1')
    @interpolated_names[unescaped] = @interpolated_names.delete(name).gsub(quote, '\\1') if @interpolated_names&.key?(name)
    unescaped
  end

  def traverse_for_string(node)
    return nil unless node.is_a?(Array)

    case node[0]
    when :string_literal
      extract_string_content(node)
    when :string_concat
      left = traverse_for_string(node[1])
      right = traverse_for_string(node[2])
      left && right ? left + right : nil
    when :binary
      return traverse_children_for_string(node) unless node[2] == :+
      left = traverse_for_string(node[1])
      right = traverse_for_string(node[3])
      left && right ? left + right : nil
    when :@tstring_content
      node[1]
    else
      traverse_children_for_string(node)
    end
  end

  def traverse_children_for_string(node)
    node.each do |child|
      if child.is_a?(Array)
        result = traverse_for_string(child)
        return result if result
      end
    end
    nil
  end

  INTERPOLATION_PLACEHOLDER = "<expr>"

  def extract_string_content(node)
    return nil unless node.is_a?(Array)
    if node[0] == :string_literal
      content = node[1]
      if content.is_a?(Array) && content[0] == :string_content
        parts = content[1..]
        if double_quoted_literal?(node)
          parts = parts.map { |p|
            next p unless p.is_a?(Array) && p[0] == :@tstring_content
            [p[0], p[1].gsub("\\\n", ""), *p[2..]]
          }
        end
        blanked = parts.map { |p| p.is_a?(Array) && p[0] == :@tstring_content ? p[1] : "" }.join
        if @interpolated_names && parts.any? { |p| p.is_a?(Array) && p[0] == :string_embexpr }
          @interpolated_names[blanked] = parts.map { |p|
            next "" unless p.is_a?(Array)
            p[0] == :@tstring_content ? p[1] : (p[0] == :string_embexpr ? INTERPOLATION_PLACEHOLDER : "")
          }.join
        end
        return blanked
      end
    end
    nil
  end

  # ---- Block walking ----

  def walk_block_body(node)
    # For :command nodes like `describe "foo" do ... end`,
    # we need to find the do_block or brace_block
    # The block is typically the last element or found in the args
    node.each { |child| walk(child) if child.is_a?(Array) }
  end

  def walk_children(node)
    return unless node.is_a?(Array)
    node.each { |child| walk(child) if child.is_a?(Array) }
  end

  def walk_body(node)
    return unless node.is_a?(Array)
    if node[0] == :bodystmt || node[0] == :body_stmt
      node.each { |child| walk(child) if child.is_a?(Array) }
    else
      walk(node)
    end
  end

  # ---- General helpers ----

  def extract_line(node)
    (find_line(node) || 0) + @line_offset
  end

  def find_line(node)
    return nil unless node.is_a?(Array)
    # Ripper stores location as [line, col] in leaf nodes
    if node.length == 3 && node[2].is_a?(Array) && node[2].length == 2 &&
       node[2][0].is_a?(Integer) && node[2][1].is_a?(Integer)
      return node[2][0]
    end
    node.each do |child|
      if child.is_a?(Array)
        result = find_line(child)
        return result if result
      end
    end
    nil
  end

  def const_name(node)
    return nil unless node.is_a?(Array)
    case node[0]
    when :@const
      node[1]
    when :const_ref
      const_name(node[1])
    when :const_path_ref
      left = const_name(node[1])
      right = const_name(node[2])
      [left, right].compact.join("::")
    when :top_const_ref
      const_name(node[1])
    when :var_ref
      const_name(node[1])
    else
      nil
    end
  end

  # First constant referenced in an arg list — the module name in
  # `include SomeModule` (`[:args_add_block, [[:var_ref, [:@const, ...]]], …]`).
  def const_name_from_args(args)
    return nil unless args.is_a?(Array)
    if %i[var_ref const_ref const_path_ref top_const_ref].include?(args[0])
      return const_name(args)
    end
    args.each do |child|
      if child.is_a?(Array)
        result = const_name_from_args(child)
        return result if result
      end
    end
    nil
  end

  def ident_name(node)
    return nil if node.nil?
    return node if node.is_a?(String)
    if node.is_a?(Array)
      return node[1] if node[0] == :@ident
      return node[1] if node[0] == :@const
      return node[1] if node[0] == :@kw
    end
    nil
  end
end

# ---- Main ----

ACTIONDISPATCH_FOREIGN_DIRS = %w[controller abstract].freeze

def select_package_test_files!(pkg_name, pkg_dir, test_files)
  # For activerecord, exclude arel test files (handled by arel package)
  if pkg_name == "activerecord"
    arel_dir = File.join(pkg_dir, "arel")
    test_files.reject! { |f| f.start_with?(arel_dir) }
    # `test/activejob/` sits beside `test/cases/` and is recorded as
    # `../activejob/<file>`; rubyToConventionTs strips that prefix.
    test_files.concat(Dir.glob(File.join(pkg_dir, "..", "activejob", "*_test.rb")))
  end

  if pkg_name == "actiondispatch"
    dirs = ACTIONDISPATCH_FOREIGN_DIRS.map { |d| File.join(pkg_dir, d, "") }
    test_files.reject! { |f| dirs.any? { |d| f.start_with?(d) } }
  end

  # For actioncontroller, include only controller/ files
  if pkg_name == "actioncontroller"
    controller_dir = File.join(pkg_dir, "controller")
    test_files.select! { |f| f.start_with?(controller_dir) }
  end

  # The monorepo's one test/ dir covers both gems; helper_test.rb and
  # engine_rake_tasks_test.rb exercise vite_rails, the rest vite_ruby.
  if pkg_name == "vite-assets"
    test_files.reject! { |f| %w[helper_test.rb engine_rake_tasks_test.rb].include?(File.basename(f)) }
  end

  if pkg_name == "vite-trails"
    test_files.select! { |f| %w[helper_test.rb engine_rake_tasks_test.rb].include?(File.basename(f)) }
  end

  test_files.concat(Dir.glob(File.join(pkg_dir, "test.rb"))) if pkg_name == "erubi"

  if pkg_name == "trails-i18n"
    test_files.concat(Dir.glob(File.join(pkg_dir, "unit", "{pluralization,transliteration}", "*.rb")))
  end

  test_files.replace(Dir.glob(File.join(pkg_dir, "event.rb"))) if pkg_name == "logstash-event"

  if pkg_name == "solid-cache"
    test_files.reject! { |f| f.include?("/unit/behaviors/") }
    included = test_files.flat_map { |f| File.read(f).scan(/^\s*include\s+(\w+Behavior)\b/).flatten }
    behaviors = Dir.glob(File.join(pkg_dir, "unit", "behaviors_rails_8_0", "*_behavior.rb"))
    test_files.concat(behaviors.select { |f| File.read(f).scan(/^\s*module\s+(\w+Behavior)\b/).flatten.intersect?(included) })
  end

  test_files.concat(Dir.glob(File.join(pkg_dir, "warden", "scoped_session_serializer.rb"))) if pkg_name == "warden"

  if pkg_name == "tzinfo"
    test_files.reject! { |f| File.basename(f) == "test_utils.rb" }
    test_files.concat(Dir.glob(File.join(pkg_dir, "**", "tc_*.rb")))
  end
  test_files
end

UNEXPANDED_LOOP_REASONS = {
}.freeze

def package_test_files(pkg_name, pkg_dir)
  test_files = Dir.glob(File.join(pkg_dir, "**", "*_test.rb")) +
               Dir.glob(File.join(pkg_dir, "**", "test_*.rb")) +
               Dir.glob(File.join(pkg_dir, "**", "spec_*.rb")) +
               Dir.glob(File.join(pkg_dir, "**", "behaviors", "*_behavior.rb")) +
               Dir.glob(File.join(pkg_dir, "**", "*_spec.rb"))
  package_extra_test_dirs.fetch(pkg_name, []).each do |extra_dir|
    test_files.concat(Dir.glob(File.join(extra_dir, "**", "*_test.rb")))
    test_files.concat(Dir.glob(File.join(extra_dir, "**", "*.rb")).select { |f| shared_example_file?(f) })
  end
  test_files.uniq!

  select_package_test_files!(pkg_name, pkg_dir, test_files)
end

# A file under `shared/`, or one that is no spec itself and defines a `shared_examples` group.
def shared_example_file?(file)
  return true if file.include?("#{File::SEPARATOR}shared#{File::SEPARATOR}")
  !file.end_with?("_spec.rb", "_test.rb") && File.read(file).match?(/^\s*(?:RSpec\.)?shared_examples(?:_for)?\b/)
end

GEM_BEHAVIOR_TEST_RENAMES = {
  "solid-cache" => { "ttl is not updated" => "ttl isnt updated" },
}.freeze

def run
  package_dirs = package_test_dirs

  # Validate per-package paths (the JSON manifest may include paths the user
  # hasn't fetched yet, e.g. a fresh checkout that skipped pnpm vendor:fetch).
  package_dirs.each do |pkg, dir|
    next if File.directory?(dir)
    abort "Test directory for #{pkg} not found at #{dir}. Run `pnpm vendor:fetch` first."
  end

  FileUtils.mkdir_p(OUTPUT_DIR)

  manifest = {
    source: "ruby",
    generatedAt: Time.now.utc.iso8601,
    packages: {},
  }

  package_dirs.each do |pkg_name, pkg_dir|
    if (cached = EXTRACTION_CACHE.read(pkg_name))
      manifest[:packages][pkg_name] = cached
      next
    end

    extractor = TestExtractor.new

    # Find test files, excluding arel tests from the activerecord package
    # (they belong to the arel package)
    # Shared test-behavior mixins define their `test` blocks in a module and
    # match none of the three name patterns above; process_module /
    # flush_collected_modules materialize them once the file is scanned.
    test_files = package_test_files(pkg_name, pkg_dir)

    # For ruby-compat, include only the specs for surface the package ports.
    # `pkg_dir` is ruby/spec's `spec/ruby`; vendor/sources.ts carries why the
    # selection is scoped, how it grows, and why an unported spec is not a gap.
    if pkg_name == "ruby-compat"
      # Shared bodies are not named `*_spec.rb`, so the globs above miss them,
      # and they sit in either of two locations (see RUBY_COMPAT_SPECS).
      test_files = RUBY_COMPAT_SPECS.flat_map do |type, members|
        Dir.glob(File.join(pkg_dir, "core", type, "shared", "*.rb")) +
          Dir.glob(File.join(pkg_dir, "shared", type, "*.rb")) +
          members.map { |m| File.join(pkg_dir, "core", type, "#{m}_spec.rb") }
      end
      test_files += RUBY_COMPAT_LIBRARY_SPECS.flat_map do |library, members|
        Dir.glob(File.join(pkg_dir, "library", library, "shared", "*.rb")) +
          members.map { |m| File.join(pkg_dir, "library", library, "#{m}_spec.rb") }
      end
      test_files.uniq!
    end

    # Apply skip patterns
    test_files.reject! do |filepath|
      SKIP_PATTERNS.any? { |pattern| filepath =~ pattern }
    end

    test_files.sort!

    puts "Processing #{pkg_name}: #{test_files.length} test files..."

    # Shared bodies first: `it_behaves_like` resolves against a registry the
    # definition has to be in already, and the definition is in another file.
    shared, callers = test_files.partition { |f| shared_example_file?(f) }
    (shared + callers).each do |filepath|
      extractor.process_file(filepath, pkg_dir)
    end

    renames = GEM_BEHAVIOR_TEST_RENAMES.fetch(pkg_name, {})
    extractor.test_files.each do |f|
      f[:testCases].each { |tc| tc[:description] = renames.fetch(tc[:description], tc[:description]) }
    end

    manifest[:packages][pkg_name] = EXTRACTION_CACHE.write(pkg_name, {
      files: extractor.test_files,
      totalTests: extractor.test_files.sum { |f| f[:testCount] },
      unexpandedLoops: extractor.unexpanded_loops.uniq.sort,
    })
  end

  manifest[:packages].each do |pkg_name, package|
    gated = package[:files].sum { |f| f[:testCases].count { |t| t[:gate] } }
    suffix = gated.positive? ? " (#{gated} adapter/feature-gated)" : ""
    puts "  #{pkg_name}: #{package[:files].length} files, #{package[:totalTests]} tests#{suffix}"

    generated = package[:files].sum { |f| f[:testCases].count { |t| t[:style] == "define_method" } }
    puts "  #{pkg_name}: #{generated} tests from define_method loops" if generated.positive?
    listed = UNEXPANDED_LOOP_REASONS.fetch(pkg_name, {})
    unlisted = package.delete(:unexpandedLoops).reject { |loc| listed.key?(loc) }
    puts "  #{pkg_name}: #{listed.length} define_method loops listed as not expandable" if listed.any?
    unless unlisted.empty?
      puts "  #{pkg_name}: #{unlisted.length} define_method loops not statically expandable:"
      unlisted.each { |loc| puts "    #{loc}" }
    end
  end

  # Print summary
  total = manifest[:packages].values.sum { |p| p[:totalTests] }
  files = manifest[:packages].values.sum { |p| p[:files].length }
  gated = manifest[:packages].values.sum { |p| p[:files].sum { |f| f[:testCases].count { |t| t[:gate] } } }
  puts "\nTotal: #{total} tests across #{files} files (#{gated} adapter/feature-gated)"

  output_path = File.join(OUTPUT_DIR, "rails-tests.json")
  File.write(output_path, JSON.pretty_generate(manifest))
  puts "Written to #{output_path}"
end

run if __FILE__ == $PROGRAM_NAME
