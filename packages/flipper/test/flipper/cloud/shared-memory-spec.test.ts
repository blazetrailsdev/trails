import { Process } from "@blazetrails/ruby-compat/process";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SharedMemory } from "../../../lib/cloud/shared-memory.js";
import { Flipper } from "../../../lib/flipper.js";

const { Memory } = Flipper.Adapters;

describe("Flipper::Cloud::SharedMemory", () => {
  let subject: SharedMemory;
  const version = (number: number) => new Flipper.SyncVersion("scope", number);
  const databaseDown = () => {
    throw new RuntimeError("database down");
  };

  beforeEach(() => {
    subject = new SharedMemory();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("records a version once its sync finishes, never nil", async () => {
    expect(await subject.isSynced(version(2))).toBe(false);

    await subject.sync(version(2), () => {});
    expect(await subject.isSynced(version(2))).toBe(true);
    expect(await subject.isSynced(version(3))).toBe(false);

    await subject.sync(null, () => {});
    expect(await subject.isSynced(null)).toBe(false);
  });

  it("records nothing when the sync raises", async () => {
    await expect(subject.sync(version(2), databaseDown)).rejects.toThrow("database down");
    expect(await subject.isSynced(version(2))).toBe(false);
  });

  it("records nothing when syncs overlap", async () => {
    const started = new Queue<boolean>();
    const finish = new Queue<boolean>();
    const older = new Thread(async () => {
      Thread.current().abortOnException = true;
      await subject.sync(version(2), async () => {
        started.push(true);
        await finish.pop();
      });
    });
    await started.pop();

    await subject.sync(version(3), () => {});
    finish.push(true);
    await older.join();

    expect(await subject.isSynced(version(2))).toBe(false);
    expect(await subject.isSynced(version(3))).toBe(false);

    await subject.sync(version(3), () => {});
    expect(await subject.isSynced(version(3))).toBe(true);
  });

  it("records a version that several threads synced at the same time", async () => {
    const started = new Queue<boolean>();
    const finish = new Queue<boolean>();
    const first = new Thread(async () => {
      Thread.current().abortOnException = true;
      await subject.sync(version(2), async () => {
        started.push(true);
        await finish.pop();
      });
    });
    await started.pop();

    await subject.sync(version(2), () => {});
    finish.push(true);
    await first.join();

    expect(await subject.isSynced(version(2))).toBe(true);
  });

  it("forgets a version when another sync of it fails after it was recorded", async () => {
    const started = new Queue<boolean>();
    const finish = new Queue<boolean>();
    const failing = new Thread(async () => {
      try {
        await subject.sync(version(2), async () => {
          started.push(true);
          await finish.pop();
          throw new RuntimeError("database down");
        });
      } catch (e) {
        if (!(e instanceof RuntimeError)) throw e;
      }
    });
    await started.pop();

    await subject.sync(version(2), () => {});
    expect(await subject.isSynced(version(2))).toBe(true);

    finish.push(true);
    await failing.join();
    expect(await subject.isSynced(version(2))).toBe(false);
  });

  it("forgets the recorded version when a sync without a version fails", async () => {
    await subject.sync(version(2), () => {});
    await expect(subject.sync(null, databaseDown)).rejects.toThrow("database down");
    expect(await subject.isSynced(version(2))).toBe(false);
  });

  it("records nothing for a sync still running when another sync of its version fails", async () => {
    const started = new Queue<boolean>();
    const finish = new Queue<boolean>();
    const running = new Thread(async () => {
      Thread.current().abortOnException = true;
      await subject.sync(version(2), async () => {
        started.push(true);
        await finish.pop();
      });
    });
    await started.pop();

    await expect(subject.sync(version(2), databaseDown)).rejects.toThrow("database down");
    finish.push(true);
    await running.join();

    expect(await subject.isSynced(version(2))).toBe(false);
  });

  it("records nothing when a sync of another version starts during one of the same version", async () => {
    const started = new Queue<boolean>();
    const finish = new Queue<boolean>();
    const threads = Array.from(
      { length: 2 },
      () =>
        new Thread(async () => {
          Thread.current().abortOnException = true;
          await subject.sync(version(2), async () => {
            started.push(true);
            await finish.pop();
          });
        }),
    );
    for (let i = 0; i < 2; i++) await started.pop();

    await subject.sync(version(3), () => {});
    for (let i = 0; i < 2; i++) finish.push(true);
    for (const thread of threads) await thread.join();

    expect(await subject.isSynced(version(2))).toBe(false);
    expect(await subject.isSynced(version(3))).toBe(false);
  });

  it("lets one caller claim the store check for each poll", async () => {
    expect(await subject.claimStoreCheck(10.0)).toBe(true);
    expect(await subject.claimStoreCheck(10.0)).toBe(false);
    expect(await subject.claimStoreCheck(20.0)).toBe(true);
  });

  it("never lets an older poll take the store check back from a newer one", async () => {
    await subject.claimStoreCheck(20.0);
    expect(await subject.claimStoreCheck(10.0)).toBe(false);
    expect(await subject.claimStoreCheck(20.0)).toBe(false);
  });

  it("lets another caller claim a poll whose check was given back", async () => {
    await subject.claimStoreCheck(10.0);
    await subject.releaseStoreCheck(10.0);
    expect(await subject.claimStoreCheck(10.0)).toBe(true);
  });

  describe("#reload", () => {
    let store: InstanceType<typeof Memory>;
    let now: number;

    beforeEach(async () => {
      store = new Memory();
      now = 100;
      const clockGettime = Process.clockGettime.bind(Process);
      vi.spyOn(Process, "clockGettime").mockImplementation((clockId, unit) =>
        clockId === Process.CLOCK_MONOTONIC && unit === ":float_second"
          ? now
          : clockGettime(clockId, unit),
      );
      await Flipper.new(store).enable("search");
      await store.setSyncVersion(version(2));
    });

    it("imports a new version", async () => {
      await subject.reload(store);
      expect(await subject.syncVersion()).toEqualRuby(version(2));
      expect(await subject.features()).toEqualRuby(new Set(["search"]));
    });

    it("does nothing when the store was never synced", async () => {
      await store.setSyncVersion(null);
      await subject.reload(store);
      expect(await subject.features()).toBeEmpty();
    });

    it("copies again until a copy changes nothing an interval after the last change", async () => {
      await subject.reload(store);
      await Flipper.new(store).enable("analytics");

      await subject.reload(store);
      expect(await subject.features()).toEqualRuby(new Set(["search"]));

      now = 110;
      await subject.reload(store);
      expect(await subject.features()).toEqualRuby(new Set(["search", "analytics"]));

      now = 120;
      await subject.reload(store);
      now = 130;
      const getAll = vi.spyOn(store, "getAll");
      await subject.reload(store);
      expect(getAll).not.toHaveBeenCalled();
    });

    it("keeps copying when a copy matches one made moments before", async () => {
      now = 100.99;
      await subject.reload(store);
      now = 101.01;
      await subject.import(store, { recopy: true });
      await Flipper.new(store).enable("analytics");

      now = 110;
      await subject.reload(store);
      expect(await subject.features()).toEqualRuby(new Set(["search", "analytics"]));
    });

    it("waits a whole interval to copy again, not just until the next second", async () => {
      now = 100.99;
      await subject.reload(store);
      now = 101.01;
      await subject.recopy(store);
      await Flipper.new(store).enable("analytics");

      now = 102;
      await subject.recopy(store);
      expect(await subject.features()).toEqualRuby(new Set(["search", "analytics"]));
    });

    it("copies again on #recopy only when a copy is pending", async () => {
      const getAll = vi.spyOn(store, "getAll");
      now = 110;
      await subject.recopy(store);
      expect(await subject.features()).toBeEmpty();
      expect(getAll).not.toHaveBeenCalled();
    });

    it("copies a pending copy again on #recopy", async () => {
      await subject.reload(store);
      await Flipper.new(store).enable("analytics");

      now = 101;
      await subject.recopy(store);
      expect(await subject.features()).toEqualRuby(new Set(["search", "analytics"]));
    });

    it("keeps complete flags imported after a copy of the store", async () => {
      await subject.import(store, { recopy: true });
      const complete = new Memory();
      await Flipper.new(complete).enable("analytics");
      await complete.setSyncVersion(version(2));
      await subject.import(complete);

      now = 110;
      const getAll = vi.spyOn(store, "getAll");
      await subject.reload(store);
      expect(await subject.features()).toEqualRuby(new Set(["analytics"]));
      expect(getAll).not.toHaveBeenCalled();
    });
  });
});
