import { Process } from "@blazetrails/ruby-compat/process";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import { MemoryAdapter } from "../../../lib/cloud/memory-adapter.js";
import { SharedMemory } from "../../../lib/cloud/shared-memory.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

const { Memory } = Flipper.Adapters;

describe("Flipper::Cloud::MemoryAdapter", () => {
  let store: OperationLogger;
  let memory: SharedMemory;
  const version = new Flipper.SyncVersion("scope", 10);

  beforeEach(() => {
    store = new OperationLogger(new Memory());
    memory = new SharedMemory();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const newSubject = () => MemoryAdapter.new(store, memory);

  aFlipperAdapter(newSubject);
  anAdapterThatStoresItsSyncVersion(newSubject);

  it("reads only from memory", async () => {
    await Flipper.new(memory).enable("search");
    store.reset();

    const flipper = Flipper.new(await newSubject(), { memoize: false });
    expect(await flipper.isEnabled("search")).toBe(true);
    expect([...(await flipper.features())].map(({ key }) => key)).toEqual(["search"]);
    await flipper.preloadAll();
    await flipper.preload(["search"]);

    expect(store.operations).toBeEmpty();
  });

  it("writes to the adapter, then memory", async () => {
    await Flipper.new(await newSubject()).enableActor("search", new Flipper.Actor("User;1"));

    expect(await store.getAll()).toEqualRuby(await memory.getAll());
    expect((await memory.getAll())["search"].actors).toEqualRuby(new Set(["User;1"]));
  });

  it("leaves memory alone when the adapter write fails", async () => {
    vi.spyOn(store, "enable").mockRejectedValue(new RuntimeError("down"));

    await expect(Flipper.new(await newSubject()).enable("search")).rejects.toThrow("down");
    expect((await memory.getAll())["search"].boolean).toBeNull();
  });

  it("reads the sync version from the adapter and writes it to both", async () => {
    const subject = await newSubject();
    await memory.setSyncVersion(new Flipper.SyncVersion("scope", 99));
    expect(await subject.syncVersion()).toBeNull();

    await subject.setSyncVersion(version);
    expect(await store.syncVersion()).toEqual(version);
    expect(await memory.syncVersion()).toEqual(version);
  });

  it("reads the adapter again only after a copy that may have caught a sync", async () => {
    let now = 100;
    vi.spyOn(Process, "clockGettime").mockImplementation(() => now);
    await Flipper.new(store).enable("search");
    await store.setSyncVersion(version);
    await memory.import(store, { recopy: true });
    await Flipper.new(store).enable("analytics");
    const subject = await newSubject();
    store.reset();

    now = 101;
    expect(await subject.features()).toEqualRuby(new Set(["search", "analytics"]));
    now = 102;
    expect(await subject.features()).toEqualRuby(new Set(["search", "analytics"]));
    now = 110;
    await subject.features();
    expect(store.operations.map(({ type }) => type)).toEqual([
      "getAll",
      "syncVersion",
      "getAll",
      "syncVersion",
    ]);
  });

  describe("with refresh_interval", () => {
    let now: number;
    let subject: MemoryAdapter;

    beforeEach(async () => {
      now = 100;
      vi.spyOn(Process, "clockGettime").mockImplementation(() => now);
      subject = await MemoryAdapter.new(store, memory, { refreshInterval: 10 });
      await Flipper.new(store).enable("search");
      await store.setSyncVersion(version);
    });

    it("reloads memory from the adapter once the interval passes", async () => {
      expect(await subject.getAll()).toEqual({});

      now = 110;
      expect(Object.keys(await subject.getAll())).toEqual(["search"]);
      expect(await memory.features()).toEqualRuby(new Set(["search"]));
    });

    it("keeps serving memory while the adapter is down", async () => {
      await Flipper.new(memory).enable("analytics");
      vi.spyOn(store, "getAll").mockRejectedValue(new RuntimeError("down"));

      now = 110;
      expect(await subject.features()).toEqualRuby(new Set(["analytics"]));
    });

    it("leaves memory alone when the adapter was never synced", async () => {
      await store.setSyncVersion(null);
      await Flipper.new(memory).enable("analytics");

      now = 110;
      expect(await subject.features()).toEqualRuby(new Set(["analytics"]));
    });

    it("keeps memory when the adapter has the same version", async () => {
      await memory.setSyncVersion(version);
      await Flipper.new(memory).enable("analytics");

      now = 110;
      expect(await subject.features()).toEqualRuby(new Set(["analytics"]));
    });

    it("keeps newer flags in memory than the adapter's", async () => {
      await memory.setSyncVersion(new Flipper.SyncVersion("scope", 11));

      now = 110;
      expect(await subject.features()).toBeEmpty();
    });
  });
});
