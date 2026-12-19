import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { assertEmpty } from "../lib/testing/assertions.js";
import { Listen } from "@blazetrails/listen";
import { EventedFileUpdateChecker } from "../lib/evented-file-update-checker.js";

describe("EventedFileUpdateCheckerTest", () => {
  let tmpdir: string;
  let tmpfilesMemo: string[] | null;

  beforeEach(() => {
    tmpdir = Dir.mktmpdir(null, import.meta.dirname);
    tmpfilesMemo = null;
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

  const tmpfile = (name: string): string => File.join(tmpdir, name);

  const tmpfiles = (): string[] =>
    (tmpfilesMemo ??= ["foo.rb", "bar.rb", "baz.rb"].map((f) => tmpfile(f)));

  const mkdir = async (dirs: string) => {
    Dir.mkdir(dirs);
    await wait();
  };

  const rmF = async (files: string[]) => {
    FileUtils.rmF(files);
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

  it("should not execute the block if no paths are given", async () => {
    let i = 0;

    const checker = await newChecker([], {}, () => {
      i += 1;
    });

    expect(await checker.executeIfUpdated()).toBeFalsy();
    expect(i).toBe(0);
  });

  it("should not execute the block if no files change", async () => {
    let i = 0;

    FileUtils.touch(tmpfiles());

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });

    expect(await checker.executeIfUpdated()).toBeFalsy();
    expect(i).toBe(0);
  });

  it("should execute the block once when files are created", async () => {
    let i = 0;

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });

    await touch(tmpfiles());

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);
  });

  it("should execute the block once when files are modified", async () => {
    let i = 0;

    FileUtils.touch(tmpfiles());

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });

    await touch(tmpfiles());

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);
  });

  it("should execute the block once when files are deleted", async () => {
    let i = 0;

    FileUtils.touch(tmpfiles());

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });

    await rmF(tmpfiles());

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);
  });

  it("updated should become true when watched files are created", async () => {
    let i = 0;

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });
    expect(await checker.isUpdated()).toBeFalsy();

    await touch(tmpfiles());

    expect(await checker.isUpdated()).toBeTruthy();
  });

  it("updated should become true when watched files are modified", async () => {
    let i = 0;

    FileUtils.touch(tmpfiles());

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });
    expect(await checker.isUpdated()).toBeFalsy();

    await touch(tmpfiles());

    expect(await checker.isUpdated()).toBeTruthy();
  });

  it("updated should become true when watched files are deleted", async () => {
    let i = 0;

    FileUtils.touch(tmpfiles());

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });
    expect(await checker.isUpdated()).toBeFalsy();

    await rmF(tmpfiles());

    expect(await checker.isUpdated()).toBeTruthy();
  });

  it("should be robust to handle files with wrong modified time", async () => {
    let i = 0;

    FileUtils.touch(tmpfiles());

    const now = new Date();
    const time = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
    FileUtils.touch(tmpfiles()[0], { mtime: time });

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });

    await touch(tmpfiles().slice(1));

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);
  });

  it("should return max_time for files with mtime = Time.at(0)", async () => {
    let i = 0;

    FileUtils.touch(tmpfiles());

    const time = new Date(0);
    FileUtils.touch(tmpfiles()[0], { mtime: time });

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });

    await touch(tmpfiles().slice(1));

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);
  });

  it("should cache updated result until execute", async () => {
    let i = 0;

    const checker = await newChecker(tmpfiles(), {}, () => {
      i += 1;
    });
    expect(await checker.isUpdated()).toBeFalsy();

    await touch(tmpfiles());

    expect(await checker.isUpdated()).toBeTruthy();
    await checker.execute();
    expect(await checker.isUpdated()).toBeFalsy();
  });

  it("should execute the block if files change in a watched directory one extension", async () => {
    let i = 0;

    const checker = await newChecker([], { [tmpdir]: "rb" }, () => {
      i += 1;
    });

    await touch(tmpfile("foo.rb"));

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);
  });

  it("should execute the block if files change in a watched directory any extensions", async () => {
    let i = 0;

    const checker = await newChecker([], { [tmpdir]: [] }, () => {
      i += 1;
    });

    await touch(tmpfile("foo.rb"));

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);
  });

  it("should execute the block if files change in a watched directory several extensions", async () => {
    let i = 0;

    const checker = await newChecker([], { [tmpdir]: ["rb", "txt"] }, () => {
      i += 1;
    });

    await touch(tmpfile("foo.rb"));

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);

    await touch(tmpfile("foo.txt"));

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(2);
  });

  it("should not execute the block if the file extension is not watched", async () => {
    let i = 0;

    const checker = await newChecker([], { [tmpdir]: "txt" }, () => {
      i += 1;
    });

    await touch(tmpfile("foo.rb"));

    expect(await checker.executeIfUpdated()).toBeFalsy();
    expect(i).toBe(0);
  });

  it("does not assume files exist on instantiation", async () => {
    let i = 0;

    const nonExisting = tmpfile("non_existing.rb");
    const checker = await newChecker([nonExisting], {}, () => {
      i += 1;
    });

    await touch(nonExisting);

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);
  });

  it("detects files in new subdirectories", async () => {
    let i = 0;

    const checker = await newChecker([], { [tmpdir]: "rb" }, () => {
      i += 1;
    });

    const subdir = tmpfile("subdir");
    await mkdir(subdir);

    expect(await checker.executeIfUpdated()).toBeFalsy();
    expect(i).toBe(0);

    await touch(File.join(subdir, "nested.rb"));

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);
  });

  it("looked up extensions are inherited in subdirectories not listening to them", async () => {
    let i = 0;

    const subdir = tmpfile("subdir");
    Dir.mkdir(subdir);

    const checker = await newChecker([], { [tmpdir]: "rb", [subdir]: "txt" }, () => {
      i += 1;
    });

    await touch(tmpfile("new.txt"));

    expect(await checker.executeIfUpdated()).toBeFalsy();
    expect(i).toBe(0);

    await touch(File.join(subdir, "nested.rb"));

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(1);

    await touch(File.join(subdir, "nested.txt"));

    expect(await checker.executeIfUpdated()).toBeTruthy();
    expect(i).toBe(2);
  });

  it("initialize raises an ArgumentError if no block given", async () => {
    await expect(newChecker([])).rejects.toThrow(ArgumentError);
  });
});
