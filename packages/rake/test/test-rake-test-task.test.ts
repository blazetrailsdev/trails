import { File, FileUtils, env as ENV, setEnv } from "@blazetrails/ruby-compat";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dsl } from "./support/file-creation.js";
import { FileList } from "../lib/file-list.js";
import { Rake } from "../lib/rake-module.js";
import { useApplicationTestCase } from "./support/application.js";
import { TestTask } from "../lib/testtask.js";

const isDefined = (name: string) => Rake.application!.lookup(name) != null;
const createFile = async (name: string) => {
  await File.writeAsync(name, "");
};
const prerequisitesOf = (name: string) => Rake.application!.lookup(name)!.prerequisites;

describe("TestRakeTestTask", () => {
  useApplicationTestCase();
  let previousTestopts: string | undefined;

  beforeEach(() => {
    previousTestopts = ENV["TESTOPTS"];
    setEnv("TESTOPTS", undefined);
  });

  afterEach(() => {
    setEnv("TESTOPTS", previousTestopts);
  });

  it("initialize", () => {
    const tt = new TestTask(() => {});
    expect(tt).not.toBeNull();
    expect(tt.name).toBe("test");
    expect(tt.libs).toEqual(["lib"]);
    expect(tt.pattern).toBe("test/test*.rb");
    expect(tt.verbose).toBe(false);
    expect(tt.warning).toBe(true);
    expect(tt.deps).toEqual([]);
    expect(isDefined("test")).toBeTruthy();
  });

  it("initialize deps", () => {
    const tt = new TestTask({ example: "bar" });
    expect(tt).not.toBeNull();
    expect(tt.deps).toBe("bar");
    expect(isDefined("example")).toBeTruthy();
  });

  it("initialize multi deps", () => {
    const tt = new TestTask({ example: ["foo", "bar"] });
    expect(tt).not.toBeNull();
    expect(tt.deps).toEqual(["foo", "bar"]);
    expect(isDefined("example")).toBeTruthy();
  });

  it("initialize override", () => {
    const tt = new TestTask({ example: "bar" }, (t) => {
      t.description = "Run example tests";
      t.libs = ["src", "ext"];
      t.pattern = "test/tc_*.rb";
      t.warning = true;
      t.verbose = true;
      t.deps = ["env"];
    });
    expect(tt).not.toBeNull();
    expect(tt.description).toBe("Run example tests");
    expect(tt.name).toBe("example");
    expect(tt.libs).toEqual(["src", "ext"]);
    expect(tt.pattern).toBe("test/tc_*.rb");
    expect(tt.warning).toBe(true);
    expect(tt.verbose).toBe(true);
    expect(tt.deps).toEqual(["env"]);
    expect(tt.rubyOptsString()).toMatch(/--pending-deprecation/);
    expect(isDefined("example")).toBeTruthy();
  });

  it("file list env test", async () => {
    setEnv("TEST", "testfile.rb");
    try {
      const tt = new TestTask((t) => {
        t.pattern = "*";
      });

      expect(await tt.fileList()).toEqual(["testfile.rb"]);
    } finally {
      setEnv("TEST", undefined);
    }
  });

  it("file list env test multiple", async () => {
    setEnv("TEST", "testfile.rb,othertestfile.rb");
    try {
      const tt = new TestTask((t) => {
        t.pattern = "*";
      });

      expect(await tt.fileList()).toEqual(["testfile.rb", "othertestfile.rb"]);
    } finally {
      setEnv("TEST", undefined);
    }
  });

  it("libs equals", () => {
    const testTask = new TestTask((t) => {
      (t.libs as unknown[]).push(["A", "B"]);
    });

    const path = ["lib", "A", "B"].join(File.PATH_SEPARATOR);

    expect(
      `${testTask.rubyOptsString()} ${testTask.runCode()}`.replace(/\S*rake-test-loader\.js/, "L"),
    ).toBe(`--pending-deprecation L -I"${path}"`);
  });

  it("libs equals empty", () => {
    const testTask = new TestTask((t) => {
      t.libs = [];
      t.warning = false;
    });

    expect(testTask.rubyOptsString()).toBe("");
  });

  it("pattern equals", async () => {
    for (const f of ["gl.rb", "ob.rb"]) await createFile(f);
    const tt = new TestTask((t) => {
      t.pattern = "*.rb";
    });
    expect(await tt.fileList()).toEqual(["gl.rb", "ob.rb"]);
  });

  it("pattern equals test files equals", async () => {
    for (const f of ["gl.rb", "ob.rb"]) await createFile(f);
    const tt = new TestTask((t) => {
      t.testFiles = FileList.get("a.rb", "b.rb");
      t.pattern = "*.rb";
    });
    expect(await tt.fileList()).toEqual(["a.rb", "b.rb", "gl.rb", "ob.rb"]);
  });

  it("run code direct", async () => {
    await FileUtils.mkdirPAsync("test");
    const globbed = ["test_gl.rb", "test_ob.rb"].map((f) => File.join("test", f));
    const others = ["a.rb", "b.rb"].map((f) => File.join("test", f));
    for (const f of [...globbed, ...others]) await createFile(f);
    const testTask = new TestTask((t) => {
      t.loader = "direct";
    });

    expect(testTask.runCode()!.replace(/\{ paths: \[.*?\] \}/, "PATHS")).toBe(
      `-e "import(require('url').pathToFileURL(require.resolve('@blazetrails/ruby-compat', PATHS)).href)` +
        `.then(({ LOAD_PATH }) => { LOAD_PATH.unshift(\\"${File.expandPath("lib")}\\"); ` +
        `process.argv.slice(1).forEach((f) => require(require('path').resolve(f))); })"`,
    );
    expect(await testTask.fileList()).toEqual(globbed);
  });

  it("run code rake", () => {
    const testTask = new TestTask((t) => {
      t.loader = "rake";
    });

    expect(testTask.runCode()).toContain("rake-test-loader.js");
  });

  it("test files equals", async () => {
    const tt = new TestTask((t) => {
      t.testFiles = FileList.get("a.rb", "b.rb");
    });

    expect(await tt.fileList()).toEqual(["a.rb", "b.rb"]);
  });

  it("task prerequisites", () => {
    new TestTask("parent");
    new TestTask({ child: "parent" });

    expect(prerequisitesOf("child")).toContain("parent");
  });

  it("task prerequisites multi", () => {
    new TestTask("parent");
    new TestTask("parent2");
    new TestTask({ child: ["parent", "parent2"] });

    expect(prerequisitesOf("child")).toContain("parent");
    expect(prerequisitesOf("child")).toContain("parent2");
  });

  it("task prerequisites deps", () => {
    new TestTask("parent");

    new TestTask("child", (t) => {
      t.deps = "parent";
    });

    expect(prerequisitesOf("child")).toContain("parent");
  });

  it("task order only prerequisites", async () => {
    const t = dsl.task({ a: "b" }).bitwiseOr("c");
    const [b, c] = [dsl.task("b"), dsl.task("c")];
    expect(t.prerequisites).toEqual(["b"]);
    expect(t.orderOnlyPrerequisites).toEqual(["c"]);
    expect(await t.prerequisiteTasks()).toEqual([b, c]);
  });

  it("option list verbose without testopts", () => {
    const tt = new TestTask((t) => {
      t.verbose = true;
    });
    expect(tt.optionList()).toBe("-v");
  });

  it("option list verbose with testopts", () => {
    setEnv("TESTOPTS", "--ci-reporter");
    const tt = new TestTask((t) => {
      t.verbose = true;
    });
    expect(tt.optionList()).toBe("--ci-reporter -v");
  });

  it("option list not verbose with testopts", () => {
    setEnv("TESTOPTS", "--ci-reporter");
    const tt = new TestTask((t) => {
      t.verbose = false;
    });
    expect(tt.optionList()).toBe("--ci-reporter");
  });

  it("option list skips duplicate v", () => {
    setEnv("TESTOPTS", "-v --ci-reporter");
    const tt = new TestTask((t) => {
      t.verbose = true;
    });
    expect(tt.optionList()).toBe("-v --ci-reporter");
  });

  it("option list verbose keyword overrides", () => {
    const tt = new TestTask((t) => {
      t.verbose = false;
    });
    expect(tt.optionList({ verbose: true })).toBe("-v");
  });

  it("task order only prerequisites key", async () => {
    const t = dsl.task({ a: "b", orderOnly: ["c"] });
    const [b, c] = [dsl.task("b"), dsl.task("c")];
    expect(t.prerequisites).toEqual(["b"]);
    expect(t.orderOnlyPrerequisites).toEqual(["c"]);
    expect(await t.prerequisiteTasks()).toEqual([b, c]);
  });
});
