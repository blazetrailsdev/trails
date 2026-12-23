import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const HERE = __dirname;

describe("Ruby extractor literal quote style", () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/test-compare/extract-ruby-tests.rb");

  function rubyAssertionValues(
    source: string,
    rel = "cases/foo_test.rb",
  ): Record<string, string[]> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "quote-rb-"));
    try {
      const p = path.join(dir, rel);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, source);
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = TestExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, ${JSON.stringify(rel)}), ${JSON.stringify(dir)})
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

  function rubyQuoteStyles(source: string): Array<[number[], string]> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "quote-rb-"));
    try {
      const p = path.join(dir, "source.rb");
      fs.writeFileSync(p, source);
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        styles = TestExtractor.new.send(:build_quote_styles, File.read(${JSON.stringify(p)}))
        puts JSON.generate(styles.map { |pos, style| [pos, style.to_s] })
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("joins a backslash-continued test name", () => {
    const v = rubyAssertionValues(
      'class FooTest < ActiveSupport::TestCase\n  test "a grandchild, and the " \\\n    "parent" do\n    assert true\n  end\nend\n',
    );
    expect(Object.keys(v)).toEqual(["a grandchild, and the parent"]);
  });

  it("joins a backslash-continued name and a bound variable added to a name in a loop", () => {
    const v = rubyAssertionValues(
      'shared_examples_for "y" do\n  { "a" => 1, "b" => 2 }.each do |input, n|\n    it "rejects #{input.inspect}, " \\\n       "fully" do\n      expect(1).to eq(1)\n    end\n    it "keeps " + input do\n      expect(1).to eq(1)\n    end\n  end\nend\n\ndescribe "x" do\n  it_should_behave_like "y"\nend\n',
      "cases/foo_spec.rb",
    );
    expect(Object.keys(v).sort()).toEqual([
      "keeps a",
      "keeps b",
      'rejects "a", fully',
      'rejects "b", fully',
    ]);
  });

  it("reads an escaped backslash in a test name as one character", () => {
    const v = rubyAssertionValues(
      'class FooTest < ActiveSupport::TestCase\n  test "a \\\\ \\"name\\"" do\n    assert true\n  end\n  test \'b \\\\ name\' do\n    assert true\n  end\nend\n',
    );
    expect(Object.keys(v)).toEqual(['a \\ "name"', "b \\ name"]);
  });

  it("reads a run of octal or hex byte escapes as the UTF-8 it spells", () => {
    const v = rubyAssertionValues(
      'class FooTest < ActiveSupport::TestCase\n  test "a" do\n    assert_equal "M\\303\\274nchen", x\n  end\n  test "b" do\n    assert_equal "\\xE3\\x83\\xAA", x\n  end\n  test "c" do\n    assert_equal "\\0\\303\\274", x\n  end\n  test "d" do\n    assert_equal "\\\\\\303\\274", x\n  end\nend\n',
    );
    expect(v["a"]).toEqual(["s:M\u00FCnchen"]);
    expect(v["b"]).toEqual(["s:\u30EA"]);
    expect(v["c"]).toEqual(["s:\u0000\u00FC"]);
    expect(v["d"]).toEqual(["s:\\\u00FC"]);
  });

  it("keeps a dynamic symbol from unbalancing the enclosing literal's stack", () => {
    // `:"x"` / `%s(y)` close with tstring_end, so they must also open the stack
    // — otherwise they pop an entry belonging to a still-open outer literal.
    const styles = rubyQuoteStyles(`x = "a#{:"b"}c"\ny = %s(d)\nz = :e\n`);
    expect(styles.map(([, style]) => style)).toEqual(["double", "double", "double", "single"]);
  });

  it("keeps escape sequences raw in single-quoted heredocs", () => {
    const v = rubyAssertionValues(
      [
        "class FooTest < ActiveSupport::TestCase",
        "  def test_single_heredoc",
        "    assert_equal(<<~'EOS', x)",
        "      a\\nb",
        "    EOS",
        "  end",
        "",
        "  def test_double_heredoc",
        "    assert_equal(<<~EOS, x)",
        "      a\\nb",
        "    EOS",
        "  end",
        "end",
      ].join("\n"),
    );
    expect(v["single heredoc"]).toEqual(["s:a\\nb\n"]);
    expect(v["double heredoc"]).toEqual(["s:a\nb\n"]);
  });

  it("keeps escape sequences raw in a %q literal whose content starts on a later line", () => {
    const v = rubyAssertionValues(
      [
        "class FooTest < ActiveSupport::TestCase",
        "  def test_multiline_q",
        "    assert_equal %q{",
        "a\\nb",
        "}, x",
        "  end",
        "",
        "  def test_multiline_bigq",
        "    assert_equal %Q{",
        "a\\nb",
        "}, x",
        "  end",
        "end",
      ].join("\n"),
    );
    expect(v["multiline q"]).toEqual(["s:\na\\nb\n"]);
    expect(v["multiline bigq"]).toEqual(["s:\na\nb\n"]);
  });

  it("still distinguishes inline single- and double-quoted literals", () => {
    const v = rubyAssertionValues(
      [
        "class FooTest < ActiveSupport::TestCase",
        "  def test_inline",
        "    assert_equal 'a\\nb', x",
        '    assert_equal "a\\nb", y',
        "  end",
        "end",
      ].join("\n"),
    );
    expect(v["inline"]).toEqual(["s:a\\nb", "s:a\nb"]);
  });

  it("attributes the heredoc body past interleaved same-line literals", () => {
    const v = rubyAssertionValues(
      [
        "class FooTest < ActiveSupport::TestCase",
        "  def test_interleaved",
        "    assert_equal(<<~'EOS', \"c\\nd\")",
        "      a\\nb",
        "    EOS",
        "  end",
        "end",
      ].join("\n"),
    );
    expect(v["interleaved"]).toEqual(["s:a\\nb\n"]);
  });
});
