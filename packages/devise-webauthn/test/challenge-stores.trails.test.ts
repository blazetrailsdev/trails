import { afterEach, describe, expect, it } from "vitest";
import { FileStore } from "@blazetrails/activesupport/cache/file-store";
import { MemoryStore } from "@blazetrails/activesupport/cache/memory-store";
import { RedisCacheStore } from "@blazetrails/activesupport/cache/redis-cache-store";
import type { CacheStore } from "@blazetrails/activesupport";
import { getEnv } from "../../activesupport/lib/environment.js";
import { Redis } from "@blazetrails/redis";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import "./spec-helper.js";
import { Cache } from "../lib/webauthn/challenge-stores/cache.js";
import { origin, randomChallenge } from "./support/request-test.js";

const REDIS_URL = getEnv("REDIS_URL") ?? "redis://localhost:6379/0";

const redis = new Redis({ url: REDIS_URL });
const REDIS_UP =
  getEnv("REDIS_URL") != null ||
  (await redis.ping().then(
    () => true,
    () => false,
  ));
await redis.close();

const cleanup: (() => Promise<unknown>)[] = [];

const STORES: [string, boolean, () => Promise<CacheStore>][] = [
  ["memory", true, async () => new MemoryStore()],
  ["file", true, async () => new FileStore(Dir.mktmpdir())],
  [
    "Redis",
    REDIS_UP,
    async () => {
      const store = await RedisCacheStore.new({ url: REDIS_URL, pool: false });
      cleanup.push(() => (store.redis as Redis).close());
      return store;
    },
  ],
];

afterEach(async () => {
  Cache.cache = null;
  for (const close of cleanup.splice(0)) await close();
});

describe.each(STORES)("a challenge in the %s store", (_name, up, open) => {
  it.skipIf(!up)("goes to one of two callers", async () => {
    Cache.cache = await open();
    const challenge = randomChallenge();
    const client = new FakeClient(origin());
    client.create({ challenge });
    const request = {
      params: { publicKeyCredential: JSON.stringify(client.get({ challenge })) },
    } as never;
    await new Cache(request).write("passkeyAuthentication", challenge);

    const consumed = await Promise.all([
      new Cache(request).consume("passkeyAuthentication"),
      new Cache(request).consume("passkeyAuthentication"),
    ]);

    expect(consumed.filter((value) => value != null)).toEqual([challenge]);
    expect(await new Cache(request).isPending("passkeyAuthentication")).toBe(false);
  });
});
