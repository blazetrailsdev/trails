import { afterEach, describe, expect, it, vi } from "vitest";
import { Dir } from "../lib/dir.js";
import { File } from "../lib/file.js";
import { Process } from "../lib/process.js";
import { PStore } from "../lib/pstore.js";

const file = File.join(Dir.tmpdir(), `pstore.trails.${Process.pid}`);

describe("PStore (trails)", () => {
  afterEach(async () => {
    await File.deleteAsync(file).catch(() => null);
  });

  it("fetch raises for an undefined key and answers a given default", async () => {
    const pstore = await PStore.new(file);
    await pstore.transaction(() => {
      expect(() => pstore.fetch("nope")).toThrow(new PStore.Error("undefined key 'nope'"));
      expect(() => pstore.fetch(Symbol.for("nope"))).toThrow("undefined key 'nope'");
      expect(pstore.fetch("nope", null)).toBeNull();
      pstore.set("nope", 1);
      expect(pstore.fetch("nope")).toBe(1);
      expect(pstore.delete("nope")).toBe(1);
    });
    expect(() => pstore.get("nope")).toThrow(new PStore.Error("not in transaction"));
  });

  it("a smaller table truncates the file, whether or not ultra safe", async () => {
    for (const ultraSafe of [false, true]) {
      const pstore = await PStore.new(file);
      pstore.ultraSafe = ultraSafe;
      await pstore.transaction(() => pstore.set("long", "x".repeat(500)));
      await pstore.transaction(() => pstore.delete("long"));
      expect(await File.binreadAsync(file)).toEqual(new Uint8Array([4, 8, 123, 0]));
    }
  });

  it("loads before a filesystem adapter is registered", async () => {
    vi.resetModules();
    vi.stubGlobal("process", undefined);
    try {
      expect(await import("../lib/pstore.js")).toHaveProperty("PStore");
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it("raises for a corrupted file and a missing directory", async () => {
    await File.writeAsync(file, "\x04\x08i\x06");
    const pstore = await PStore.new(file);
    for (const readOnly of [true, false]) {
      await expect(pstore.transaction(readOnly, () => {})).rejects.toThrow(
        new PStore.Error("PStore file seems to be corrupted."),
      );
    }
    await File.writeAsync(file, '\x04\x08{\x06I"\x06a');
    await expect(pstore.transaction(true, () => {})).rejects.toThrow("marshal data too short");
    const missing = PStore.new("/no/such/dir/store");
    await expect(missing).rejects.toThrow("directory /no/such/dir does not exist");
  });
});
