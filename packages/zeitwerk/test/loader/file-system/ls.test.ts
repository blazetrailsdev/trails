import { File, FileUtils, getFs } from "@blazetrails/ruby-compat";
import "@blazetrails/vitest-matchers/setup";
import "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Loader } from "../../../lib/loader.js";
import { newLoader, teardown, withFiles, withSetup } from "../../support/loader-test.js";

describe("TestFileSystemLS", () => {
  let loader: Loader;

  beforeEach(async () => {
    loader = await newLoader({ setup: false });
  });
  afterEach(teardown);

  async function yielded(dir: string, { collapse = true } = {}): Promise<string[][]> {
    const yielded: string[][] = [];
    await loader._fs.ls(dir, { collapse }, (...entry) => yielded.push(entry));
    return yielded;
  }

  const first = (entry: string[]) => entry[0];

  it("ls yields Ruby files", async () => {
    await withFiles([["user.ts"]], async (cwd) => {
      expect(await yielded(cwd)).toEqual([["user.ts", `${cwd}/user.ts`, "file"]]);
    });
  });

  it("ls yields symlinks with .rb extension and the extension of the original file is irrelevant", async () => {
    await withFiles([["original.whatever"]], async (cwd) => {
      const original = File.expandPath("original.whatever");
      getFs().symlinkSync!(original, `${cwd}/symlink.ts`);
      expect(await yielded(cwd)).toEqual([["symlink.ts", `${cwd}/symlink.ts`, "file"]]);
    });
  });

  it("ls yields directories with Ruby files", async () => {
    await withFiles([["admin/users-controller.ts"]], async (cwd) => {
      expect(await yielded(cwd)).toEqual([["admin", `${cwd}/admin`, "directory"]]);
    });
  });

  it("ls yields symlinks to directories", async () => {
    await withFiles([["out/original/users-controller.ts"]], async (cwd) => {
      FileUtils.mkdirP("project");
      getFs().symlinkSync!(`${cwd}/out/original`, `${cwd}/project/symlink`);
      expect(await yielded(`${cwd}/project`)).toEqual([
        ["symlink", `${cwd}/project/symlink`, "directory"],
      ]);
    });
  });

  it("ls yields entries in sorted order", async () => {
    await withFiles([["b.ts"], ["c/foo.ts"], ["a.ts"]], async (cwd) => {
      expect((await yielded(cwd)).map(first)).toEqual(["a.ts", "b.ts", "c"]);
    });
  });

  it("ls ignores hidden files and directories", async () => {
    await withFiles([[".hidden"]], async (cwd) => {
      expect(await yielded(cwd)).toBeEmpty();
    });
  });

  it("ls ignores files without .rb extension", async () => {
    await withFiles([["main.rb"], ["Gemfile"]], async (cwd) => {
      expect(await yielded(cwd)).toBeEmpty();
    });
  });

  it("ls ignores directories without Ruby files", async () => {
    await withFiles([["assets/home.css"]], async (cwd) => {
      expect(await yielded(cwd)).toBeEmpty();
    });
  });

  it("ls ignores ignored Ruby files", async () => {
    await withSetup(loader, [["ignored.ts"]], {}, async (cwd) => {
      expect(await yielded(cwd)).toBeEmpty();
    });
  });

  it("ls ignores ignored directories", async () => {
    await withSetup(loader, [["ignored/users-controller.ts"]], {}, async (cwd) => {
      expect(await yielded(cwd)).toBeEmpty();
    });
  });

  it("ls ignores directories with only ignored Ruby files", async () => {
    await withSetup(loader, [["admin/ignored.ts"]], {}, async (cwd) => {
      expect(await yielded(cwd)).toBeEmpty();
    });
  });

  it("ls ignores nested root directories", async () => {
    await withSetup(loader, [["rd/user.ts"]], { dirs: [".", "rd"] }, async (cwd) => {
      expect(await yielded(cwd)).toBeEmpty();
    });
  });

  it("ls descends into collapsed directories if collapse is true (one)", async () => {
    await withSetup(loader, [["collapsed/x.ts"]], {}, async (cwd) => {
      expect((await yielded(cwd)).map(first)).toEqual(["x.ts"]);
    });
  });

  it("ls descends into collapsed directories if collapse is true (several)", async () => {
    await withSetup(loader, [["collapsed/collapsed/x.ts"]], {}, async (cwd) => {
      expect((await yielded(cwd)).map(first)).toEqual(["x.ts"]);
    });
  });

  it("ls yields collapsed directories if collapse is false", async () => {
    await withSetup(loader, [["collapsed/x.ts"]], {}, async (cwd) => {
      expect((await yielded(cwd, { collapse: false })).map(first)).toEqual(["collapsed"]);
    });
  });
});
