import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeRailsKind } from "@blazetrails/app-parity/test-compare/assertion-kinds";

const RUBY_SCRIPT = path.join(__dirname, "../../lib/test-compare/extract-ruby-tests.rb");

function extractRuby<T>(src: string, collect: string, file = "spec_foo.rb"): T {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-forms-rb-"));
  try {
    fs.writeFileSync(path.join(dir, file), src);
    const driver = `
      require_relative ${JSON.stringify(RUBY_SCRIPT)}
      require "json"
      ex = TestExtractor.new
      ex.process_file(File.join(${JSON.stringify(dir)}, ${JSON.stringify(file)}), ${JSON.stringify(dir)})
      cases = ex.test_files.flat_map { |f| f[:testCases] }
      puts JSON.generate(${collect})
    `;
    return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const rubyTestCases = (src: string) =>
  extractRuby<Record<string, { count: number; kinds: string[] }>>(
    src,
    "cases.to_h { |tc| [tc[:description], { count: tc[:assertionCount], kinds: tc[:assertionKinds] }] }",
  );

const rubyTestPaths = (src: string) => extractRuby<string[]>(src, "cases.map { |tc| tc[:path] }");

describe("Ruby extractor minitest spec forms", () => {
  const cases = rubyTestCases(`
    describe Foo do
      it "predicates" do
        r.must_be :empty?
        r.wont_be :empty?
        r.wont_be :nil?
      end

      it "operators" do
        r.must_be :<, 3
      end

      it "block_is_expected with a block" do
        block_is_expected { get_token }.not_to raise_error
        block_is_expected { get_token }.to raise_error(ArgumentError)
        block_is_expected.to raise_error(ArgumentError)
      end

      it "any instance expectations" do
        expect_any_instance_of(Foo).to receive(:bar)
        allow_any_instance_of(Foo).to receive(:baz)
      end

      it "should_receive expectations" do
        io.should_receive(:close)
        io.should_receive(:read).with(1).and_return("a")
        io.should_not_receive :write
      end

      it "should be literals" do
        (a == b).should be true
        a.eql?(b).should be false
      end

      it "expect receivers" do
        expect(r).must_equal 1
        expect(r).must_be :<=, 2
      end
    end
  `);

  it("reads a one-operand must_be / wont_be as assert_predicate / refute_predicate", () => {
    expect(cases["predicates"]).toEqual({
      count: 3,
      kinds: ["assert_predicate", "refute_predicate", "refute_nil"],
    });
  });

  it("keeps must_be with an operand as an operator", () => {
    expect(cases["operators"]).toEqual({ count: 1, kinds: ["must_be"] });
  });

  it("reads block_is_expected with and without a block", () => {
    expect(cases["block_is_expected with a block"].kinds).toEqual([
      "expect_not_to_raise_error",
      "expect_to_raise_error",
      "expect_to_raise_error",
    ]);
  });

  it("counts expect_any_instance_of as a receive expectation and allow_any_instance_of as none", () => {
    expect(cases["any instance expectations"]).toEqual({ count: 1, kinds: ["expect_to_receive"] });
  });

  it("counts should_receive as an expectation", () => {
    expect(cases["should_receive expectations"]).toEqual({
      count: 3,
      kinds: ["should_receive", "should_receive", "should_not_receive"],
    });
  });

  it("reads should be true / should be false with a bare matcher argument", () => {
    expect(cases["should be literals"]).toEqual({
      count: 2,
      kinds: ["should_be_true", "should_be_false"],
    });
  });

  it("does not count the expect receiver of a must_* call", () => {
    expect(cases["expect receivers"]).toEqual({ count: 2, kinds: ["must_equal", "must_be"] });
  });
});

describe("Ruby extractor loop-member string escapes", () => {
  it("unescapes a double-quoted member before inspecting it into a test name", () => {
    const cases = rubyTestCases(`
      describe Foo do
        [ "\\n2018 +11", 'a\\nb' ].each do |s|
          it "parses #{s.inspect}" do
            expect(s).to eq(s)
          end
        end
      end
    `);
    expect(Object.keys(cases)).toEqual(['parses "\\n2018 +11"', 'parses "a\\\\nb"']);
  });
});

describe("Ruby extractor loop-member floats", () => {
  it("unrolls a Float member into the test name, inspected as a number", () => {
    const cases = rubyTestCases(`
      describe Foo do
        [ [ 1001.05, 'PT1001.05S' ] ].each do |source, target|
          it "turns numeric #{source.inspect} into ISO #{target.inspect}" do
            expect(source).to eq(source)
          end
        end
      end
    `);
    expect(Object.keys(cases)).toEqual(['turns numeric 1001.05 into ISO "PT1001.05S"']);
  });
});

describe("Ruby extractor undescribed examples", () => {
  it("names an example after its matcher, whichever way the expectation is spelled", () => {
    const cases = rubyTestCases(`
      describe Foo do
        it { should be_parseable }
        it { should_not have_missing(1) }
        it { is_expected.to respond_to(:x) }
        it { is_expected.not_to be_nil }
        it { is_expected.to_not be_empty }
        it { expect(x).to eq(1) }
        it { locale_file.should be_a_subset_of('rails/locale/en.yml') }
        it { locale_file.should_not be_named("x") }
      end
    `);
    expect(Object.keys(cases)).toEqual([
      "is expected to be_parseable",
      "is expected not to have_missing(1)",
      "is expected to respond_to(:x)",
      "is expected not to be_nil",
      "is expected not to be_empty",
      "expect(x).to eq(1)",
      "is expected to be_a_subset_of('rails/locale/en.yml')",
      'is expected not to be_named("x")',
    ]);
  });

  it("nests an rspec-its example under its attribute", () => {
    const paths = rubyTestPaths(`
      describe Foo do
        context "with defaults" do
          its(:site) { is_expected.to eq 'https://example.com' }
          its(:site) { is_expected.not_to be_nil }
          its("name.size") { should eq 3 }
          its([:key]) { is_expected.to eq 4 }
          its(["key"]) { is_expected.to eq 5 }
          its([:key, 0, true, nil]) { is_expected.to eq 7 }
          its :size do
            is_expected.to eq 6
          end
          its.each { |x| x }
        end
      end
    `);
    expect(paths).toEqual([
      "with defaults > site > is expected to eq 'https://example.com'",
      "with defaults > site > is expected not to be_nil",
      "with defaults > name.size > is expected to eq 3",
      "with defaults > [:key] > is expected to eq 4",
      'with defaults > ["key"] > is expected to eq 5',
      "with defaults > [:key, 0, true, nil] > is expected to eq 7",
      "with defaults > size > is expected to eq 6",
    ]);
  });

  it("inspects a number, nil and a String member apart", () => {
    const cases = rubyTestCases(`
      describe Foo do
        [1, 1_000, 10.0, nil, "1"].each do |count|
          it "detects #{count.inspect}" do
            rule.call(count).should == :one
          end
        end
      end
    `);
    expect(Object.keys(cases)).toEqual([
      "detects 1",
      "detects 1000",
      "detects 10.0",
      "detects nil",
      'detects "1"',
    ]);
  });
});

describe("Ruby extractor receiver expect", () => {
  const cases = rubyTestCases(`
    describe Foo do
      it "receiverless" do
        expect(x).to eq(1)
      end

      it "mock" do
        mock.expect(:call, nil)
        mock.expect :new, mock, [1]
      end

      it "receiver" do
        params.expect(person: [:name])
        @params.expect(:person)
        params.expect(:a, :b)
        assert_equal 1, x
      end
    end
  `);

  it("reads an escaped quote in a single-quoted name as the quote", () => {
    const named = rubyTestCases(`
      describe Foo do
        it 'doesn\\'t confuse sendmail' do
          expect(r).to eq 1
        end
      end
    `);
    expect(Object.keys(named)).toEqual(["doesn't confuse sendmail"]);
  });

  it("keeps a backslashed double quote in a single-quoted name", () => {
    const named = rubyTestCases(`
      describe Foo do
        it 'should handle |"Mikel \\"quotes\\" Lindsaar"|' do
          expect(r).to eq 1
        end
      end
    `);
    expect(Object.keys(named)).toEqual(['should handle |"Mikel \\"quotes\\" Lindsaar"|']);
  });

  it("reads an escaped quote in a double-quoted name as the quote", () => {
    const named = rubyTestCases(`
      describe Foo do
        it "should say it is the \\"same\\" as nil" do
          expect(r).to eq 1
        end
      end
    `);
    expect(Object.keys(named)).toEqual(['should say it is the "same" as nil']);
  });

  it("counts a receiver-less expect", () => {
    expect(cases["receiverless"].count).toBe(1);
  });

  it("counts a Minitest::Mock#expect", () => {
    expect(cases["mock"].count).toBe(2);
  });

  it("does not count Parameters#expect", () => {
    expect(cases["receiver"].count).toBe(1);
    expect(cases["receiver"].kinds).toEqual(["assert_equal"]);
  });
});

it("reads webrat's matchers as the assertions their ports make", () => {
  const { page } = rubyTestCases(`
    describe Foo do
      it "page" do
        assert_contain "a"
        assert_contain %r{a}
        assert_not_contain "a"
        assert_have_selector "a"
      end
    end
  `);
  expect(page.kinds.map(normalizeRailsKind)).toEqual(["includes", "match", "excludes", "notNil"]);
});

describe("Ruby extractor spec titles", () => {
  it("joins a title built from string literals with +", () => {
    const cases = rubyTestCases(`
      describe Foo do
        it 'reloads when no-cache present ' +
           'when allow_reload is set true' do
          assert true
        end
      end
    `);
    expect(Object.keys(cases)).toEqual([
      "reloads when no-cache present when allow_reload is set true",
    ]);
  });
});

describe("Ruby extractor probatio forms", () => {
  const body = `
      test "compares" do
        assert a
        assert a, 1
        assert a, /x/
      end
  `;

  it("reads a bare assert with two arguments as a comparison", () => {
    expect(rubyTestCases(`group Foo do${body}end`).compares.kinds).toEqual([
      "assert",
      "assert_equal",
      "assert_match",
    ]);
  });

  it("keeps Minitest's second argument a message", () => {
    expect(
      rubyTestCases(`class FooTest < ActiveSupport::TestCase${body}end`).compares.kinds,
    ).toEqual(["assert", "assert", "assert"]);
  });
});

describe("Ruby extractor implicit-subject should", () => {
  it("counts RSpec's `should matcher` on the implicit subject", () => {
    const { compares } = rubyTestCases(`
      describe Foo do
        it "compares" do
          should permit(user, post)
          should_not permit(user, other)
        end
      end
    `);
    expect(compares.kinds).toEqual(["should_permit", "should_not_permit"]);
  });

  it("counts `x.should satisfy { … }`, whose block is the matcher's", () => {
    const { compares } = rubyTestCases(`
      describe Foo do
        it "compares" do
          rule.should satisfy { |rule| rule.is_a?(Proc) }
        end
      end
    `);
    expect(compares.kinds).toEqual(["should_satisfy"]);
  });

  it("names an undescribed example by its whole matcher, over lines chained by a trailing dot", () => {
    const names = Object.keys(
      rubyTestCases(`
        describe Foo do
          it {
            should have_sent_email.
              from("a").
              to("b")
          }
        end
      `),
    );
    expect(names).toEqual(['is expected to have_sent_email.from("a").to("b")']);
  });
});

describe("Ruby extractor shared examples outside a shared directory", () => {
  it("reads them before their callers and expands them at each use", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-forms-shared-"));
    try {
      const write = (file: string, src: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
        fs.writeFileSync(path.join(dir, file), src);
      };
      write(
        "unit/a_spec.rb",
        "describe Foo do\n  it_behaves_like 'one-other forms language'\n  it_behaves_like 'cyrillic'\nend\n",
      );
      write(
        "unit/pluralization/one_other.rb",
        "shared_examples 'one-other forms language' do\n  it 'has one and other' do\n    x.should == 2\n  end\nend\n",
      );
      write(
        "unit/transliteration/cyrillic.rb",
        "shared_examples 'cyrillic' do\n  it 'maps letters' do\n    x.should == 2\n  end\nend\n",
      );
      write("support/helper.rb", "module Helper\nend\n");
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        dir = ${JSON.stringify(dir)}
        files = package_test_files("trails-i18n", dir).sort
        shared, callers = files.partition { |f| shared_example_file?(f) }
        ex = TestExtractor.new
        (shared + callers).each { |f| ex.process_file(f, dir) }
        puts JSON.generate(
          shared: shared.map { |f| f.delete_prefix(dir + "/") },
          callers: callers.map { |f| f.delete_prefix(dir + "/") },
          names: ex.test_files.flat_map { |f| f[:testCases].map { |tc| tc[:description] } },
        )
      `;
      expect(JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }))).toEqual({
        shared: ["unit/pluralization/one_other.rb", "unit/transliteration/cyrillic.rb"],
        callers: ["unit/a_spec.rb"],
        names: ["has one and other", "maps letters"],
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("RSpec.shared_examples", () => {
  const cases = rubyTestCases(`
    RSpec.shared_examples "a group" do
      it "from the string-named group" do
        expect(subject).to eq(1)
      end
    end

    RSpec.describe Foo do
      it_behaves_like "a group", :with_an_argument
    end
  `);

  it("credits the body once, to the group that calls it", () => {
    expect(cases).toEqual({
      "from the string-named group": { count: 1, kinds: ["expect_to_eq"] },
    });
  });
});

describe("a def test_* in a describe block", () => {
  const paths = (body: string) =>
    rubyTestPaths(`
      describe "Foo" do
        def test_default(value = nil)
          check(value)
        end

        ${body}
      end
    `);

  it("is a helper in an RSpec file", () => {
    expect(paths('it("runs") { expect(1).to eq(1) }')).toEqual(["Foo > runs"]);
  });

  it("is a test in a Minitest::Spec file", () => {
    expect(paths('it("runs") { _(1).must_equal 1 }')).toHaveLength(2);
  });
});

describe("shared examples shipped outside the test directory", () => {
  it("reads the definitions before the specs that use them", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shared-examples-rb-"));
    try {
      fs.mkdirSync(path.join(dir, "spec"));
      fs.mkdirSync(path.join(dir, "lib"));
      fs.writeFileSync(path.join(dir, "lib/plain.rb"), "class Plain; end\n");
      fs.writeFileSync(
        path.join(dir, "lib/zebra_shared_examples.rb"),
        'RSpec.shared_examples "zebra" do\n  it "has stripes" do\n    expect(1).to eq(1)\n  end\nend\n',
      );
      fs.writeFileSync(
        path.join(dir, "spec/animal_spec.rb"),
        'RSpec.describe "Animal" do\n  it_behaves_like "zebra"\nend\n',
      );
      execFileSync("ruby", [RUBY_SCRIPT], {
        env: {
          ...process.env,
          TEST_PATHS_JSON: JSON.stringify({ zoo: path.join(dir, "spec") }),
          TEST_EXTRA_PATHS_JSON: JSON.stringify({ zoo: [path.join(dir, "lib")] }),
          TEST_COMPARE_OUTPUT_DIR: path.join(dir, "out"),
        },
      });
      const manifest = JSON.parse(
        fs.readFileSync(path.join(dir, "out/rails-tests.json"), "utf-8"),
      ) as {
        packages: Record<string, { files: { file: string; testCases: { path: string }[] }[] }>;
      };
      expect(
        manifest.packages.zoo.files.map((f) => [f.file, f.testCases.map((c) => c.path)]),
      ).toEqual([["animal_spec.rb", ["Animal > has stripes"]]]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Ruby extractor RSpec helpers", () => {
  it("does not count a def test_* of spec_helper.rb", () => {
    const src = "def test_certificate\n  1\nend\n";
    expect(extractRuby<string[]>(src, "cases.map { |tc| tc[:path] }", "spec_helper.rb")).toEqual(
      [],
    );
    expect(extractRuby<string[]>(src, "cases.map { |tc| tc[:path] }", "foo_test.rb")).toEqual([
      "certificate",
    ]);
  });
});
