import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { describe, expect, it } from "vitest";
import {
  collectRequiredTests,
  extractTestsFromSource,
  LINT_TEST_MODULES,
} from "@blazetrails/app-parity/test-compare/extract-ts-core";

const RUBY_SCRIPT = path.join(__dirname, "../../lib/test-compare/extract-ruby-tests.rb");

const SETS_RB = `
module Lint
  module Sets
    def test_sadd
      assert_equal true, r.sadd?("foo", "s1")
    end

    def test_smove
      assert r.smove("foo", "bar", "s1")
    end
  end
end
`;

async function extractRuby(source: string): Promise<[string, string][]> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lint-test-modules-"));
  try {
    await fs.mkdir(path.join(dir, "lint"));
    await fs.mkdir(path.join(dir, "distributed"));
    await fs.writeFile(path.join(dir, "lint/sets.rb"), SETS_RB);
    const testFile = path.join(dir, "distributed/commands_on_sets_test.rb");
    await fs.writeFile(testFile, source);
    const driver = `
      require_relative ${JSON.stringify(RUBY_SCRIPT)}
      require "json"
      ex = TestExtractor.new
      ex.process_file(${JSON.stringify(testFile)}, ${JSON.stringify(dir)})
      puts JSON.generate(ex.test_files.flat_map { |f| f[:testCases] }.map { |tc| [tc[:description], tc[:assertionKinds].first] })
    `;
    const { stdout } = await promisify(execFile)("ruby", ["-e", driver], { encoding: "utf-8" });
    return JSON.parse(stdout);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

describe("a Ruby test case that includes a Lint module", () => {
  it("owns the module's tests", async () => {
    expect(
      await extractRuby("class TestCommandsOnSets < Minitest::Test\n  include Lint::Sets\nend\n"),
    ).toEqual([
      ["sadd", "assert_equal"],
      ["smove", "assert"],
    ]);
  });

  it("counts a test it redefines once, as its own", async () => {
    expect(
      await extractRuby(`class TestDistributedCommandsOnSets < Minitest::Test
  include Lint::Sets

  def test_smove
    assert_raises(Redis::Distributed::CannotDistribute) { r.smove("foo", "bar", "s1") }
  end
end
`),
    ).toEqual([
      ["smove", "assert_raises"],
      ["sadd", "assert_equal"],
    ]);
  });

  it("leaves a module of the same name outside Lint alone", async () => {
    expect(
      await extractRuby("class TestCommandsOnSets < Minitest::Test\n  include Sets\nend\n"),
    ).toEqual([]);
  });
});

describe("a TypeScript test file that calls a Lint function", () => {
  const SETS_TS = `
    export function Sets(t, overriddenTests = []) {
      it("sadd", async () => { expect(await t.r.isSadd("foo", "s1")).toBe(true); });
      if (!overriddenTests.includes("smove"))
        it("smove", async () => { expect(await t.r.smove("foo", "bar", "s1")).toBeTruthy(); });
    }
  `;
  const extract = (source: string, held = true) =>
    extractTestsFromSource(
      source,
      "sets.test.ts",
      new Map(),
      held ? collectRequiredTests(SETS_TS, "sets.ts", "Sets") : new Map(),
    ).testCases.map((tc) => tc.description);

  it("owns the function's tests", () => {
    expect(extract(`describe("TestCommandsOnSets", () => { Sets(t); });`)).toEqual([
      "sadd",
      "smove",
    ]);
  });

  it("counts a test named in overriddenTests once, as its own", () => {
    expect(
      extract(`describe("TestDistributedCommandsOnSets", () => {
        Sets(t, ["smove"]);
        it("smove", async () => { await expect(smove()).rejects.toThrow(CannotDistribute); });
      });`),
    ).toEqual(["smove", "sadd"]);
  });

  it("is credited only in the package the function is keyed by", () => {
    expect(Object.keys(LINT_TEST_MODULES)).toEqual(["redis"]);
    expect(extract(`describe("SetsTest", () => { Sets(t); });`, false)).toEqual([]);
  });
});
