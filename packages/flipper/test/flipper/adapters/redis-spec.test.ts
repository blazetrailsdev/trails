import { ConnectionPool } from "@blazetrails/connection-pool";
import { Redis } from "@blazetrails/redis";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Redis as RedisAdapter } from "../../../lib/adapters/redis.js";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";
import {
  anAdapterThatProtectsItsFeatureList,
  anAdapterThatProtectsItsSyncVersionKey,
} from "../../support/protects-feature-list.js";

const configuration = Flipper.configuration;

describe.runIf(ENV["REDIS_URL"])("Flipper::Adapters::Redis", () => {
  let subject: RedisAdapter;
  let feature: Feature;

  describe("redis instance", () => {
    let client: Redis;

    const addReservedNameToList = () =>
      client.call("SADD", subject.featuresKey(), "flipper_features");

    beforeEach(async () => {
      Redis.raiseDeprecations = true;
      client = new Redis({ url: ENV["REDIS_URL"] });
      subject = new RedisAdapter(client);
      await client.flushdb();
    });

    afterEach(() => client.close());

    aFlipperAdapter(() => subject);
    anAdapterThatStoresItsSyncVersion(() => subject);
    describe("an adapter that protects its feature list", () => {
      anAdapterThatProtectsItsFeatureList(() => subject, addReservedNameToList);
    });
    describe("an adapter that protects its sync version key", () => {
      anAdapterThatProtectsItsSyncVersionKey(() => subject);
    });

    it("configures itself on load", () => {
      Flipper.configuration = configuration;
      Flipper.instance = null;

      expect(Flipper.adapter.adapter).toBeInstanceOf(RedisAdapter);
    });

    describe("with a key_prefix", () => {
      beforeEach(() => {
        Flipper.unregisterGroups();
        subject = new RedisAdapter(client, { keyPrefix: "lockbox:" });
        feature = new Flipper.Feature("search", subject);
      });

      aFlipperAdapter(() => subject);
      describe("an adapter that protects its feature list", () => {
        anAdapterThatProtectsItsFeatureList(() => subject, addReservedNameToList);
      });
      describe("an adapter that protects its sync version key", () => {
        anAdapterThatProtectsItsSyncVersionKey(() => subject);
      });

      it("namespaces feature-keys", async () => {
        await subject.add(feature);

        expect(await client.smembers("flipper_features")).toEqual([]);
        expect(await client.isExists("search")).toEqual(false);
        expect(await client.smembers("lockbox:flipper_features")).toEqual(["search"]);
        expect(await client.hgetall("lockbox:search")).not.toEqual(null);
      });

      it("can remove namespaced keys", async () => {
        await subject.add(feature);
        expect(await client.smembers("lockbox:flipper_features")).toEqual(["search"]);

        await subject.remove(feature);
        expect(await client.smembers("lockbox:flipper_features")).toBeEmpty();
      });
    });
  });

  describe("with a connection pool instance", () => {
    let client: ConnectionPool<Redis>;

    beforeEach(async () => {
      Redis.raiseDeprecations = true;
      client = new ConnectionPool(
        { size: 1, timeout: 1 },
        () => new Redis({ url: ENV["REDIS_URL"] }),
      );
      subject = new RedisAdapter(client);
      await client.with((conn) => conn.flushdb());
    });

    afterEach(() => client.shutdown((conn) => conn.close()));

    aFlipperAdapter(() => subject);

    describe("with a key_prefix", () => {
      beforeEach(() => {
        Flipper.unregisterGroups();
        subject = new RedisAdapter(client, { keyPrefix: "lockbox:" });
        feature = new Flipper.Feature("search", subject);
      });

      aFlipperAdapter(() => subject);

      it("namespaces feature-keys", async () => {
        await subject.add(feature);

        await client.with(async (conn) => {
          expect(await conn.smembers("flipper_features")).toEqual([]);
          expect(await conn.isExists("search")).toEqual(false);
          expect(await conn.smembers("lockbox:flipper_features")).toEqual(["search"]);
          expect(await conn.hgetall("lockbox:search")).not.toEqual(null);
        });
      });

      it("can remove namespaced keys", async () => {
        await client.with(async (conn) => {
          await subject.add(feature);
          expect(await conn.smembers("lockbox:flipper_features")).toEqual(["search"]);

          await subject.remove(feature);
          expect(await conn.smembers("lockbox:flipper_features")).toBeEmpty();
        });
      });
    });
  });
});
