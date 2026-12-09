import { rbModName } from "@blazetrails/ruby-compat/object";
import { Time } from "@blazetrails/date";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
  existsSync,
  symlinkSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { FileStore, FILENAME_MAX_SIZE } from "../../../lib/cache/file-store.js";
import {
  assert,
  assertEmpty,
  assertNot,
  assertPredicate,
} from "../../../lib/testing/assertions.js";
import { Store } from "../../../lib/cache/store.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { isPresent } from "../../../lib/core-ext/object/blank.js";
import { cacheInstrumentationBehavior } from "../behaviors/cache-instrumentation-behavior.js";
import { cacheLoggingBehavior } from "../behaviors/cache-logging-behavior.js";
import { cacheStoreBehavior } from "../behaviors/cache-store-behavior.js";
import { cacheDeleteMatchedBehavior } from "../behaviors/cache-delete-matched-behavior.js";
import { cacheIncrementDecrementBehavior } from "../behaviors/cache-increment-decrement-behavior.js";
import { cacheStoreCoderBehavior } from "../behaviors/cache-store-coder-behavior.js";
import { cacheStoreVersionBehavior } from "../behaviors/cache-store-version-behavior.js";
import { cacheStoreCompressionBehavior } from "../behaviors/cache-store-compression-behavior.js";
import { cacheStoreFormatVersionBehavior } from "../behaviors/cache-store-format-version-behavior.js";
import { cacheStoreSerializerBehavior } from "../behaviors/cache-store-serializer-behavior.js";
import type { StoreOptions } from "../../../lib/cache/store.js";
function pathFor(store: FileStore, key: string): Promise<string> {
  return (store as unknown as { normalizeKey(k: string, o: object): Promise<string> }).normalizeKey(
    key,
    {},
  );
}

function filePathKey(store: FileStore, path: string): string {
  return (store as unknown as { filePathKey(p: string): string }).filePathKey(path);
}

describe("FileStoreTest", () => {
  let cacheDir: string;
  let store: FileStore;
  beforeEach(async () => {
    cacheDir = mkdtempSync(join(tmpdir(), "file-store-"));
    store = new FileStore(cacheDir, { expiresIn: 60 });
  });
  afterEach(async () => {
    try {
      rmSync(cacheDir, { recursive: true, force: true });
    } catch {}
  });

  it("clear without cache dir", async () => {
    rmSync(cacheDir, { recursive: true, force: true });
    await expect(store.clear()).resolves.not.toThrow();
  });

  it("long uri encoded keys", async () => {
    await store.write("%".repeat(870), 1);
    expect(await store.read("%".repeat(870))).toEqual(1);
  });

  it("key transformation", async () => {
    const key = await pathFor(store, "views/index?id=1");
    expect(filePathKey(store, key)).toEqual("views/index?id=1");
  });

  it("key transformation with pathname", async () => {
    writeFileSync(join(cacheDir, "foo"), "");
    const cacheWithPathname = new FileStore(new Pathname(cacheDir), { expiresIn: 60 });
    const key = await pathFor(cacheWithPathname, "views/index?id=1");
    expect(filePathKey(cacheWithPathname, key)).toEqual("views/index?id=1");
  });

  it("filename max size", async () => {
    const key = "A".repeat(FILENAME_MAX_SIZE);
    const open = vi.spyOn(File, "openAsync");
    let tmpname: string;
    try {
      await store.write(key, "v");
      tmpname = basename(String(open.mock.calls[0][0]));
    } finally {
      open.mockRestore();
    }
    assert(
      basename(`${tmpname}.lock`).length <= 255,
      `Temp filename too long: ${basename(`${tmpname}.lock`).length}`,
    );
  });

  it("key transformation max filename size", async () => {
    const key = `${"A".repeat(FILENAME_MAX_SIZE)}B`;
    const path = await pathFor(store, key);
    assert(path.split("/").every((dirName) => dirName.length <= FILENAME_MAX_SIZE));
    expect(basename(path)).toEqual("B");
  });

  it("delete matched when key exceeds max filename size", async () => {
    const submaximalKey = "_".repeat(FILENAME_MAX_SIZE - 1);

    await store.write(submaximalKey + "AB", "value");
    await store.deleteMatched(/AB/);
    assertNot(await store.isExist(submaximalKey + "AB"));

    await store.write(submaximalKey + "/A", "value");
    await store.deleteMatched(/A/);
    assertNot(await store.isExist(submaximalKey + "/A"));
  });

  it("delete matched when cache directory does not exist", async () => {
    const nonExistent = new FileStore("/tmp/does_not_exist_trails_ts_test_" + Date.now());
    expect(() => nonExistent.deleteMatched(/does_not_exist/)).not.toThrow();
  });

  it("delete does not delete empty parent dir", async () => {
    const subCacheDir = join(cacheDir, "subdir/");
    const subCacheStore = new FileStore(subCacheDir);
    await expect(
      (async () => {
        assert(await subCacheStore.write("foo", "bar"));
        assert(await subCacheStore.delete("foo"));
      })(),
    ).resolves.not.toThrow();
    assert(existsSync(cacheDir), "Parent of top level cache dir was deleted!");
    assert(existsSync(subCacheDir), "Top level cache dir was deleted!");
    assertEmpty(readdirSync(subCacheDir));
  });

  it("delete prunes empty parent directories", async () => {
    const entryDir = dirname(await pathFor(store, "a/b"));
    await store.write("a/b", "val");
    expect(existsSync(entryDir)).toBe(true);
    await store.delete("a/b");
    expect(existsSync(entryDir)).toBe(false);
    expect(existsSync(cacheDir)).toBe(true);
  });

  it("delete prunes empty directories up to a symlinked cache dir", async () => {
    const realRoot = mkdtempSync(join(tmpdir(), "file-store-real-"));
    const linkRoot = join(mkdtempSync(join(tmpdir(), "file-store-link-")), "cache");
    symlinkSync(realRoot, linkRoot, "dir");
    try {
      const linkStore = new FileStore(linkRoot, { expiresIn: 60 });
      const entryDir = dirname(await pathFor(linkStore, "a/b"));
      await linkStore.write("a/b", "val");
      expect(existsSync(entryDir)).toBe(true);
      await linkStore.delete("a/b");
      expect(existsSync(entryDir)).toBe(false);
      expect(existsSync(realRoot)).toBe(true);
      expect(existsSync(linkRoot)).toBe(true);
    } finally {
      rmSync(linkRoot, { force: true });
      rmSync(realpathSync(realRoot), { recursive: true, force: true });
    }
  });

  it("log exception when cache read fails", async () => {
    const buffer = { string: "" };
    const previousLogger = Store.logger;
    Store.logger = {
      warn: (message: string) => (buffer.string += message),
      error: (message: string) => (buffer.string += message),
    };
    const isExist = vi.spyOn(File, "isExistAsync").mockImplementation(() => {
      throw new Error("failed");
    });
    try {
      await (store as unknown as { readEntry(k: string, o: object): unknown }).readEntry(
        "winston",
        {},
      );
      assertPredicate(buffer.string, isPresent);
    } finally {
      isExist.mockRestore();
      Store.logger = previousLogger;
    }
  });

  it("cleanup removes all expired entries", async () => {
    const time = Time.now();
    await store.write("foo", "bar", { expiresIn: 10 });
    await store.write("baz", "qux");
    await store.write("quux", "corge", { expiresIn: 20 });
    const now = vi.spyOn(Time, "now").mockReturnValue(time.plus(15));
    try {
      await store.cleanup();
      assertNot(await store.isExist("foo"));
      assert(await store.isExist("baz"));
      assert(await store.isExist("quux"));
      expect(readdirSync(cacheDir).length).toEqual(2);
    } finally {
      now.mockRestore();
    }
  });

  it("cleanup when non active support cache file exists", async () => {
    const cacheFilePath = await pathFor(store, "foo");
    mkdirSync(dirname(cacheFilePath), { recursive: true });
    writeFileSync(cacheFilePath, cacheDir);
    await expect(store.cleanup()).resolves.not.toThrow();
    expect(readdirSync(cacheDir).length).toEqual(1);
  });

  it("write with unless exist", async () => {
    expect(await store.write("1", "aaaaaaaaaa")).toEqual(true);
    expect(await store.write("1", "aaaaaaaaaa", { unlessExist: true })).toEqual(false);
    await store.write("1", null);
    expect(await store.write("1", "aaaaaaaaaa", { unlessExist: true })).toEqual(false);
  });

  it("clear", async () => {
    const gitkeep = join(cacheDir, ".gitkeep");
    const keep = join(cacheDir, ".keep");
    writeFileSync(gitkeep, "");
    writeFileSync(keep, "");
    await store.clear();
    assert(existsSync(gitkeep));
    assert(existsSync(keep));
  });

  it("fetch_multi honors entry expiration", async () => {
    await store.write("foo", "old", { expiresIn: 0.01 });
    await new Promise((r) => setTimeout(r, 20));
    const result = await store.fetchMulti("foo", "bar", (key) => `${key}-generated`);
    expect(Object.fromEntries(result)).toEqual({ foo: "foo-generated", bar: "bar-generated" });
    expect(await store.read("foo")).toBe("foo-generated");
  });

  it("fetch_multi honors version mismatch", async () => {
    await store.write("foo", "old", { version: "v1" });
    const result = await store.fetchMulti("foo", { version: "v2" }, (key) => `${key}-generated`);
    expect(Object.fromEntries(result)).toEqual({ foo: "foo-generated" });
  });

  cacheStoreBehavior({ lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options) });

  cacheStoreVersionBehavior({
    lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options),
  });

  cacheStoreCoderBehavior({
    lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options),
  });

  cacheStoreCompressionBehavior({
    lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options),
  });

  cacheStoreSerializerBehavior({
    lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options),
  });

  cacheStoreFormatVersionBehavior({
    lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options),
  });

  cacheDeleteMatchedBehavior({
    lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options),
  });

  cacheIncrementDecrementBehavior({
    lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options),
  });

  cacheInstrumentationBehavior({
    lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options),
    storeName: rbModName(FileStore)!,
  });

  cacheLoggingBehavior({
    lookupStore: (options?: StoreOptions) => new FileStore(cacheDir, options),
    keyPattern: (key: string, { namespace = null }: { namespace?: string | null } = {}) =>
      new RegExp(
        `.+\\/${regexpEscape(namespace ?? "")}${namespace != null ? "%3[Aa]" : ""}${regexpEscape(key)}`,
      ),
  });
});

describe("FileStore coder fidelity", () => {
  let cacheDir: string;
  let store: FileStore;

  beforeEach(async () => {
    cacheDir = mkdtempSync(join(tmpdir(), "file-store-coder-"));
    store = new FileStore(cacheDir);
  });

  afterEach(async () => {
    try {
      rmSync(cacheDir, { recursive: true, force: true });
    } catch {}
  });

  it("reads undefined back as nil", async () => {
    await store.write("u", undefined);
    expect(await store.read("u")).toBeNull();
  });

  it("round-trips Time values", async () => {
    const time = Time.at(1781879786, 123456, "usec");
    await store.write("t", time);
    const result = await store.read("t");
    expect(result).toBeInstanceOf(Time);
    expect((result as Time).equals(time)).toBe(true);
  });

  it("raises TypeError writing a JS Date, which Marshal has no dump for", async () => {
    const error = await store.write("d", new Date()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TypeError);
    expect((error as Error).message).toBe("no _dump_data is defined for class Time");
  });

  it("round-trips bigint values", async () => {
    await store.write("b", 9007199254740993n);
    expect(await store.read("b")).toBe(9007199254740993n);
  });

  it("round-trips non-finite numbers", async () => {
    await store.write("nan", NaN);
    expect(await store.read("nan")).toBeNaN();
    await store.write("inf", Infinity);
    expect(await store.read("inf")).toBe(Infinity);
  });
});

describe("FileStore increment/decrement amount coercion", () => {
  let cacheDir: string;
  let cache: FileStore;

  beforeEach(async () => {
    cacheDir = mkdtempSync(join(tmpdir(), "file-store-"));
    cache = new FileStore(cacheDir);
  });

  afterEach(async () => {
    try {
      rmSync(cacheDir, { recursive: true, force: true });
    } catch {}
  });

  it("increment raises on a non-integer amount when seeding a missing key", async () => {
    await expect(cache.increment("foo", NaN)).rejects.toThrow();
    await expect(cache.increment("foo", Infinity)).rejects.toThrow();
    await expect(cache.increment("foo", -Infinity)).rejects.toThrow();
    expect(await cache.read("foo")).toBeNull();
  });

  it("decrement raises on a non-integer amount when seeding a missing key", async () => {
    await expect(cache.decrement("foo", NaN)).rejects.toThrow();
    await expect(cache.decrement("foo", Infinity)).rejects.toThrow();
    expect(await cache.read("foo")).toBeNull();
  });

  it("increment truncates a finite float amount toward zero", async () => {
    expect(await cache.increment("frac", 1.9)).toBe(1);
    expect(Number(await cache.read("frac"))).toBe(1);
    expect(await cache.increment("frac", 2.9)).toBe(3);
    expect(Number(await cache.read("frac"))).toBe(3);
  });
});
