import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { describe, expect, it } from "vitest";

const RUBY_SCRIPT = path.join(__dirname, "../../lib/test-compare/extract-ruby-tests.rb");

async function extractRuby(moduleName: string, via: string | null = null): Promise<string[]> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "required-modules-"));
  try {
    await fs.writeFile(
      path.join(dir, "common.rb"),
      `module ${moduleName}\n  def test_basic_broadcast\n    assert true\n  end\nend\n`,
    );
    if (via !== null) await fs.writeFile(path.join(dir, "behaviors.rb"), via);
    const testFile = path.join(dir, "async_test.rb");
    await fs.writeFile(
      testFile,
      `require_relative "${via === null ? "common" : "behaviors"}"\nclass AsyncAdapterTest < ActionCable::TestCase\n  include ${moduleName}\nend\n`,
    );
    const driver = `
      require_relative ${JSON.stringify(RUBY_SCRIPT)}
      require "json"
      ex = TestExtractor.new
      ex.process_file(${JSON.stringify(testFile)}, ${JSON.stringify(dir)})
      puts JSON.generate(ex.test_files.flat_map { |f| f[:testCases] }.map { |tc| tc[:description] })
    `;
    const { stdout } = await promisify(execFile)("ruby", ["-e", driver], { encoding: "utf-8" });
    return JSON.parse(stdout);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

describe("a test case that includes a module from a require_relative sibling", () => {
  it("emits the enrolled module's tests for the including file", async () => {
    expect(await extractRuby("CommonSubscriptionAdapterTest")).toEqual(["basic broadcast"]);
  });

  it("follows a required file's own top-level require_relative", async () => {
    expect(await extractRuby("CacheStoreBehavior", `require_relative "common"\n`)).toEqual([
      "basic broadcast",
    ]);
  });

  it("does not follow a require_relative under a branch of the required file", async () => {
    expect(
      await extractRuby(
        "CacheStoreBehavior",
        `if RUBY_VERSION\n  require_relative "common"\nend\n`,
      ),
    ).toEqual([]);
  });

  it("leaves a module outside the enrollment set alone", async () => {
    expect(await extractRuby("BehaviorsTest")).toEqual([]);
  });
});

describe("a test case that includes a module with a self.included hook", () => {
  it("emits the tests of the modules nested in the enrolled module's file", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "included-hook-"));
    try {
      await fs.mkdir(path.join(dir, "support"));
      await fs.writeFile(
        path.join(dir, "support/shared_examples.rb"),
        `module OAuth2StrategyTests
  def self.included(base)
    base.class_eval { include ClientTests }
  end

  module ClientTests
    extend BlockTestHelper

    test 'should have a client' do
      assert_equal 1, client
    end
  end
end
`,
      );
      const testFile = path.join(dir, "strategy_test.rb");
      await fs.writeFile(
        testFile,
        `class StrategyTest < StrategyTestCase
  include OAuth2StrategyTests
end

class OtherTest < StrategyTestCase
  test 'has a site' do
    assert true
  end
end
`,
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = TestExtractor.new
        ex.process_file(${JSON.stringify(testFile)}, ${JSON.stringify(dir)})
        puts JSON.generate(ex.test_files.flat_map { |f| f[:testCases] }.map { |tc| [tc[:file], tc[:description], tc[:assertions]] })
      `;
      const { stdout } = await promisify(execFile)("ruby", ["-e", driver], { encoding: "utf-8" });
      expect(JSON.parse(stdout)).toEqual([
        ["strategy_test.rb", "has a site", ["assert"]],
        ["strategy_test.rb", "should have a client", ["assert_equal"]],
      ]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
