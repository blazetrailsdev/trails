import { File, FileUtils, getFs } from "@blazetrails/ruby-compat";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FileSystem } from "../../../lib/loader/file-system.js";
import { newLoader, teardown, withFiles } from "../../support/loader-test.js";

describe("TestFileSystemUtilities", () => {
  const ABSPATHS_WITHOUT_RB_EXTENSION = ["/tmp/Rakefile", "/tmp/README.md", "/tmp/template.ts.tse"];

  let fs: FileSystem;

  beforeEach(async () => {
    fs = (await newLoader({ setup: false }))._fs;
  });
  afterEach(teardown);

  it("supported_ftype? return :file is the extension is .rb", async () => {
    expect(await fs.isSupportedFtype("/tmp/user.ts")).toEqual("file");
  });

  it("supported_ftype? return :directory if it's a directory", async () => {
    expect(await fs.isSupportedFtype(import.meta.dirname)).toEqual("directory");
  });

  it("supported_ftype? return nil for anything else", async () => {
    for (const fileName of ABSPATHS_WITHOUT_RB_EXTENSION) {
      expect(await fs.isSupportedFtype(fileName)).toBeNull();
    }
  });

  it("rb_extension? returns true if the argument has extension .rb", () => {
    expect(fs.isJsExtension("/tmp/user.ts")).toBeTruthy();
  });

  it("rb_extension? return false otherwise", () => {
    for (const fileName of ABSPATHS_WITHOUT_RB_EXTENSION) {
      expect(!fs.isJsExtension(fileName)).toBeTruthy();
    }
  });

  it("dir? returns true if the argument is the name of an existing directory", async () => {
    expect(await fs.isDir(import.meta.dirname)).toBeTruthy();
  });

  it("dir? returns true if the argument is the name of a symlink of an existing directory", async () => {
    await withFiles([], async () => {
      const original = File.expandPath("original");
      FileUtils.mkdirP("original");
      expect(await fs.isDir(original)).toBeTruthy();

      const symlink = File.expandPath("symlink");
      getFs().symlinkSync!(original, symlink);
      expect(await fs.isDir(symlink)).toBeTruthy();
    });
  });

  it("dir? return false otherwise", async () => {
    expect(!(await fs.isDir(import.meta.filename))).toBeTruthy();
  });

  it("walk_up yields the given directory and its ancestors", () => {
    const expected: string[] = [];
    for (let dir = import.meta.dirname; ; dir = File.dirname(dir)) {
      expected.push(dir);
      if (dir === "/") break;
    }

    const yielded: string[] = [];
    fs.walkUp(import.meta.dirname, (dir) => yielded.push(dir));

    expect(yielded).toEqual(expected);
  });

  it("walk_up does not assume the directory exists", () => {
    const yielded: string[] = [];
    fs.walkUp("/foo/bar/baz", (dir) => yielded.push(dir));

    expect(yielded).toEqual(["/foo/bar/baz", "/foo/bar", "/foo", "/"]);
  });
});
