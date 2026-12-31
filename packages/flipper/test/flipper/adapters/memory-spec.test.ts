import { Set } from "@blazetrails/ruby-compat/set";
import { beforeEach, describe, expect, it } from "vitest";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";
import type { SyncVersion } from "../../../lib/sync-version.js";
import "../../spec-helper.js";

const describedClass = Flipper.Adapters.Memory;

describe("Flipper::Adapters::Memory", () => {
  const source = {};

  describe("threadsafe: true", () => {
    const subject = () => new describedClass(source, { threadsafe: true });

    aFlipperAdapter(subject);
    anAdapterThatStoresItsSyncVersion(subject);
  });

  describe("threadsafe: false", () => {
    const subject = () => new describedClass(source, { threadsafe: false });

    aFlipperAdapter(subject);
    anAdapterThatStoresItsSyncVersion(subject);
  });

  let subject: InstanceType<typeof describedClass>;

  beforeEach(() => {
    subject = new describedClass();
  });

  describe("#import", () => {
    async function sourceWith(enabled: boolean, version: SyncVersion | null) {
      const adapter = new describedClass();
      if (enabled) await Flipper.new(adapter).enable("search");
      await adapter.setSyncVersion(version);
      return adapter;
    }

    const newer = new Flipper.SyncVersion("scope", 10);
    const older = new Flipper.SyncVersion("scope", 8);

    it("keeps current flags when syncing a source with an older sync version", async () => {
      await subject.import(await sourceWith(true, newer));
      await subject.import(await sourceWith(false, older), { keepNewer: true });

      expect(await subject.features()).toEqualRuby(new Set(["search"]));
      expect(await subject.syncVersion()).toEqualRuby(newer);
    });

    it("imports a source with an older sync version by default", async () => {
      await subject.import(await sourceWith(true, newer));
      await subject.import(await sourceWith(false, older));

      expect(await subject.features()).toEqualRuby(new Set());
      expect(await subject.syncVersion()).toEqualRuby(newer);
    });

    it("syncs flags with the same or a newer sync version", async () => {
      await subject.import(await sourceWith(true, older), { keepNewer: true });
      await subject.import(await sourceWith(false, newer), { keepNewer: true });

      expect(await subject.features()).toEqualRuby(new Set());
      expect(await subject.syncVersion()).toEqualRuby(newer);
    });

    it("imports flags without a sync version and keeps the recorded one", async () => {
      await subject.import(await sourceWith(true, newer));
      await subject.import(await sourceWith(false, null));

      expect(await subject.features()).toEqualRuby(new Set());
      expect(await subject.syncVersion()).toEqualRuby(newer);
    });
  });

  it("replaces a set on write instead of changing one a reader holds", async () => {
    const flipper = Flipper.new(subject);
    await flipper.enableActor("search", new Flipper.Actor("User;1"));
    const actors = (await subject.get(flipper.get("search"))).actors;

    await flipper.enableActor("search", new Flipper.Actor("User;2"));
    await flipper.disableActor("search", new Flipper.Actor("User;1"));

    expect(actors).toEqualRuby(new Set(["User;1"]));
    expect((await subject.get(flipper.get("search"))).actors).toEqualRuby(new Set(["User;2"]));
  });

  describe("#features", () => {
    let adapter: InstanceType<typeof describedClass>;
    let flipper: DSL;

    beforeEach(() => {
      adapter = new describedClass();
      flipper = Flipper.new(adapter);
    });

    it("returns one frozen set until a write changes the flags", async () => {
      await flipper.add("search");
      const features = await adapter.features();
      expect(Object.isFrozen(features)).toBeTruthy();
      expect(await adapter.features()).toBe(features);
      expect(await adapter.get(flipper.get("search"))).toBeInstanceOf(Object);
      expect(await adapter.features()).toBe(features);
    });

    it("includes flags that any write adds or removes", async () => {
      await flipper.enable("a");
      expect(await adapter.features()).toEqualRuby(new Set(["a"]));
      await flipper.disable("b");
      expect(await adapter.features()).toEqualRuby(new Set(["a", "b"]));
      await adapter.clear(flipper.get("c"));
      expect(await adapter.features()).toEqualRuby(new Set(["a", "b", "c"]));
      await flipper.add("d");
      expect(await adapter.features()).toEqualRuby(new Set(["a", "b", "c", "d"]));
      await flipper.remove("a");
      expect(await adapter.features()).toEqualRuby(new Set(["b", "c", "d"]));
      await adapter.import(new describedClass({ e: {} }));
      expect(await adapter.features()).toEqualRuby(new Set(["e"]));
    });
  });

  it("can initialize from big hash", async () => {
    const flipper = Flipper.new(subject);
    await flipper.enable("subscriptions");
    await flipper.disable("search");
    await flipper.enablePercentageOfActors("pro_deal", 20);
    await flipper.enablePercentageOfTime("logging", 30);
    await flipper.enableActor("following", new Flipper.Actor("1"));
    await flipper.enableActor("following", new Flipper.Actor("3"));
    await flipper.enableGroup("following", new Flipper.Types.Group("staff"));

    const dup = new describedClass(await subject.getAll());

    expect(await dup.getAll()).toEqualRuby({
      subscriptions: { ...subject.defaultConfig(), boolean: "true" },
      search: subject.defaultConfig(),
      logging: { ...subject.defaultConfig(), percentage_of_time: "30" },
      pro_deal: { ...subject.defaultConfig(), percentage_of_actors: "20" },
      following: {
        ...subject.defaultConfig(),
        actors: new Set(["1", "3"]),
        groups: new Set(["staff"]),
      },
    });
  });

  it.skip("uses its inherited Mutex safely after a fork", () => {
    // PERMANENT-SKIP: Ruby-only (Process.fork) — a JS child process starts from an entry file and inherits no Mutex.
  });
});
