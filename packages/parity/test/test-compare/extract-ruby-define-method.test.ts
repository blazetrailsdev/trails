import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const HERE = __dirname;
const RUBY_SCRIPT = path.join(HERE, "../../lib/test-compare/extract-ruby-tests.rb");

interface Extracted {
  cases: Array<{ description: string; style: string; line: number; assertionCount: number }>;
  unexpandedLoops: string[];
}

const BARE_CLASS: [string, string] = ["class FooTest < ActiveSupport::TestCase", "end"];
const NAMESPACED: [string, string] = [
  "module Arel\n  module Visitors\n    class TestDot < Arel::Test",
  "    end\n  end\nend",
];

function extract(body: string, wrap: [string, string] = BARE_CLASS): Extracted {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "define-method-rb-"));
  try {
    const rel = "cases/foo_test.rb";
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, `${wrap[0]}\n${body}\n${wrap[1]}\n`);
    const driver = `
      require_relative ${JSON.stringify(RUBY_SCRIPT)}
      require "json"
      ex = TestExtractor.new
      ex.process_file(File.join(${JSON.stringify(dir)}, ${JSON.stringify(rel)}), ${JSON.stringify(dir)})
      cases = ex.test_files.flat_map { |f| f[:testCases] }
        .map { |tc|
          { description: tc[:description], style: tc[:style], line: tc[:line], assertionCount: tc[:assertionCount] }
        }
      puts JSON.generate({ cases: cases, unexpandedLoops: ex.unexpanded_loops })
    `;
    return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe("Ruby extractor define_method loop expansion", () => {
  it("expands a constant array whose name interpolates klass.name.gsub", () => {
    const { cases, unexpandedLoops } = extract(
      `
      [
        Nodes::Sum,
        Arel::Nodes::Exists,
      ].each do |klass|
        define_method("test_#{klass.name.gsub('::', '_')}") do
          assert_equal 1, 1
        end
      end
`,
      NAMESPACED,
    );
    expect(cases.map((c) => c.description)).toEqual(["Arel Nodes Sum", "Arel Nodes Exists"]);
    expect(cases.every((c) => c.style === "define_method")).toBe(true);
    expect(unexpandedLoops).toEqual([]);
  });

  it("takes the right operand of || for a nil or false element", () => {
    const { cases, unexpandedLoops } = extract(`
  ["UTF-8", nil, false].each do |charset|
    define_method("test_when_#{charset || 'nil'}") do
      assert_equal 1, 1
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual(["when UTF-8", "when nil", "when nil"]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("still reports a bare interpolation of a nil element", () => {
    const { unexpandedLoops } = extract(`
  ["UTF-8", nil].each do |charset|
    define_method("test_when_#{charset}") do
      assert_equal 1, 1
    end
  end
`);
    expect(unexpandedLoops).toHaveLength(1);
  });

  it("takes a constant path as written when no namespace encloses the test class", () => {
    const { cases } = extract(`
  [Nodes::Sum, ::Top::Level].each do |klass|
    define_method("test_#{klass.name.gsub('::', '_')}") do
      assert_equal 1, 1
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual(["Nodes Sum", "Top Level"]);
  });

  it("expands %w and %i word arrays, including the paren-less define_method form", () => {
    const { cases } = extract(`
  %w(file data).each do |method|
    define_method "test_send_#{method}_status" do
      assert_not_nil process(method)
    end
  end
  %i(plurals singulars).each do |scope|
    define_method("test_clear_inflections_with_#{scope}") do
      assert_equal 1, 1
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual([
      "send file status",
      "send data status",
      "clear inflections with plurals",
      "clear inflections with singulars",
    ]);
  });

  it("expands a dynamic-symbol name and skips a generated non-test method", () => {
    const { cases } = extract(`
  [:a, :b].each do |name|
    define_method(:"test_to_regexp_#{name}") do
      assert_equal 1, 1
    end
    define_method("helper_#{name}") { 1 }
  end
`);
    expect(cases.map((c) => c.description)).toEqual(["to regexp a", "to regexp b"]);
  });

  it("reports a loop whose element values are not static literals", () => {
    const { cases, unexpandedLoops } = extract(`
  [ :all, [] ].each do |scope|
    define_method("test_clear_inflections_with_#{scope}") do
      assert_equal 1, 1
    end
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toEqual(["cases/foo_test.rb:3"]);
  });

  it("reports a loop whose name interpolation is not statically evaluable", () => {
    const { cases, unexpandedLoops } = extract(`
  [:a, :b].each do |path|
    define_method(:"test_names_#{path.upcase}") do
      assert_equal 1, 1
    end
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toEqual(["cases/foo_test.rb:3"]);
  });

  it("reports a loop whose receiver is not a literal array", () => {
    const { cases, unexpandedLoops } = extract(`
  ActiveSupport::Inflector.inflections.uncountable.each do |word|
    define_method "test_uncountability_of_#{word}" do
      assert_equal 1, 1
    end
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toEqual(["cases/foo_test.rb:3"]);
  });

  it("expands a hash literal receiver, one case per pair", () => {
    const { cases, unexpandedLoops } = extract(`
  {
    "/:controller(/:action)" => %r{a},
    "/:controller/foo"       => %r{b},
  }.each do |path, expected|
    define_method(:"test_to_regexp_#{Regexp.escape(path)}") do
      assert_equal expected, path
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual([
      "to regexp /:controller\\(/:action\\)",
      "to regexp /:controller/foo",
    ]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("expands a hash literal receiver whose name reads the bound hash value", () => {
    const { cases, unexpandedLoops } = extract(`
  {
    "/content"      => { controller: "content" },
    "/content/list" => { controller: "content", action: "list" },
  }.each do |request_path, expected|
    define_method("test_recognize_#{expected.keys.map(&:to_s).join('_')}") do
      assert_equal 1, 1
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual([
      "recognize controller",
      "recognize controller action",
    ]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("expands a hash literal receiver whose block destructures the value", () => {
    const { cases, unexpandedLoops } = extract(`
  {
    segment: ["/a", { segment: "a" }],
    splat: ["/b", { splat: "b" }]
  }.each do |name, (request_path, expected)|
    define_method("test_recognize_#{name}") do
      assert_equal 1, 1
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual(["recognize segment", "recognize splat"]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("reports a hash literal receiver whose name reads an unresolved value", () => {
    const { cases, unexpandedLoops } = extract(`
  { "/:controller" => /a/ }.each do |path, expected|
    define_method(:"test_to_regexp_#{expected}") do
      assert_equal 1, 1
    end
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toEqual(["cases/foo_test.rb:3"]);
  });

  it("expands a same-file constant hash receiver", () => {
    const { cases, unexpandedLoops } = extract(`
  CASES = {
    "&" => '\\u0026',
    ">" => '\\u003e',
  }

  CASES.each do |given, expected|
    define_method "test_json_escape_#{expected.gsub(/\\W/, '')}" do
      assert_equal expected, json_escape(given)
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual(["json escape u0026", "json escape u003e"]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("expands a constant array of operator symbols", () => {
    const { cases, unexpandedLoops } = extract(`
  ARRAY_DELEGATES = [
    :+, :[], :|, :all?,
  ]

  ARRAY_DELEGATES.each do |method|
    define_method "test_delegates_#{method}_to_Array" do
      assert_respond_to target, method
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual([
      "delegates + to Array",
      "delegates [] to Array",
      "delegates | to Array",
      "delegates all? to Array",
    ]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("expands an each loop nested inside the outer loop", () => {
    const { cases, unexpandedLoops } = extract(`
  %w(controller response).each do |variable|
    %w(get post).each do |method|
      define_method("test_#{variable}_missing_for_#{method}_raises_error") do
        assert_equal 1, 1
      end
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual([
      "controller missing for get raises error",
      "controller missing for post raises error",
      "response missing for get raises error",
      "response missing for post raises error",
    ]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("reports a nested loop whose receiver is a runtime value", () => {
    const { cases, unexpandedLoops } = extract(`
  %w(controller response).each do |variable|
    Encoding.list.each do |encoding|
      define_method("test_#{variable}_#{encoding.name}") do
        assert_equal 1, 1
      end
    end
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toEqual(["cases/foo_test.rb:3"]);
  });

  it("expands each_with_index over destructured rows, one arm per element", () => {
    const { cases, unexpandedLoops } = extract(`
  [
    ["/a", [{ id: Model.new("1") }]],
    ["/b", [{ action: "index" }, { year: 2009 }, "/b"]],
  ].each_with_index do |(url, params), i|
    if params.length > 1
      define_method("test_#{url.gsub(/\\W/, '_')}_#{i}") do
        assert_equal url, controller.url_for(params.first)
      end
    else
      define_method("test_#{url.gsub(/\\W/, '_')}_#{i}") do
        assert_equal url, url_for(params.first)
      end
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual([" b 1", " a 0"]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("expands a hash constant whose unresolved key the name never reads", () => {
    const { cases, unexpandedLoops } = extract(`
  CASES = { "a" => "A", SafeBuffer.new("b") => "B" }

  CASES.each_with_index do |(before, after), index|
    define_method "test_titleize_#{index}" do
      assert_equal after, before.titleize
    end
  end

  CASES.each do |before, after|
    define_method "test_named_#{before}" do
      assert_equal after, before.titleize
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual(["titleize 0", "titleize 1"]);
    expect(unexpandedLoops).toEqual(["cases/foo_test.rb:11"]);
  });

  it("expands a name that picks between a literal and the element on kind_of?", () => {
    const { cases, unexpandedLoops } = extract(`
  [ :all, [] ].each do |scope|
    ActiveSupport::Inflector.inflections do |inflect|
      define_method("test_clear_inflections_with_#{scope.kind_of?(Array) ? "no_arguments" : scope}") do
        inflect.clear(*scope)
      end
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual([
      "clear inflections with all",
      "clear inflections with no arguments",
    ]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("reports a ternary name whose condition is not a kind_of? test on the element", () => {
    const { cases, unexpandedLoops } = extract(`
  [ :all, [] ].each do |scope|
    define_method("test_clear_#{scope.empty? ? "no_arguments" : scope}") do
    end
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toHaveLength(1);
  });

  it("neither expands nor reports a loop that generates ordinary helpers", () => {
    const { cases, unexpandedLoops } = extract(`
  (1..3).each do |i|
    define_method "fail_#{i}" do
      render plain: i.to_s
    end
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("leaves a non-define_method each block to the ordinary walk", () => {
    const { cases, unexpandedLoops } = extract(`
  [:a, :b].each do |name|
    puts name
  end

  def test_ordinary
    assert_equal 1, 1
  end
`);
    expect(cases.map((c) => [c.description, c.style])).toEqual([["ordinary", "def_test"]]);
    expect(unexpandedLoops).toEqual([]);
  });
});

describe("Ruby extractor class_eval heredoc loop expansion", () => {
  it("expands a %w loop whose body class_evals a heredoc defining a test", () => {
    const { cases, unexpandedLoops } = extract(`
  %w( references includes
      preload ).each do |method|
    class_eval <<~RUBY
      def test_no_arguments_to_#{method}_raise_errors
        error = assert_raises(ArgumentError) { Topic.#{method}() }
        assert_equal "The method .#{method}() must contain arguments.", error.message
      end
    RUBY
  end
`);
    expect(cases).toEqual(
      ["references", "includes", "preload"].map((method) => ({
        description: `no arguments to ${method} raise errors`,
        style: "def_test",
        line: 6,
        assertionCount: 2,
      })),
    );
    expect(unexpandedLoops).toEqual([]);
  });

  it("expands a parenthesised class_eval holding several defs and escaped quotes", () => {
    const { cases, unexpandedLoops } = extract(`
  %w{upcase downcase}.each do |method|
    class_eval(<<-EOTESTS, __FILE__, __LINE__ + 1)
      def test_#{method}_bang_should_return_self
        assert_equal 1, proxy.public_send("#{method}!"), \\"#{method} failed\\"
      end

      def test_#{method}_bang_should_change
        assert_not_equal 1, 2
      end
    EOTESTS
  end
`);
    expect(cases.map((c) => [c.description, c.line])).toEqual([
      ["upcase bang should return self", 5],
      ["upcase bang should change", 9],
      ["downcase bang should return self", 5],
      ["downcase bang should change", 9],
    ]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("reports a class_eval loop whose receiver is not a literal array", () => {
    const { cases, unexpandedLoops } = extract(`
  METHODS.call.each do |method|
    class_eval <<~RUBY
      def test_#{method}_works
        assert true
      end
    RUBY
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toEqual(["cases/foo_test.rb:3"]);
  });

  it("leaves a class_eval loop that defines no test to the ordinary walk", () => {
    const { cases, unexpandedLoops } = extract(`
  %w(a b).each do |name|
    class_eval <<~RUBY
      def #{name}_helper; end
    RUBY
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("expands tzinfo's negative literals, upto, test_encodings and |(a, b)| rows", () => {
    const { cases, unexpandedLoops } = extract(`
  [-1, 0].each do |transition_at|
    define_method "test_transition_at_#{transition_at}" do
      assert_equal 1, 1
    end
  end
  0.upto(1) do |n|
    define_method("test_subsequent_rules_#{n}_args") do
      assert_equal 1, 1
    end
  end
  test_encodings('ISO-8859-1', 'UTF-8').each do |encoding|
    define_method("test_get_with_#{encoding.to_method}_encoded_code") do
      assert_equal 1, 1
    end
  end
  [[:time, Time.utc(2016)], [:time_like, TimeLike.new(1)]].each do |(type, input)|
    define_method("test_for_#{type}") do
      assert_equal 1, 1
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual([
      "transition at -1",
      "transition at 0",
      "subsequent rules 0 args",
      "subsequent rules 1 args",
      "get with iso 8859 1 encoded code",
      "get with utf 8 encoded code",
      "for time",
      "for time like",
    ]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("still reports a name that interpolates a computed cell", () => {
    const { cases, unexpandedLoops } = extract(`
  [['West1', -HOUR]].each do |(tz_string, offset)|
    define_method "test_offset_#{offset}" do
      assert_equal 1, 1
    end
  end
`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toHaveLength(1);
  });

  it("expands tzinfo's ternaries over nil, boolean and == cells", () => {
    const { cases, unexpandedLoops } = extract(`
  ['UTF-8', nil].each do |encoding|
    define_method("test_enc_#{encoding ? encoding.downcase.gsub('-', '_') : 'nil'}") do
      assert_equal 1, 1
    end
  end
  [[false, 'A'], [true, 'B']].each do |(isdst, abbreviation)|
    define_method "test_#{isdst ? 'dst' : 'std'}_#{abbreviation}" do
      assert_equal 1, 1
    end
  end
  [[2020, 29], [2021, 28]].each do |(year, expected_day)|
    define_method "test_#{expected_day == 29 ? '' : 'non_'}leap_year_#{year}" do
      assert_equal 1, 1
    end
  end
`);
    expect(cases.map((c) => c.description)).toEqual([
      "enc utf 8",
      "enc nil",
      "std A",
      "dst B",
      "leap year 2020",
      "non leap year 2021",
    ]);
    expect(unexpandedLoops).toEqual([]);
  });
});

describe("Ruby extractor define_method loops (tzinfo forms)", () => {
  it("expands a constant table with computed cells", () => {
    const { cases, unexpandedLoops } = extract(`
  HOUR = 3600
  ROWS = [
    ['West1', 'West', -HOUR],
    ['East-1', 'East', HOUR]
  ]

  ROWS.each do |(tz_string, abbrev, offset)|
    define_method "test_std_#{tz_string}" do
      assert_equal(offset, 1)
    end
  end`);
    expect(cases.map((c) => c.description)).toEqual(["std West1", "std East-1"]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("expands a name interpolating a local the loop body assigns", () => {
    const { cases, unexpandedLoops } = extract(`
  ['A1', 'B2'].each do |abbrev|
    ['', 'DST'].each do |suffix|
      tz_string = abbrev + suffix
      define_method "test_invalid_#{tz_string}" do
        assert(true)
      end
    end
  end`);
    expect(cases.map((c) => c.description)).toEqual([
      "invalid A1",
      "invalid A1DST",
      "invalid B2",
      "invalid B2DST",
    ]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("reports a + over integer cells instead of concatenating them", () => {
    const { cases, unexpandedLoops } = extract(`
  [[1, 2], [10, 20]].each do |(i, j)|
    x = i + j
    define_method "test_n_#{x}" do
      assert(true)
    end
  end`);
    expect(cases).toEqual([]);
    expect(unexpandedLoops).toHaveLength(1);
  });

  it("expands a name built by a same-file single-expression helper", () => {
    const { cases, unexpandedLoops } = extract(`
  class << self
    def append_time(rule, time)
      time ? "#{rule}/#{time}" : rule
    end
  end

  [[nil, 1], ['2', 2]].each do |(time, expected)|
    rule = append_time('J1', time)
    define_method "test_rule_#{rule}" do
      assert_equal(expected, 1)
    end
  end`);
    expect(cases.map((c) => c.description)).toEqual(["rule J1", "rule J1/2"]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("expands each_with_index over a bound cell and a nested Range", () => {
    const { cases, unexpandedLoops } = extract(`
  [[2020, [1, 2]]].each do |(year, days)|
    days.each_with_index do |expected_day, day_of_week|
      (1..2).each do |week|
        define_method "test_week_#{week}_dow_#{day_of_week}_year_#{year}" do
          assert_equal(expected_day, 1)
        end
      end
    end
  end`);
    expect(cases.map((c) => c.description)).toEqual([
      "week 1 dow 0 year 2020",
      "week 2 dow 0 year 2020",
      "week 1 dow 1 year 2020",
      "week 2 dow 1 year 2020",
    ]);
    expect(unexpandedLoops).toEqual([]);
  });

  it("collects a class-body define_method whose literal name holds an operator", () => {
    const { cases } = extract(`
  define_method("test_=~_operator_matches_against_code") do
    assert_equal(0, 0)
  end

  define_method "test_=~_operator_returns_nil_when_regexp_does_not_match" do
    assert_nil(nil)
  end

  define_method("helper_not_a_test") do
  end`);
    expect(cases.map((c) => [c.description, c.style])).toEqual([
      ["=~ operator matches against code", "define_method"],
      ["=~ operator returns nil when regexp does not match", "define_method"],
    ]);
  });
});

describe("Ruby extractor package test files", () => {
  it("does not count tzinfo's ts_all suite runners", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tzinfo-test-files-"));
    try {
      for (const rel of [
        "ts_all.rb",
        "ts_all_zoneinfo.rb",
        "test_utils.rb",
        "tc_country.rb",
        "data_sources/tc_country_info.rb",
      ]) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), "require_relative 'tc_country'\n");
      }
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        dir = ${JSON.stringify(dir)}
        puts package_test_files("tzinfo", dir).map { |f| f.delete_prefix(dir + "/") }.sort.join("\\n")
      `;
      const files = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }).trim().split("\n");
      expect(files).toEqual(["data_sources/tc_country_info.rb", "tc_country.rb"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
