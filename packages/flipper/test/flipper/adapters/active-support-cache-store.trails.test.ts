import { MemoryStore, minutes } from "@blazetrails/activesupport";
import { travel, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { RedisCacheStore } from "@blazetrails/activesupport/cache/redis-cache-store";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, expect, it } from "vitest";
import { ActiveSupportCacheStore } from "../../../lib/adapters/active-support-cache-store.js";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import { Flipper } from "../../../lib/flipper.js";
import { captureOutput } from "../../support/spec-helpers.js";

const REDIS_URL = env["REDIS_URL"];

const stores = {
  MemoryStore: () => new MemoryStore(),
  "MemoryStore with RedisCacheStore's serializer": () =>
    new MemoryStore({ serializer: ":marshal_7_1" }),
  RedisCacheStore: async () => await RedisCacheStore.new({ url: REDIS_URL }),
};

const clock = {};

afterEach(() => {
  travelBack.call(clock);
  Flipper.unregisterGroups();
});

for (const [name, newStore] of Object.entries(stores)) {
  it.skipIf(name === "RedisCacheStore" && !REDIS_URL)(
    `reads gates back from a ${name} with their Set values`,
    async () => {
      const cache = await newStore();
      await cache.clear();
      const memory = new OperationLogger(new Flipper.Adapters.Memory());
      const adapter = new ActiveSupportCacheStore(memory, cache, 60);
      const flipper = Flipper.new(adapter, { memoize: false });
      const actor = new Flipper.Actor("User;1");
      Flipper.register("staff", () => false);
      await flipper.enableActor("search", actor);
      await flipper.enableGroup("search", "staff");
      await adapter.features();
      await adapter.getAll();
      await adapter.get(flipper.get("search"));
      memory.reset();

      expect(await flipper.isEnabled("search", actor)).toBe(true);
      expect(await flipper.isEnabled("search", new Flipper.Actor("User;2"))).toBe(false);
      expect([...(await flipper.get("search").groupsValue())]).toEqual(["staff"]);
      expect([...(await adapter.features())]).toEqual(["search"]);
      expect(await adapter.getAll()).toEqualRuby({
        search: {
          ...adapter.defaultConfig(),
          actors: new Set(["User;1"]),
          groups: new Set(["staff"]),
        },
      });
      expect(memory.count()).toBe(0);
    },
  );
}

it("takes a Duration as its ttl, in either place", async () => {
  const cache = new MemoryStore();
  const memory = new Flipper.Adapters.Memory();
  const adapter = new ActiveSupportCacheStore(memory, cache, minutes(5));
  expect(adapter.ttl).toEqual(minutes(5));
  await adapter.features();
  expect(await cache.read(adapter.featuresCacheKey)).toBeEmpty();

  const output = await captureOutput(() => {
    expect(new ActiveSupportCacheStore(memory, cache, { expiresIn: minutes(5) }).expiresIn).toEqual(
      minutes(5),
    );
  });
  expect(output).toMatch(/DEPRECATION WARNING/);

  travel.call(clock, minutes(6));
  expect(await cache.read(adapter.featuresCacheKey)).toBeNull();
});
