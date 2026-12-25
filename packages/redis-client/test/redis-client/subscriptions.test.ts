import { ConnectionError, type PubSub, RedisClient } from "@blazetrails/redis-client";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ClientTest, tcpConfig } from "../support/client-test-helper.js";

describe("RedisClient", () => {
  describe("SubscriptionsTest", () => {
    const t = new ClientTest((overrides) => new RedisClient({ ...tcpConfig(), ...overrides }));
    let subscription: PubSub;

    beforeEach(async () => {
      await t.setup();
      subscription = await t.redis.pubsub();
    });

    afterEach(async () => {
      subscription.close();
      await t.teardown();
    });

    const publish = (): Promise<unknown> =>
      t.redis.pipelined((pipeline) => {
        for (let i = 0; i < 3; i++) pipeline.call("PUBLISH", "mychannel", `event-${i}`);
      });

    const drain = async (): Promise<unknown[]> => {
      const events: unknown[] = [];
      let event: unknown;
      while ((event = await subscription.nextEvent()) !== null) events.push(event);
      return events;
    };

    it("subscribe", async () => {
      expect(await subscription.call("SUBSCRIBE", "mychannel")).toBeNull();

      await publish();

      expect(await drain()).toEqual([
        ["subscribe", "mychannel", 1],
        ["message", "mychannel", "event-0"],
        ["message", "mychannel", "event-1"],
        ["message", "mychannel", "event-2"],
      ]);
    });

    it("psubscribe", async () => {
      expect(await subscription.call("PSUBSCRIBE", "my*")).toBeNull();

      await publish();

      expect(await drain()).toEqual([
        ["psubscribe", "my*", 1],
        ["pmessage", "my*", "mychannel", "event-0"],
        ["pmessage", "my*", "mychannel", "event-1"],
        ["pmessage", "my*", "mychannel", "event-2"],
      ]);
    });

    it("connection lost", async () => {
      expect(await subscription.call("SUBSCRIBE", "mychannel")).toBeNull();
      await t.redis.call("PUBLISH", "mychannel", "event-0");
      expect(await subscription.nextEvent()).toEqual(["subscribe", "mychannel", 1]);
      expect(await subscription.nextEvent()).toEqual(["message", "mychannel", "event-0"]);

      expect(await subscription.nextEvent(0.2)).toBeNull();
      expect(await subscription.nextEvent(0.2)).toBeNull();
    });

    it("close", async () => {
      expect(await subscription.call("SUBSCRIBE", "mychannel")).toBeNull();
      await publish();

      expect(await subscription.nextEvent()).toEqual(["subscribe", "mychannel", 1]);
      expect(subscription.close()).toBe(subscription);
      await expect(subscription.nextEvent()).rejects.toThrow(ConnectionError);
    });

    it("next event timeout", async () => {
      expect(await subscription.nextEvent(0.01)).toBeNull();
    });

    it("concurrent use while connection is killed", async () => {
      const unexpected: unknown[] = [];
      const writeLock = new Mutex();
      let kills = 0;
      const deadline = RedisClient.now() + 2;

      const rescued = (block: () => Promise<void>): Thread<Promise<void>> =>
        new Thread(async () => {
          try {
            await block();
          } catch (error) {
            if (!(error instanceof ConnectionError)) unexpected.push(error);
          }
        });

      while (RedisClient.now() < deadline) {
        const subscription = await t.redis.pubsub();
        await subscription.call("CLIENT", "ID");
        const id = await subscription.nextEvent();
        let stop = false;
        const threads = [
          rescued(async () => {
            while (!stop) await subscription.nextEvent(0.01);
          }),
        ];
        for (let i = 0; i < 4; i++) {
          threads.push(
            rescued(async () => {
              while (!stop) {
                await writeLock.synchronize(() => subscription.call("SUBSCRIBE", `channel-${i}`));
                await writeLock.synchronize(() => subscription.call("UNSUBSCRIBE", `channel-${i}`));
              }
            }),
          );
        }

        await sleep(10);
        kills += await t.redis.call<number>("CLIENT", "KILL", "ID", id);
        stop = true;
        for (const thread of threads) await thread.join();
        subscription.close();
      }

      expect(kills).toBeGreaterThan(0);
      expect(unexpected).toEqual([]);
    });

    it("pubsub with disabled reconnection", async () => {
      await t.redis["ensureConnected"]({ retryable: false }, async () => {
        const pubsub = await t.redis.pubsub();
        expect(pubsub).not.toBeNull();
        pubsub.close();
      });
    });

    it("pubsub timeout retry", async () => {
      expect(await subscription.call("SUBSCRIBE", "mychannel")).toBeNull();
      expect(await subscription.nextEvent()).not.toBeNull();

      expect(await subscription.nextEvent(0.01)).toBeNull();
      await t.redis.call("PUBLISH", "mychannel", "test");
      for (const _ of [1]) {
        expect(await subscription.nextEvent()).not.toBeNull();
      }
    });
  });
});
