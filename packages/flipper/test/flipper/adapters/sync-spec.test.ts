import { Set } from "@blazetrails/ruby-compat/set";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

const { Memory, Strict, Sync } = Flipper.Adapters;

describe("Flipper::Adapters::Sync", () => {
  let localAdapter: OperationLogger;
  let remoteAdapter: OperationLogger;
  let local: DSL;
  let remote: DSL;

  beforeEach(() => {
    localAdapter = new OperationLogger(new Memory());
    remoteAdapter = new OperationLogger(new Memory());
    local = Flipper.new(localAdapter);
    remote = Flipper.new(remoteAdapter);
  });

  const subject = () => Sync.new(localAdapter, remoteAdapter, { interval: 1 });

  aFlipperAdapter(subject);
  anAdapterThatStoresItsSyncVersion(subject);

  it("keeps the sync version in the local adapter only", async () => {
    const adapter = await subject();
    await adapter.setSyncVersion(new Flipper.SyncVersion("scope", 10));
    expect(await localAdapter.syncVersion()).toEqual(await adapter.syncVersion());
    expect(await remoteAdapter.syncVersion()).toBeNull();
  });

  describe("when local has never been synced", () => {
    it("syncs boolean", async () => {
      await remote.enable("search");
      const adapter = await subject();
      expect(await Flipper.new(adapter).get("search").booleanValue()).toBe(true);
      expect([...(await adapter.features())].sort()).toEqual(["search"]);
    });

    it("syncs actor", async () => {
      const actor = new Flipper.Actor("User;1000");
      await remote.enableActor("search", actor);
      const adapter = await subject();
      expect(await Flipper.new(adapter).get("search").actorsValue()).toEqual(
        new Set([actor.flipperId]),
      );
      expect([...(await adapter.features())].sort()).toEqual(["search"]);
    });

    it("syncs group", async () => {
      await remote.enableGroup("search", "staff");
      const adapter = await subject();
      expect(await Flipper.new(adapter).get("search").groupsValue()).toEqualRuby(
        new Set(["staff"]),
      );
      expect([...(await adapter.features())].sort()).toEqual(["search"]);
    });

    it("syncs percentage of actors", async () => {
      await remote.enablePercentageOfActors("search", 25);
      const adapter = await subject();
      expect(await Flipper.new(adapter).get("search").percentageOfActorsValue()).toEqual(25);
      expect([...(await adapter.features())].sort()).toEqual(["search"]);
    });

    it("syncs percentage of time", async () => {
      await remote.enablePercentageOfTime("search", 15);
      const adapter = await subject();
      expect(await Flipper.new(adapter).get("search").percentageOfTimeValue()).toEqual(15);
      expect([...(await adapter.features())].sort()).toEqual(["search"]);
    });
  });

  it("enables boolean locally when remote feature boolean enabled", async () => {
    await remote.disable("search");
    await local.disable("search");
    await remote.enable("search");
    await subject();
    expect(await local.get("search").booleanValue()).toBe(true);
  });

  it("disables boolean locally when remote feature disabled", async () => {
    await remote.enable("search");
    await local.enable("search");
    await remote.disable("search");
    await subject();
    expect(await local.get("search").booleanValue()).toBe(false);
  });

  it("adds local actor when remote actor is added", async () => {
    const actor = new Flipper.Actor("User;235");
    await remote.enableActor("search", actor);
    await subject();
    expect(await local.get("search").actorsValue()).toEqualRuby(new Set([actor.flipperId]));
  });

  it("removes local actor when remote actor is removed", async () => {
    const actor = new Flipper.Actor("User;235");
    await remote.enableActor("search", actor);
    await local.enableActor("search", actor);
    await remote.disable("search", actor);
    await subject();
    expect(await local.get("search").actorsValue()).toEqualRuby(new Set());
  });

  it("adds local group when remote group is added", async () => {
    const group = new Flipper.Types.Group("staff");
    await remote.enableGroup("search", group);
    await subject();
    expect(await local.get("search").groupsValue()).toEqualRuby(new Set(["staff"]));
  });

  it("removes local group when remote group is removed", async () => {
    const group = new Flipper.Types.Group("staff");
    await remote.enableGroup("search", group);
    await local.enableGroup("search", group);
    await remote.disable("search", group);
    await subject();
    expect(await local.get("search").groupsValue()).toEqualRuby(new Set());
  });

  it("updates percentage of actors when remote is updated", async () => {
    await remote.enablePercentageOfActors("search", 10);
    await local.enablePercentageOfActors("search", 10);
    await remote.enablePercentageOfActors("search", 15);
    await subject();
    expect(await local.get("search").percentageOfActorsValue()).toEqual(15);
  });

  it("updates percentage of time when remote is updated", async () => {
    await remote.enablePercentageOfTime("search", 10);
    await local.enablePercentageOfTime("search", 10);
    await remote.enablePercentageOfTime("search", 15);
    await subject();
    expect(await local.get("search").percentageOfTimeValue()).toEqual(15);
  });

  describe("when local and remote match", () => {
    it("does not update boolean enabled", async () => {
      await local.enable("search");
      await remote.enable("search");
      localAdapter.reset();
      await subject();
      expect(localAdapter.count("enable")).toBe(0);
    });

    it("does not update boolean disabled", async () => {
      await local.disable("search");
      await remote.disable("search");
      localAdapter.reset();
      await subject();
      expect(localAdapter.count("disable")).toBe(0);
    });

    it("does not update actors", async () => {
      const actor = new Flipper.Actor("User;235");
      await local.enableActor("search", actor);
      await remote.enableActor("search", actor);
      localAdapter.reset();
      await subject();
      expect(localAdapter.count("enable")).toBe(0);
      expect(localAdapter.count("disable")).toBe(0);
    });

    it("does not update groups", async () => {
      const group = new Flipper.Types.Group("staff");
      await local.enableGroup("search", group);
      await remote.enableGroup("search", group);
      localAdapter.reset();
      await subject();
      expect(localAdapter.count("enable")).toBe(0);
      expect(localAdapter.count("disable")).toBe(0);
    });

    it("does not update percentage of actors", async () => {
      await local.enablePercentageOfActors("search", 10);
      await remote.enablePercentageOfActors("search", 10);
      localAdapter.reset();
      await subject();
      expect(localAdapter.count("enable")).toBe(0);
      expect(localAdapter.count("disable")).toBe(0);
    });

    it("does not update percentage of time", async () => {
      await local.enablePercentageOfTime("search", 10);
      await remote.enablePercentageOfTime("search", 10);
      localAdapter.reset();
      await subject();
      expect(localAdapter.count("enable")).toBe(0);
      expect(localAdapter.count("disable")).toBe(0);
    });
  });

  it("synchronizes for #features", async () => {
    const adapter = await subject();
    const synchronize = vi.spyOn(adapter, "synchronize" as never);
    await adapter.features();
    expect(synchronize).toHaveBeenCalledOnce();
  });

  it("synchronizes for #get", async () => {
    const adapter = await subject();
    const synchronize = vi.spyOn(adapter, "synchronize" as never);
    await adapter.get(Flipper.new(adapter).get("search"));
    expect(synchronize).toHaveBeenCalledOnce();
  });

  it("synchronizes for #get_multi", async () => {
    const adapter = await subject();
    const synchronize = vi.spyOn(adapter, "synchronize" as never);
    await adapter.getMulti([Flipper.new(adapter).get("search")]);
    expect(synchronize).toHaveBeenCalledOnce();
  });

  it("synchronizes for #get_all", async () => {
    const adapter = await subject();
    const synchronize = vi.spyOn(adapter, "synchronize" as never);
    await adapter.getAll();
    expect(synchronize).toHaveBeenCalledOnce();
  });

  it("does not raise sync exceptions", async () => {
    const exception = new StandardError();
    const getAll = vi.spyOn(remoteAdapter, "getAll").mockRejectedValue(exception);
    await expect((async () => await (await subject()).getAll())()).resolves.not.toThrow();
    expect(getAll).toHaveBeenCalled();
  });

  describe("#adapter_stack", () => {
    it("returns the tree representation", async () => {
      expect((await subject()).adapterStack()).toEqual(
        "sync(local: operation_logger -> memory, remote: operation_logger -> memory)",
      );
    });

    it("shows nested adapters in the tree", async () => {
      const memory = new Memory();
      const strict = new Strict(new Memory());
      const adapter = await Sync.new(memory, strict, { interval: 1 });
      expect(adapter.adapterStack()).toEqual("sync(local: memory, remote: strict -> memory)");
    });
  });
});
