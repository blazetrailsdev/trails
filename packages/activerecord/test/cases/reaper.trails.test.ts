import { snapshotReaperState } from "../support/reaper-state.js";
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import type { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Reaper } from "../../lib/connection-adapters/abstract/connection-pool/reaper.js";
import type { ReapablePool } from "../../lib/connection-adapters/abstract/connection-pool/reaper.js";

const FREQUENCY = 91.37;

interface ReaperInternals {
  mutex: Mutex;
  threads: Map<number, Thread>;
  _pools: Map<number, WeakRef<ReapablePool>[]>;
}

function reaperInternals(): ReaperInternals {
  return Reaper as unknown as ReaperInternals;
}

describe("Reaper", () => {
  let restoreReaperState: () => Promise<void>;

  beforeEach(() => {
    restoreReaperState = snapshotReaperState();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
  });

  afterEach(async () => {
    await restoreReaperState();
    vi.useRealTimers();
  });

  it("a reap() failure kills the reaper thread, and a later registerPool spawns a fresh one", async () => {
    let attempts = 0;
    const flakyPool: ReapablePool = {
      reap: async () => {
        attempts++;
        if (attempts === 1) throw new Error("boom");
      },
      flush: async () => {},
      prepopulate: async () => {},
      retireOldConnections: async () => {},
      keepAlive: async () => {},
      preconnect: async () => {},
      isDiscarded: () => false,
      isMaintainable: () => true,
      reaperLock: <T>(block: () => T | Promise<T>) => block(),
    };
    new Reaper(flakyPool, FREQUENCY).run();
    const thread = reaperInternals().threads.get(FREQUENCY)!;
    expect(thread.isAlive()).toBe(true);
    expect(thread.name).toBe("AR Pool Reaper");
    expect(thread.threadVariableGet("fork_safe")).toBe(true);

    await vi.advanceTimersByTimeAsync(FREQUENCY * 1000 + 1);
    expect(thread.isAlive()).toBe(false);

    new Reaper(flakyPool, FREQUENCY).run();
    expect(reaperInternals().threads.get(FREQUENCY)).not.toBe(thread);

    await vi.advanceTimersByTimeAsync(FREQUENCY * 1000 + 1);
    expect(attempts).toBe(3);
    expect(reaperInternals().threads.get(FREQUENCY)!.isAlive()).toBe(true);
  });

  it("registerPool does not wait for a reap in flight, as reap runs outside the reaper's @mutex", async () => {
    let finishReap!: () => void;
    const pool: ReapablePool = {
      reap: () => new Promise((resolve) => (finishReap = resolve)),
      flush: async () => {},
      prepopulate: async () => {},
      retireOldConnections: async () => {},
      keepAlive: async () => {},
      preconnect: async () => {},
      isDiscarded: () => false,
      isMaintainable: () => true,
      reaperLock: <T>(block: () => T | Promise<T>) => block(),
    };
    const pools = Reaper.registerPool(pool, FREQUENCY) as WeakRef<ReapablePool>[];
    await vi.advanceTimersByTimeAsync(FREQUENCY * 1000 + 1);

    const registered = Reaper.registerPool(pool, FREQUENCY);
    expect(registered).toBe(pools);
    expect(pools).toHaveLength(2);
    finishReap();
  });

  it("registerPool appends unconditionally and the thread tears down once every pool is discarded", async () => {
    let discarded = false;
    const pool: ReapablePool = {
      reap: async () => {},
      flush: async () => {},
      prepopulate: async () => {},
      retireOldConnections: async () => {},
      keepAlive: async () => {},
      preconnect: async () => {},
      isDiscarded: () => discarded,
      isMaintainable: () => true,
      reaperLock: <T>(block: () => T | Promise<T>) => block(),
    };
    await Reaper.registerPool(pool, FREQUENCY);
    expect(Reaper.registerPool(pool, FREQUENCY)).toHaveLength(2);

    discarded = true;
    await vi.advanceTimersByTimeAsync(FREQUENCY * 1000 + 1);
    expect(reaperInternals()._pools.has(FREQUENCY)).toBe(false);
    expect(reaperInternals().threads.has(FREQUENCY)).toBe(false);
  });

  it("run registers on a Thread when the reaper holds the lock", async () => {
    const pool: ReapablePool = {
      reap: async () => {},
      flush: async () => {},
      prepopulate: async () => {},
      retireOldConnections: async () => {},
      keepAlive: async () => {},
      preconnect: async () => {},
      isDiscarded: () => false,
      isMaintainable: () => true,
      reaperLock: <T>(block: () => T | Promise<T>) => block(),
    };
    let release!: () => void;
    const held = reaperInternals().mutex.synchronize(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const registered = new Reaper(pool, FREQUENCY).run();
    expect(registered).toBeInstanceOf(Thread);
    expect(reaperInternals()._pools.get(FREQUENCY)).toBeUndefined();

    release();
    await held;
    await (registered as Thread).join();
    expect(
      reaperInternals()
        ._pools.get(FREQUENCY)!
        .map((ref) => ref.deref()),
    ).toEqual([pool]);
  });

  it("a killed reaper thread stops reaping", async () => {
    let reaps = 0;
    const pool: ReapablePool = {
      reap: async () => {
        reaps++;
      },
      flush: async () => {},
      prepopulate: async () => {},
      retireOldConnections: async () => {},
      keepAlive: async () => {},
      preconnect: async () => {},
      isDiscarded: () => false,
      isMaintainable: () => true,
      reaperLock: <T>(block: () => T | Promise<T>) => block(),
    };
    new Reaper(pool, FREQUENCY).run();
    const thread = reaperInternals().threads.get(FREQUENCY)!;
    expect(thread.holdsProcess).toBe(false);
    thread.kill();

    await vi.advanceTimersByTimeAsync(2 * (FREQUENCY * 1000 + 1));
    expect(reaps).toBe(0);
  });

  it("discardPool of the last pool at a frequency removes the entry and kills the thread", async () => {
    const pool: ReapablePool = {
      reap: async () => {},
      flush: async () => {},
      prepopulate: async () => {},
      retireOldConnections: async () => {},
      keepAlive: async () => {},
      preconnect: async () => {},
      isDiscarded: () => false,
      isMaintainable: () => true,
      reaperLock: <T>(block: () => T | Promise<T>) => block(),
    };
    new Reaper(pool, FREQUENCY).run();
    const thread = reaperInternals().threads.get(FREQUENCY)!;

    await Reaper.discardPool(pool);

    expect(reaperInternals()._pools.has(FREQUENCY)).toBe(false);
    expect(reaperInternals().threads.has(FREQUENCY)).toBe(false);
    expect(thread.isAlive()).toBe(false);
  });

  it("discardPool of one of two pools at a frequency keeps the entry and the thread", async () => {
    const makePool = (): ReapablePool => ({
      reap: async () => {},
      flush: async () => {},
      prepopulate: async () => {},
      retireOldConnections: async () => {},
      keepAlive: async () => {},
      preconnect: async () => {},
      isDiscarded: () => false,
      isMaintainable: () => true,
      reaperLock: <T>(block: () => T | Promise<T>) => block(),
    });
    const first = makePool();
    const second = makePool();
    new Reaper(first, FREQUENCY).run();
    new Reaper(second, FREQUENCY).run();
    const thread = reaperInternals().threads.get(FREQUENCY)!;

    await Reaper.discardPool(first);

    expect(
      reaperInternals()
        ._pools.get(FREQUENCY)!
        .map((ref) => ref.deref()),
    ).toEqual([second]);
    expect(reaperInternals().threads.get(FREQUENCY)).toBe(thread);
    expect(thread.isAlive()).toBe(true);
  });
});
