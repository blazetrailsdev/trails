import { describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { File } from "@blazetrails/ruby-compat";
import { FileStore } from "../../lib/cache/file-store.js";
import { MemoryStore } from "../../lib/cache/memory-store.js";

describe("FileStore atomic write and inspect", () => {
  async function withStore(fn: (store: FileStore, dir: string) => unknown): Promise<void> {
    const dir = mkdtempSync(join(tmpdir(), "trails-file-store-"));
    try {
      await fn(new FileStore(dir), dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("leaves no temp file behind after a write", async () => {
    await withStore(async (store, dir) => {
      await store.write("foo", "bar");
      expect(await store.read("foo")).toBe("bar");
      const strays = readdirSync(dir).filter((f) => f.startsWith("."));
      expect(strays).toEqual([]);
    });
  });

  it("round-trips a non-ASCII payload through atomic_write and binread", async () => {
    await withStore(async (store) => {
      await store.write("greeting", "héllo 日本 🚂");
      expect(await store.read("greeting")).toBe("héllo 日本 🚂");
    });
  });

  it("increments through lock_file", async () => {
    await withStore(async (store) => {
      expect(await store.increment("counter")).toBe(1);
      expect(await store.increment("counter")).toBe(2);
      expect(await store.decrement("counter")).toBe(1);
    });
  });

  it("serialises concurrent in-process increments through lock_file", async () => {
    await withStore(async (store) => {
      await store.write("counter", 0);
      await Promise.all([
        store.increment("counter"),
        store.increment("counter"),
        store.increment("counter"),
      ]);
      expect(await store.read("counter")).toBe(3);
    });
  });

  it("increment waits for a lock another holder has on the entry", async () => {
    await withStore(async (store, dir) => {
      await store.write("counter", 0);
      const entry = readdirSync(dir, { recursive: true, withFileTypes: true }).find((e) =>
        e.isFile(),
      )!;
      await File.openAsync(join(entry.parentPath, entry.name), "r+", async (holder) => {
        await holder.flockAsync(File.LOCK_EX);
        let done = false;
        const increment = store.increment("counter").then((value) => {
          done = true;
          return value;
        });
        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(done).toBe(false);
        await store.write("counter", 5);
        await holder.flockAsync(File.LOCK_UN);
        expect(await increment).toBe(6);
      });
    });
  });

  it("inspect reports the cache path and options", async () => {
    await withStore(async (store, dir) => {
      expect(store.inspect()).toBe(
        `#<ActiveSupport::Cache::FileStore cache_path=${dir}, options={:compress=>true, :compressThreshold=>1024}>`,
      );
    });
  });

  it("MemoryStore inspect reports entry count and size", async () => {
    const store = new MemoryStore();
    expect(store.inspect()).toMatch(
      /^#<ActiveSupport::Cache::MemoryStore entries=0, size=0, options=\{.*\}>$/,
    );
    await store.write("foo", "bar");
    expect(store.inspect()).toMatch(
      /^#<ActiveSupport::Cache::MemoryStore entries=1, size=\d+, options=\{.*\}>$/,
    );
  });
});
