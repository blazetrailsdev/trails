import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Adapter } from "../../../../lib/adapter.js";
import type { DSL } from "../../../../lib/dsl.js";
import { Flipper } from "../../../../lib/flipper.js";

const { ActorLimit, Memoizable, Memory, Sync } = Flipper.Adapters;
const { Synchronizer } = Sync;

describe("Flipper::Adapters::Sync::Synchronizer", () => {
  let local: Adapter;
  let remote: Adapter;
  let localFlipper: DSL;
  let remoteFlipper: DSL;
  let instrumenter: InstanceType<typeof Flipper.Instrumenters.Memory>;
  let subject: InstanceType<typeof Synchronizer>;

  const exceptionEvents = () => instrumenter.eventsByName("synchronizer_exception.flipper");
  const operationEvents = (operation: string) =>
    instrumenter
      .eventsByName("feature_operation.flipper")
      .filter((e) => e.payload.operation === operation);
  const featureNames = (events: ReturnType<typeof operationEvents>) =>
    events.map((e) => String(e.payload.feature_name));
  const keys = async (flipper: DSL) => [...(await flipper.features())].map((f) => f.key);

  beforeEach(() => {
    local = new Memory();
    remote = new Memory();
    localFlipper = Flipper.new(local);
    remoteFlipper = Flipper.new(remote);
    instrumenter = new Flipper.Instrumenters.Memory();
    subject = new Synchronizer(local, remote, { instrumenter });
  });

  it("instruments call", async () => {
    await subject.call();
    expect(exceptionEvents().length).toBe(0);

    const events = instrumenter.eventsByName("synchronizer_call.flipper");
    expect(events.length).toBe(1);
  });

  it("raises errors by default", async () => {
    const exception = new StandardError();
    const getAll = vi.spyOn(remote, "getAll").mockRejectedValue(exception);

    await expect(subject.call()).rejects.toThrow(exception);
    expect(getAll).toHaveBeenCalledOnce();
  });

  describe("when raise disabled", () => {
    beforeEach(() => {
      const options = {
        instrumenter,
        raise: false,
      };
      subject = new Synchronizer(local, remote, options);
    });

    it("does not raise, but instruments exceptions for visibility", async () => {
      const exception = new StandardError();
      const getAll = vi.spyOn(remote, "getAll").mockRejectedValue(exception);

      await expect(subject.call()).resolves.not.toThrow();
      expect(getAll).toHaveBeenCalledOnce();

      const events = exceptionEvents();
      expect(events.length).toBe(1);

      const event = events[0];
      expect(event.payload.exception).toBe(exception);
    });
  });

  describe("#call", () => {
    it("returns nothing", async () => {
      expect(await subject.call()).toBeNull();
      expect(exceptionEvents().length).toBe(0);
    });

    it("syncs each remote feature to local", async () => {
      await remoteFlipper.enable("search");
      await remoteFlipper.enablePercentageOfTime("logging", 10);

      await subject.call();
      expect(exceptionEvents().length).toBe(0);

      expect(await localFlipper.get("search").booleanValue()).toEqual(true);
      expect(await localFlipper.get("logging").percentageOfTimeValue()).toEqual(10);
      expect((await keys(localFlipper)).sort()).toEqual(["logging", "search"]);
    });

    it("adds features in remote that are not in local", async () => {
      await remoteFlipper.add("search");

      await subject.call();
      expect(exceptionEvents().length).toBe(0);

      expect(await keys(localFlipper)).toEqual(["search"]);
    });

    it("removes features in local that are not in remote", async () => {
      await localFlipper.add("stats");

      await subject.call();
      expect(exceptionEvents().length).toBe(0);

      expect(await keys(localFlipper)).toEqual([]);
    });

    it("emits feature_operation.flipper events when syncing", async () => {
      await remoteFlipper.enable("search");

      await subject.call();

      const enableEvents = operationEvents("enable");
      expect(enableEvents).not.toBeEmpty();
      expect(featureNames(enableEvents)).toContain("search");
    });

    it("emits feature_operation.flipper events when adding features", async () => {
      await remoteFlipper.add("new_feature");

      await subject.call();

      const addEvents = operationEvents("add");
      expect(addEvents).not.toBeEmpty();
      expect(featureNames(addEvents)).toContain("new_feature");
    });

    it("emits feature_operation.flipper events when removing features", async () => {
      await localFlipper.add("old_feature");

      await subject.call();

      const removeEvents = operationEvents("remove");
      expect(removeEvents).not.toBeEmpty();
      expect(featureNames(removeEvents)).toContain("old_feature");
    });
  });

  describe("with ActorLimit adapter wrapping local", () => {
    const limit = 10;
    let limitedLocalFlipper: DSL;

    const enableRemoteActors = async () => {
      for (let i = 0; i < 20; i++) {
        await remoteFlipper.get("search").enableActor(new Flipper.Actor(`User;${i}`));
      }
    };

    beforeEach(() => {
      const limitedLocal = new ActorLimit(local, limit);
      limitedLocalFlipper = Flipper.new(limitedLocal);
      subject = new Synchronizer(limitedLocal, remote, { instrumenter });
    });

    it("syncs actors even when remote has more actors than local limit", async () => {
      await enableRemoteActors();

      await expect(subject.call()).resolves.not.toThrow();

      expect((await limitedLocalFlipper.get("search").actorsValue()).size).toEqual(20);
    });

    it("syncs new actors added to remote after initial sync", async () => {
      await enableRemoteActors();

      await subject.call();
      expect((await limitedLocalFlipper.get("search").actorsValue()).size).toEqual(20);

      await remoteFlipper.get("search").enableActor(new Flipper.Actor("User;20"));

      await expect(subject.call()).resolves.not.toThrow();
      const actorsValue = await limitedLocalFlipper.get("search").actorsValue();
      expect(actorsValue.size).toEqual(21);
      expect([...actorsValue]).toContain("User;20");
    });

    it("still enforces limit for direct enable operations", async () => {
      await enableRemoteActors();
      await subject.call();

      await expect(
        limitedLocalFlipper.get("search").enableActor(new Flipper.Actor("User;new")),
      ).rejects.toThrow(ActorLimit.LimitExceeded);
    });
  });

  describe("sync versions", () => {
    const newer = new Flipper.SyncVersion("scope", 10);
    const older = new Flipper.SyncVersion("scope", 8);

    beforeEach(async () => {
      await localFlipper.enable("search");
    });

    it("skips remote flags older than the ones local last synced", async () => {
      await local.setSyncVersion(newer);
      await remote.setSyncVersion(older);

      const getAll = vi.spyOn(local, "getAll");
      await subject.call();
      expect(getAll).not.toHaveBeenCalled();

      expect(await localFlipper.get("search").booleanValue()).toBe(true);
      expect(await local.syncVersion()).toEqualRuby(newer);

      const events = instrumenter.eventsByName("synchronizer_stale.flipper");
      expect(events.length).toBe(1);
      expect(events[0].payload).toEqualRuby({ local_version: newer, remote_version: older });
    });

    it("syncs remote flags with a newer sync version and records it", async () => {
      await local.setSyncVersion(older);
      await remote.setSyncVersion(newer);

      await subject.call();

      expect(await localFlipper.get("search").booleanValue()).toBe(false);
      expect(await local.syncVersion()).toEqualRuby(newer);
    });

    it("syncs remote flags with the same sync version without recording it again", async () => {
      await local.setSyncVersion(newer);
      await remote.setSyncVersion(newer);

      const setSyncVersion = vi.spyOn(local, "setSyncVersion");
      await subject.call();
      expect(setSyncVersion).not.toHaveBeenCalled();

      expect(await localFlipper.get("search").booleanValue()).toBe(false);
    });

    it("syncs remote flags from another scope and records their version", async () => {
      const other = new Flipper.SyncVersion("other", 1);
      await local.setSyncVersion(newer);
      await remote.setSyncVersion(other);

      await subject.call();

      expect(await localFlipper.get("search").booleanValue()).toBe(false);
      expect(await local.syncVersion()).toEqualRuby(other);
    });

    it("syncs remote flags without a sync version and keeps local's", async () => {
      await local.setSyncVersion(newer);

      await subject.call();

      expect(await localFlipper.get("search").booleanValue()).toBe(false);
      expect(await local.syncVersion()).toEqualRuby(newer);
    });

    it("reads and records the sync version through wrapping adapters", async () => {
      const wrappedLocal = new Memoizable(local);
      await local.setSyncVersion(newer);
      await remote.setSyncVersion(older);

      await new Synchronizer(wrappedLocal, remote).call();
      expect(await localFlipper.get("search").booleanValue()).toBe(true);

      await remote.setSyncVersion(new Flipper.SyncVersion("scope", 12));
      await new Synchronizer(wrappedLocal, remote).call();
      expect(await localFlipper.get("search").booleanValue()).toBe(false);
      expect(await local.syncVersion()).toEqualRuby(await remote.syncVersion());
    });
  });
});
