import { AtomicFixnum } from "@blazetrails/ruby-compat/concurrent/atomic-fixnum";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Poll } from "../../../lib/adapters/poll.js";
import { Flipper } from "../../../lib/flipper.js";

const { Memory } = Flipper.Adapters;

describe("Flipper::Adapters::Poll", () => {
  let remoteAdapter: InstanceType<typeof Memory>;
  let localAdapter: InstanceType<typeof Memory>;
  let poller: InstanceType<typeof Flipper.Poller>;

  beforeEach(async () => {
    remoteAdapter = new Memory(null, { threadsafe: true });
    const flipper = Flipper.new(remoteAdapter);
    await flipper.enable("search");
    await flipper.enable("analytics");
    localAdapter = new Memory(null, { threadsafe: true });
    poller = Flipper.Poller.get("for_spec", { startAutomatically: false, remoteAdapter });
  });

  it("reads and records the sync version in the local adapter", async () => {
    const instance = new Poll(poller, localAdapter);
    const version = new Flipper.SyncVersion("scope", 10);
    await instance.setSyncVersion(version);
    expect(await localAdapter.syncVersion()).toEqual(version);
    expect(await instance.syncVersion()).toEqual(version);
  });

  it("syncs in main thread if local adapter is empty", async () => {
    const instance = new Poll(poller, localAdapter);
    await instance.features();
    expect(await localAdapter.features()).toEqual(await remoteAdapter.features());
  });

  it("does not sync in main thread if local adapter is not empty", async () => {
    const flipper = Flipper.new(localAdapter);
    await flipper.import(remoteAdapter);

    const poller = {
      adapter: remoteAdapter,
      lastSyncedAt: new AtomicFixnum(0),
      start: vi.fn(async () => {}),
      sync: vi.fn(async () => {}),
    };

    const instance = new Poll(poller, localAdapter);
    await instance.features();

    expect(await localAdapter.features()).toEqual(await remoteAdapter.features());
    expect(poller.start).toHaveBeenCalledTimes(2);
    expect(poller.sync).not.toHaveBeenCalled();
  });

  it("calls the synchronizer instead of syncing into the adapter", async () => {
    let calls = 0;
    const instance = new Poll(poller, localAdapter, { synchronizer: () => (calls += 1) });
    await instance.features();
    await instance.features();

    expect(calls).toEqual(1);
    expect((await localAdapter.features()).size).toEqual(0);
  });
});
