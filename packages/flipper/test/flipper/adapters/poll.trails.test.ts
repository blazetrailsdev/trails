import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Poll } from "../../../lib/adapters/poll.js";
import { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import { captureOutput } from "../../support/spec-helpers.js";

const { Memory } = Flipper.Adapters;

describe("Flipper::Adapters::Poll", () => {
  let remoteAdapter: InstanceType<typeof Memory>;
  let localAdapter: InstanceType<typeof Memory>;
  let poller: InstanceType<typeof Flipper.Poller>;

  beforeEach(async () => {
    remoteAdapter = new Memory();
    localAdapter = new Memory();
    await Flipper.new(remoteAdapter).enable("search");
    poller = Flipper.Poller.get("poll_trails", { remoteAdapter });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps Flipper.instance synchronous, and the first check sees the remote flags", async () => {
    Flipper.configure((config) => config.adapter(() => new Poll(poller, localAdapter)));

    expect(Flipper.instance).toBeInstanceOf(DSL);
    expect(await Flipper.isEnabled("search")).toBe(true);
  });

  it("serves the local adapter when the first sync fails", async () => {
    vi.spyOn(remoteAdapter, "getAll").mockRejectedValue(new StandardError("down"));
    const instance = new Poll(poller, localAdapter);

    expect((await instance.features()).size).toBe(0);
    expect(poller.thread!.isAlive()).toBe(true);
  });

  it("raises what the local adapter raises, and tries the first sync again on the next read", async () => {
    vi.spyOn(localAdapter, "features").mockRejectedValueOnce(new StandardError("no database"));
    const instance = new Poll(poller, localAdapter);

    await expect(instance.features()).rejects.toThrow(new StandardError("no database"));
    expect([...(await instance.features())]).toEqual(["search"]);
  });

  it("joins the first sync until it has succeeded, and not on later reads", async () => {
    const join = vi.spyOn(Thread.prototype, "join");
    const instance = new Poll(poller, localAdapter);
    await instance.features();
    expect(join).toHaveBeenCalledTimes(1);

    await instance.features();
    expect(join).toHaveBeenCalledTimes(1);
  });

  it("syncs the local adapter again after the poller has polled", async () => {
    const instance = new Poll(poller, localAdapter);
    expect([...(await instance.features())]).toEqual(["search"]);

    await Flipper.new(remoteAdapter).enable("analytics");
    await poller.sync();

    expect([...(await instance.features())].sort()).toEqual(["analytics", "search"]);
  });
});

describe("Flipper::Poller", () => {
  it("polls on a thread that does not hold the process, until it is stopped", async () => {
    vi.useFakeTimers();
    try {
      const remoteAdapter = new Memory();
      const getAll = vi.spyOn(remoteAdapter, "getAll");
      const poller = new Flipper.Poller({
        remoteAdapter,
        interval: 3600,
        shutdownAutomatically: false,
      });
      await poller.start();
      expect(poller.thread!.holdsProcess).toBe(false);

      await vi.advanceTimersByTimeAsync(31_000);
      expect(getAll).toHaveBeenCalledTimes(1);

      await poller.stop();
      expect(poller.thread!.isAlive()).toBe(false);
      await vi.advanceTimersByTimeAsync(3_700_000);
      expect(getAll).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps polling after a sync raises", async () => {
    vi.useFakeTimers();
    try {
      const remoteAdapter = new Memory();
      const getAll = vi.spyOn(remoteAdapter, "getAll").mockRejectedValue(new StandardError("down"));
      const poller = new Flipper.Poller({ remoteAdapter, shutdownAutomatically: false });
      await poller.start();

      await vi.advanceTimersByTimeAsync(25_000);
      expect(getAll.mock.calls.length).toBeGreaterThan(1);
      await poller.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("kills its own thread when a polled response asks for a shutdown", async () => {
    vi.useFakeTimers();
    try {
      const remoteAdapter = Object.assign(new Memory(), {
        lastGetAllResponse: async () => new Map([["poll-shutdown", "true"]]),
      });
      const poller = new Flipper.Poller({ remoteAdapter, shutdownAutomatically: false });
      await poller.start();
      const { thread } = poller;

      await vi.advanceTimersByTimeAsync(2_000);
      expect(thread!.isAlive()).toBe(false);
      await poller.start();
      expect(poller.thread).toBe(thread);
    } finally {
      vi.useRealTimers();
    }
  });

  it("raises for a missing remote adapter", () => {
    expect(() => new Flipper.Poller()).toThrow("key not found: :remoteAdapter");
  });

  it("warns with the Float it was given when the interval is too short", async () => {
    const output = await captureOutput(
      () =>
        new Flipper.Poller({
          remoteAdapter: new Memory(),
          interval: 5,
          shutdownAutomatically: false,
        }),
    );
    expect(output).toBe(
      "Flipper::Cloud poll interval must be greater than or equal to 10 but was 5.0. Setting interval to 10.\n",
    );
  });
});
