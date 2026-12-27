import { createConnection } from "node:net";
import { RedisClient } from "@blazetrails/redis-client";
import { Redis, SubscriptionError } from "@blazetrails/redis";
import type { Subscription } from "@blazetrails/redis/subscribe.js";
import { block } from "@blazetrails/ruby-compat/hash";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbFSleep, Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client, LOW_TIMEOUT, OPTIONS, PORT } from "../helper.js";
import type { Session } from "../support/redis-mock.js";

describe.runIf(process.env.REDIS_URL)("TestPublishSubscribe", () => {
  const t = new Client();
  const r = () => t.r;
  let threads: Map<Thread<Promise<unknown>>, Redis>;
  let channelName: string;

  beforeEach(async (context) => {
    threads = new Map();
    channelName = `channel:${Math.random()}`;
    await t.setup(context);
  });

  afterEach(async () => {
    await t.teardown();
    for (const [thread, redis] of threads) {
      if (redis.isSubscribed()) {
        await redis.unsubscribe();
        await redis.punsubscribe();
      }
      await redis.close();
      try {
        if (!(await thread.join(2))) console.warn("leaked thread");
      } catch (error) {
        if (!(error instanceof RedisClient.ConnectionError)) throw error;
      }
    }
  });

  class TestError extends StandardError {}

  function newThread(blk: (r: Redis) => Promise<unknown>): Thread<Promise<unknown>> {
    const redis = new Redis(OPTIONS);
    const thread = new Thread(redis, blk);
    thread.reportOnException = true;
    threads.set(thread, redis);
    return thread;
  }

  async function passUntil(condition: () => unknown): Promise<void> {
    while (!condition()) await Thread.pass();
  }

  it("subscribe and unsubscribe", async () => {
    let subscribed = false;
    let unsubscribed = false;
    let t1: unknown;
    let t2: unknown;
    let received: unknown;

    const thread = newThread((r) =>
      r.subscribe(
        channelName,
        block((on: Subscription) => {
          on.subscribe((_channel, total) => {
            subscribed = true;
            t1 = total;
          });

          on.message(async (_channel, message) => {
            if (message === "s1") {
              await r.unsubscribe();
              received = message;
            }
          });

          on.unsubscribe((_channel, total) => {
            unsubscribed = true;
            t2 = total;
          });
        }),
      ),
    );

    await passUntil(() => subscribed);

    await r().publish(channelName, "s1");
    await thread.join();

    expect(subscribed).toBeTruthy();
    expect(t1).toBe(1);
    expect(unsubscribed).toBeTruthy();
    expect(t2).toBe(0);
    expect(received).toBe("s1");
  });

  it("psubscribe and punsubscribe", async () => {
    let subscribed = false;
    let unsubscribed = false;
    let t1: unknown;
    let t2: unknown;
    let received: unknown;

    const thread = newThread((r) =>
      r.psubscribe(
        "channel:*",
        block((on: Subscription) => {
          on.psubscribe((_pattern, total) => {
            subscribed = true;
            t1 = total;
          });

          on.pmessage(async (_pattern, _channel, message) => {
            if (message === "s1") {
              await r.punsubscribe();
              received = message;
            }
          });

          on.punsubscribe((_pattern, total) => {
            unsubscribed = true;
            t2 = total;
          });
        }),
      ),
    );

    await passUntil(() => subscribed);
    await r().publish(channelName, "s1");
    await thread.join();

    expect(subscribed).toBeTruthy();
    expect(t1).toBe(1);
    expect(unsubscribed).toBeTruthy();
    expect(t2).toBe(0);
    expect(received).toBe("s1");
  });

  it("pubsub with channels and numsub subcommnads", async () => {
    let subscribed = false;
    const thread = newThread((r) =>
      r.subscribe(
        channelName,
        block((on: Subscription) => {
          on.subscribe((_channel, _total) => {
            subscribed = true;
          });
          on.message((_channel, _message) => r.unsubscribe());
        }),
      ),
    );
    await passUntil(() => subscribed);
    const channelsResult = ((await r().pubsub("channels")) as string[]).filter(
      (channel) => channel !== "__sentinel__:hello",
    );
    const numsubResult = await r().pubsub("numsub", channelName, "boo");

    await r().publish(channelName, "s1");
    await thread.join();

    expect(channelsResult).toContainEqual(channelName);
    expect(numsubResult).toEqual([channelName, 1, "boo", 0]);
  });

  it("subscribe connection usable after raise", async () => {
    let subscribed = false;

    const thread = newThread(async (r) => {
      try {
        await r.subscribe(
          channelName,
          block((on: Subscription) => {
            on.subscribe((_channel, _total) => {
              subscribed = true;
            });

            on.message(async (_channel, _message) => {
              await r.unsubscribe();
              throw new TestError();
            });
          }),
        );
      } catch (error) {
        if (!(error instanceof TestError)) throw error;
      }
    });

    await passUntil(() => subscribed);

    await r().publish(channelName, "s1");

    await thread.join();

    expect(await r().ping()).toBe("PONG");
  });

  it("psubscribe connection usable after raise", async () => {
    let subscribed = false;

    const thread = newThread(async (r) => {
      try {
        await r.psubscribe(
          "channel:*",
          block((on: Subscription) => {
            on.psubscribe((_pattern, _total) => {
              subscribed = true;
            });

            on.pmessage((_pattern, _channel, _message) => {
              throw new TestError();
            });
          }),
        );
      } catch (error) {
        if (!(error instanceof TestError)) throw error;
      }
    });

    await passUntil(() => subscribed);

    await r().publish(channelName, "s1");

    await thread.join();

    expect(await r().ping()).toBe("PONG");
  });

  it("subscribe within subscribe", async () => {
    const channels = new Queue<unknown>();

    const thread = newThread((r) =>
      r.subscribe(
        channelName,
        block((on: Subscription) => {
          on.subscribe(async (channel, _total) => {
            channels.push(channel);

            if (channel === channelName) await r.subscribe("bar");
            if (channel === "bar") await r.unsubscribe();
          });
        }),
      ),
    );

    await thread.join();

    expect([await channels.pop(), await channels.pop()]).toEqual([channelName, "bar"]);
    expect(channels).toHaveLength(0);
  });

  it("other commands within a subscribe", async () => {
    await r().subscribe(
      channelName,
      block((on: Subscription) => {
        on.subscribe(async (_channel, _total) => {
          await r().set("bar", "s2");
          await r().unsubscribe(channelName);
        });
      }),
    );
  });

  it("subscribe without a block", async () => {
    const subscribing = r().subscribe(channelName);
    await expect(subscribing).rejects.toThrow(SubscriptionError);
    const error = await subscribing.catch((error: unknown) => error);
    expect("This client is not subscribed").toContain((error as Error).message);
  });

  it("unsubscribe without a subscribe", async () => {
    const unsubscribing = r().unsubscribe();
    await expect(unsubscribing).rejects.toThrow(SubscriptionError);
    let error = await unsubscribing.catch((error: unknown) => error);
    expect("This client is not subscribed").toContain((error as Error).message);

    const punsubscribing = r().punsubscribe();
    await expect(punsubscribing).rejects.toThrow(SubscriptionError);
    error = await punsubscribing.catch((error: unknown) => error);
    expect("This client is not subscribed").toContain((error as Error).message);
  });

  it("subscribe past a timeout", async () => {
    const publish = async () => {
      await rbFSleep(0.05);
      const socket = createConnection(PORT, "127.0.0.1");
      await new Promise((resolve, reject) => {
        socket.once("error", reject);
        socket.once("data", resolve);
        socket.write("publish foo bar\r\n");
      });
      socket.destroy();
    };

    let received = false;

    await Promise.all([
      publish(),
      r().subscribe(
        "foo",
        block((on: Subscription) => {
          on.message(async (_channel, _message) => {
            received = true;
            await r().unsubscribe();
          });
        }),
      ),
    ]);

    expect(received).toBeTruthy();
  });

  it("subscribe with timeout", async () => {
    let received = false;

    await r().subscribeWithTimeout(
      LOW_TIMEOUT,
      channelName,
      block((on: Subscription) => {
        on.message((_channel, _message) => {
          received = true;
        });
      }),
    );

    expect(received).toBeFalsy();
  });

  it("psubscribe with timeout", async () => {
    let received = false;

    await r().psubscribeWithTimeout(
      LOW_TIMEOUT,
      "channel:*",
      block((on: Subscription) => {
        on.message((_channel, _message) => {
          received = true;
        });
      }),
    );

    expect(received).toBeFalsy();
  });

  it("unsubscribe from another thread", async () => {
    let unsubscribed = false;
    let subscribed = false;
    let subscribedRedis: Redis | null = null;
    const messages = new Queue<unknown[]>();
    const thread = newThread((r) => {
      subscribedRedis = r;
      return r.subscribe(
        channelName,
        block((on: Subscription) => {
          on.subscribe((_channel, _total) => {
            subscribed = true;
          });

          on.message((channel, message) => {
            messages.push([channel, message]);
          });

          on.unsubscribe((_channel, _total) => {
            unsubscribed = true;
          });
        }),
      );
    });

    await passUntil(() => subscribed);

    await r().publish(channelName, "test");
    expect(await messages.pop()).toEqual([channelName, "test"]);
    expect(messages).toHaveLength(0);

    await subscribedRedis!.unsubscribe();
    expect(await thread.join(2)).not.toBeNull();
    expect(unsubscribed).toBe(true);
  });

  it("subscribe from another thread", async () => {
    const events = new Queue<unknown[]>();
    let subscribedRedis: Redis | null = null;
    const thread = newThread((r) =>
      r.subscribe(
        channelName,
        block((on: Subscription) => {
          subscribedRedis = r;
          on.subscribe((channel, _total) => {
            events.push(["subscribed", channel]);
          });

          on.message((channel, message) => {
            events.push(["message", channel, message]);
          });

          on.unsubscribe((channel, _total) => {
            events.push(["unsubscribed", channel]);
          });
        }),
      ),
    );

    await passUntil(() => subscribedRedis?.isSubscribed());

    expect(await events.pop()).toEqual(["subscribed", channelName]);
    await r().publish(channelName, "test");
    expect(await events.pop()).toEqual(["message", channelName, "test"]);

    await subscribedRedis!.subscribe(`${channelName}:2`);
    expect(await events.pop()).toEqual(["subscribed", `${channelName}:2`]);
    await r().publish(`${channelName}:2`, "test-2");
    expect(await events.pop()).toEqual(["message", `${channelName}:2`, "test-2"]);

    await subscribedRedis!.unsubscribe(channelName);
    await subscribedRedis!.unsubscribe();

    expect(await thread.join(2)).not.toBeNull();
    expect(await events.pop()).toEqual(["unsubscribed", channelName]);
    expect(await events.pop()).toEqual(["unsubscribed", `${channelName}:2`]);
    expect(events).toHaveLength(0);
  });

  it("subscribe delivers a message arriving in parts", async () => {
    const gap = 0.15;
    const push = process.env.PROTOCOL === "2" ? "*" : ">";
    const handler = async (session: Session) => {
      let line: string | null;
      while ((line = await session.gets()) != null) {
        const argv: string[] = [];
        for (let i = 0; i < parseInt(line.slice(1, -2), 10); i++) {
          const arg = await session.read(parseInt((await session.gets())!.slice(1, -2), 10));
          await session.read(2);
          argv.push(arg!);
        }
        if (argv[0].toUpperCase() !== "SUBSCRIBE") {
          session.write("+OK\r\n");
          continue;
        }

        session.write(`${push}3\r\n$9\r\nsubscribe\r\n$2\r\nch\r\n:1\r\n`);
        session.write(`${push}3\r\n$7\r\nmessage\r\n$2\r\nch\r\n`);
        await rbFSleep(gap);
        session.write(`$5\r\nfirst\r\n${push}3\r\n$7\r\nmessage\r\n$2\r\nch\r\n$6\r\nsec`);
        await rbFSleep(gap);
        session.write(`ond\r\n${push}3\r\n$11\r\nunsubscribe\r\n$2\r\nch\r\n:0\r\n`);
      }
    };

    for (const method of [["subscribe"], ["subscribeWithTimeout", 5]] as const) {
      const received: unknown[] = [];
      await t.redisMockWithHandler(handler, async (redis) => {
        const [name, ...args] = method;
        await (redis[name] as (...args: unknown[]) => Promise<unknown>)(
          ...args,
          "ch",
          block((on: Subscription) => {
            on.message((_channel, message) => received.push(message));
          }),
        );
      });
      expect(received).toEqual(["first", "second"]);
    }
  });
});
