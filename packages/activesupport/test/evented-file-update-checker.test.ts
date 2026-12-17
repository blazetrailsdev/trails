import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { assertEmpty } from "../lib/testing/assertions.js";
import { Listen } from "@blazetrails/listen";
import { EventedFileUpdateChecker } from "../lib/evented-file-update-checker.js";

describe("EventedFileUpdateCheckerTest", () => {
  let tmpdir: string;

  beforeEach(() => {
    tmpdir = Dir.mktmpdir(null, import.meta.dirname);
  });

  afterEach(async () => {
    await Listen.stop();
    FileUtils.rmRf(tmpdir);
  });

  const wait = () => new Promise((resolve) => setTimeout(resolve, 500));

  const newChecker = async (
    files: string[] = [],
    dirs: Record<string, string | string[]> = {},
    block?: () => void,
  ) => {
    const c = await EventedFileUpdateChecker.new(files, dirs, block);
    await wait();
    return c;
  };

  const touch = async (files: string | string[]) => {
    FileUtils.touch(files);
    await wait();
  };

  // PERMANENT-SKIP: docs/porting/runtime-facts.md § "Runtime facts Node does not expose", the `fork` bullet.
  it.skip("notifies forked processes");

  it("can be garbage collected", async () => {
    const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
    const [checkerRef, listener] = await (async () => {
      const checker = await newChecker([], { [tmpdir]: ".rb" }, () => {});
      const core = (checker as unknown as { _core: { _listener: { isStopped(): boolean } } })._core;
      return [new WeakRef(checker), core._listener] as const;
    })();

    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void;
    for (let i = 0; i < 50 && !(checkerRef.deref() === undefined && listener.isStopped()); i++) {
      await tick();
      gc();
      await tick();
    }

    expect(checkerRef.deref(), "EventedFileUpdateChecker was not garbage collected").toBeFalsy();
    expect([listener].filter((l) => !l.isStopped())).toBeEmpty();
  });

  it("should exclude files in gem path", async () => {
    const fakeGemDir = File.join(tmpdir, "gemdir");
    FileUtils.mkdirP(fakeGemDir);
    const gemFile = File.join(fakeGemDir, "foo.rb");
    const localFile = File.join(tmpdir, "bar.rb");
    const touched: string[] = [];

    const path = vi.spyOn(Gem, "path", "get").mockReturnValue([fakeGemDir]);
    try {
      const checker = await newChecker([gemFile, localFile], {}, () => {
        touched.push(":called");
      });

      await touch(localFile);
      expect(await checker.executeIfUpdated()).toBeTruthy();
      expect(touched).toEqual([":called"]);

      touched.length = 0;
      await touch(gemFile);
      expect(await checker.executeIfUpdated()).toBeFalsy();
      assertEmpty(touched);
    } finally {
      path.mockRestore();
    }
  });

  it("should exclude directories in gem path", async () => {
    const localDir = Dir.mktmpdir();
    const fakeGemDir = Dir.mktmpdir();
    const localFile = File.join(localDir, "foo.rb");
    const gemFile = File.join(fakeGemDir, "bar.rb");
    const touched: string[] = [];

    const path = vi.spyOn(Gem, "path", "get").mockReturnValue([fakeGemDir]);
    try {
      const checker = await newChecker([], { [fakeGemDir]: [], [localDir]: [] }, () => {
        touched.push(":called");
      });

      await touch(localFile);
      expect(await checker.executeIfUpdated()).toBeTruthy();
      expect(touched).toEqual([":called"]);

      touched.length = 0;
      await touch(gemFile);
      expect(await checker.executeIfUpdated()).toBeFalsy();
      assertEmpty(touched);
    } finally {
      path.mockRestore();
      await Listen.stop();
      FileUtils.rmRf(localDir);
      FileUtils.rmRf(fakeGemDir);
    }
  });

  it("should detect changes through symlink", async () => {
    const actualDir = File.join(tmpdir, "actual");
    const linkedDir = File.join(tmpdir, "linked");

    Dir.mkdir(actualDir);
    await File.symlinkAsync(actualDir, linkedDir);

    const checker = await newChecker([], { [linkedDir]: ".rb" }, () => {});

    expect(await checker.isUpdated()).toBeFalsy();

    await touch(File.join(actualDir, "a.rb"));

    expect(await checker.isUpdated()).toBeTruthy();
    expect(await checker.executeIfUpdated()).toBeTruthy();
  });

  it("updated should become true when nonexistent directory is added later", async () => {
    const watchedDir = File.join(tmpdir, "app");
    const unwatchedDir = File.join(tmpdir, "node_modules");
    const notExistWatchedDir = File.join(tmpdir, "test");

    Dir.mkdir(watchedDir);
    Dir.mkdir(unwatchedDir);

    const checker = await newChecker(
      [],
      { [watchedDir]: ".rb", [notExistWatchedDir]: ".rb" },
      () => {},
    );

    await touch(File.join(watchedDir, "a.rb"));
    expect(await checker.isUpdated()).toBeTruthy();
    expect(await checker.executeIfUpdated()).toBeTruthy();

    Dir.mkdir(notExistWatchedDir);
    await wait();
    expect(await checker.isUpdated()).toBeTruthy();
    expect(await checker.executeIfUpdated()).toBeTruthy();

    await touch(File.join(unwatchedDir, "a.rb"));
    expect(await checker.isUpdated()).toBeFalsy();
    expect(await checker.executeIfUpdated()).toBeFalsy();
  });

  it("does not stop other checkers when nonexistent directory is added later", async () => {
    const dir1 = File.join(tmpdir, "app");
    const dir2 = File.join(tmpdir, "test");

    Dir.mkdir(dir2);

    const checker1 = await newChecker([], { [dir1]: ".rb" }, () => {});
    const checker2 = await newChecker([], { [dir2]: ".rb" }, () => {});

    Dir.mkdir(dir1);

    await touch(File.join(dir1, "a.rb"));
    expect(await checker1.isUpdated()).toBeTruthy();

    expect(await checker2.isUpdated()).toBeFalsy();

    await touch(File.join(dir2, "a.rb"));
    expect(await checker2.isUpdated()).toBeTruthy();
  });
});
