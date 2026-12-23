import { Formatter } from "@blazetrails/did-you-mean";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { TestUnitReporter } from "../../lib/test-unit/reporter.js";
import { CompositeFilter, Filter, InvalidTestError, Runner } from "../../lib/test-unit/runner.js";

const internals = Runner as unknown as {
  testLocations(tests: string[], name: RegExp | null): Promise<string[]>;
  nameFilter(argv: string[], tests: string[]): Promise<RegExp | null>;
};

describe("Runner", () => {
  const runnable = {
    isMethodDefined: (method: string) => method === "test_a",
    instanceMethod: () => ({
      sourceLocation: () => [File.expandPath("test/a.test.ts"), 3] as [string, number],
    }),
  };

  const originalEnv = env.TRAILS_ENV;
  const originalCwd = Dir.pwd();

  beforeEach(() => {
    Runner.filters.length = 0;
  });
  afterEach(() => {
    setEnv("TRAILS_ENV", originalEnv);
    Dir.chdir(originalCwd);
    Runner.filters.length = 0;
    vi.restoreAllMocks();
  });

  it("parseOptions removes the environment and warnings flags", () => {
    const argv = ["test/a.test.ts", "-e", " staging ", "-w"];
    Runner.parseOptions(argv);
    expect(env.TRAILS_ENV).toBe("staging");
    expect(argv).toEqual(["test/a.test.ts"]);
    Runner.parseOptions([]);
    expect(env.TRAILS_ENV).toBe("test");
  });

  async function app(): Promise<void> {
    const root = Dir.mktmpdir("runner-");
    await FileUtils.mkdirPAsync(`${root}/test/models`);
    await FileUtils.mkdirPAsync(`${root}/test/system`);
    await File.writeAsync(
      `${root}/test/models/user.test.ts`,
      'describe("User", () => {\n  it("a", () => {\n    expect(1).toBe(1);\n  });\n\n  it("b", () => {});\n});\n',
    );
    await File.writeAsync(`${root}/test/system/visit.test.ts`, "");
    Dir.chdir(root);
  }

  it("loadTests lists the default glob without system tests", async () => {
    await app();
    expect(await Runner.loadTests([])).toEqual(["test/models/user.test.ts"]);
  });

  it("loadTests expands a directory", async () => {
    await app();
    expect(await Runner.loadTests(["test/system"])).toEqual(["test/system/visit.test.ts"]);
  });

  it("loadTests suggests a correction for a mistyped path", async () => {
    await app();
    const error = await Runner.loadTests(["test/models/usr.test.ts"]).catch((e) => e);
    expect(error).toBeInstanceOf(InvalidTestError);
    expect(error.message).toBe(
      `Could not load test file: test/models/usr.test.ts.\n${Formatter.messageFor(["test/models/user.test.ts"])}`.trimEnd(),
    );
    expect(error.backtrace()).toEqual([]);
  });

  const script = File.join(TRAILS_FRAMEWORK_ROOT, "packages/trailties/dist/plugin/test.js");

  it("bin/test prints a mistyped path's correction without a backtrace", async () => {
    await app();
    expect(await rbFBackquote(`node ${script} test/models/usr.test.ts 2>&1`)).toBe(
      "bin/test: Could not load test file: test/models/usr.test.ts. (Trails::TestUnit::InvalidTestError)\n\nDid you mean?  test/models/user.test.ts\n",
    );
  });

  it("run rejects an unknown option before loading its value as a file", async () => {
    await app();
    expect(await rbFBackquote(`node ${script} --profile 10 2>&1`)).toMatch(
      "invalid option: --profile",
    );
  });

  it("loadTests raises LoadError with nothing to suggest", async () => {
    await app();
    await expect(Runner.loadTests(["./zzzzzzzzzzzzzzzzzzzzzzzz/q.ts"])).rejects.toBeInstanceOf(
      LoadError,
    );
  });

  it("selects every test a line range overlaps", async () => {
    await app();
    const tests = await Runner.loadTests(["test/models/user.test.ts:3-6"]);
    expect(await internals.testLocations(tests, null)).toEqual([
      "test/models/user.test.ts:2",
      "test/models/user.test.ts:6",
    ]);
  });

  it("reads -n in each spelling", async () => {
    expect(await internals.nameFilter(["-n", "/a.b/"], [])).toEqual(/a.b/);
    expect(await internals.nameFilter(["--name", "a.b"], [])).toEqual(/^(?:a\.b)$/);
    expect(await internals.nameFilter(["-nfoo"], [])).toEqual(/^(?:foo)$/);
    expect(await internals.nameFilter(["--name=foo"], [])).toEqual(/^(?:foo)$/);
    expect(await internals.nameFilter(["test/a.test.ts"], [])).toBeNull();
  });

  it("a regexp -n written with spaces matches across a describe's title", async () => {
    await app();
    const file = "test/models/regexp.test.ts";
    await File.writeAsync(
      file,
      'describe("Post", () => {\n  it("saves", () => {});\n  it("reloads", () => {});\n});\n',
    );
    for (const filter of ["/Post saves/", "/^Post saves$/", "/Post > saves/"]) {
      const name = (await internals.nameFilter(["-n", filter], [file]))!;
      expect(name.test("Post > saves")).toBe(true);
      expect(name.test("Post > reloads")).toBe(false);
    }
  });

  it("a string -n matches a test's own title or its whole name, never a suffix", async () => {
    await app();
    const file = "test/models/suffix.test.ts";
    await File.writeAsync(
      file,
      'describe("x", () => {\n  it("bar", () => {});\n  it("foo bar", () => {});\n});\n',
    );
    const name = (await internals.nameFilter(["-n", "bar"], [file]))!;
    expect(name.test("x > bar")).toBe(true);
    expect(name.test("bar")).toBe(true);
    expect(name.test("x > foo bar")).toBe(false);
    for (const whole of ["x foo bar", "x > foo bar"]) {
      expect((await internals.nameFilter(["-n", whole], [file]))!.test("x > foo bar")).toBe(true);
    }
  });

  it("a name filter unions with a line filter", async () => {
    await app();
    const tests = await Runner.loadTests(["test/models/user.test.ts:3"]);
    expect(await internals.testLocations(tests, / b$/)).toEqual([
      "test/models/user.test.ts:2",
      "test/models/user.test.ts:6",
    ]);
  });

  it("a line filter leaves other listed files unselected", async () => {
    await app();
    const tests = await Runner.loadTests(["test/system", "test/models/user.test.ts:3"]);
    expect(await internals.testLocations(tests, null)).toEqual(["test/models/user.test.ts:2"]);
  });

  it("keeps a line match whose title spans lines or has a comma", async () => {
    await app();
    const file = "test/models/wrapped.test.ts";
    await File.writeAsync(
      file,
      'it.each([1])("x", () => {\n});\nit(\n  "a, b",\n  () => {},\n);\n',
    );
    await Runner.loadTests([`${file}:1`]);
    expect(await internals.testLocations([file], /b$/)).toEqual([`${file}:1`, `${file}:3`]);
  });

  it("testLocations keeps one location for a chained or tagged test call", async () => {
    await app();
    const file = "test/models/chained.test.ts";
    await File.writeAsync(
      file,
      'const t = it.extend({});\nit.skipIf(false)("a", () => {});\nit.each`x\n${1}`("b", () => {});\n',
    );
    await Runner.loadTests([`${file}:1-4`]);
    expect(await internals.testLocations([file], null)).toEqual([`${file}:2`, `${file}:3`]);
  });

  it("testLocations matches an it.each title under its full name", async () => {
    await app();
    const file = "test/models/each.test.ts";
    await File.writeAsync(
      file,
      'describe("Post", () => {\n  it.each([1])("saves", () => {});\n});\nit("other", () => {});\n',
    );
    await Runner.loadTests([`${file}:4`]);
    expect(await internals.testLocations([file], /^Post > saves$/)).toEqual([
      `${file}:2`,
      `${file}:4`,
    ]);
  });

  it("testLocations matches a rendered it.each title", async () => {
    await app();
    const file = "test/models/rendered.test.ts";
    await File.writeAsync(
      file,
      'it.each([1, 2])("saves %s", () => {});\nit.each([1])("100%% %d", () => {});\nit("other", () => {});\n',
    );
    await Runner.loadTests([`${file}:3`]);
    expect(await internals.testLocations([file], /saves 1/)).toEqual([`${file}:1`, `${file}:3`]);
    expect(await internals.testLocations([file], /^100% 1$/)).toEqual([`${file}:2`, `${file}:3`]);
    expect(await internals.testLocations([file], /saves 3/)).toEqual([`${file}:3`]);
  });

  it("testLocations selects an it.each title it cannot render", async () => {
    await app();
    const file = "test/models/unrendered.test.ts";
    await File.writeAsync(file, 'it.each([1])("saves %j", () => {});\nit("other", () => {});\n');
    await Runner.loadTests([`${file}:2`]);
    expect(await internals.testLocations([file], /nothing/)).toEqual([`${file}:1`, `${file}:2`]);
  });

  it("testLocations selects a test under a non-literal describe title", async () => {
    await app();
    const file = "test/models/computed.test.ts";
    await File.writeAsync(
      file,
      'describe(Post.name, () => {\n  it("saves", () => {});\n});\nit("other", () => {});\n',
    );
    await Runner.loadTests([`${file}:4`]);
    expect(await internals.testLocations([file], /^Post > saves$/)).toEqual([
      `${file}:2`,
      `${file}:4`,
    ]);
    expect(await internals.testLocations([file], null)).toEqual([`${file}:4`]);
  });

  it("relativePathFor strips the application root", () => {
    TestUnitReporter.appRoot = "/app";
    try {
      const reporter = new TestUnitReporter(new StringIO());
      expect(reporter.relativePathFor("/app/test/a.test.ts")).toBe("test/a.test.ts");
    } finally {
      TestUnitReporter.appRoot = undefined;
    }
  });

  it("run rejects an unknown option", async () => {
    const puts = vi.spyOn(STDOUT, "puts").mockImplementation(() => null);
    await expect(Runner.run(["-b"])).rejects.toThrow("process.exit");
    expect(puts.mock.calls[1]).toEqual(["invalid option: -b"]);
    expect(puts.mock.calls[3][0]).toContain("Usage:");
  });

  it("Filter answers false for a line with no definition", () => {
    const location = () => [import.meta.filename, 1] as [string, number];
    const filter = new Filter(
      { ...runnable, instanceMethod: () => ({ sourceLocation: location }) },
      import.meta.filename,
      "1",
    );
    expect(filter.caseEquals("test_a")).toBe(false);
  });

  it("composeFilter normalizes a declarative name", () => {
    expect(Runner.composeFilter(runnable, "some test")).toBe("test_some_test");
    expect(Runner.composeFilter(runnable, "/some test/")).toBe("/some_test|some test/");
    expect(Runner.composeFilter(runnable, "test_x")).toBe("test_x");
  });

  it("composeFilter composes once a line filter is set", () => {
    Runner.filters.push(["test/a.test.ts", []], ["test/b.test.ts", ["1"]]);
    const filter = Runner.composeFilter(runnable, "/x/") as CompositeFilter;
    expect(filter).toBeInstanceOf(CompositeFilter);
    expect(filter.caseEquals("test_a")).toBe(true);
    expect(filter.caseEquals("test_x_y")).toBe(true);
    expect(filter.caseEquals("nope")).toBe(false);
  });

  it("Filter matches on the method's file", () => {
    expect(new Filter(runnable, "test/a.test.ts", null).caseEquals("test_a")).toBe(true);
    expect(new Filter(runnable, "test/b.test.ts", null).caseEquals("test_a")).toBe(false);
    expect(new Filter(runnable, "test/a.test.ts", null).caseEquals("missing")).toBe(false);
  });
});
