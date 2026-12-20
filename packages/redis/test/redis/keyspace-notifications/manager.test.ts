import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { BaseConnectionError, SubscriptionError, type Redis } from "@blazetrails/redis";
import * as CHANNELS from "@blazetrails/redis/keyspace-notifications/channels.js";
import { ParseError } from "@blazetrails/redis/keyspace-notifications.js";
import { Manager } from "@blazetrails/redis/keyspace-notifications/manager.js";
import type { Notification } from "@blazetrails/redis/keyspace-notifications/notification.js";
import { DB, newClient } from "../../helper.js";

class Queue<T> {
  items: T[] = [];
  waiters: Array<(value: T) => void> = [];

  push = (value: T): void => {
    const waiter = this.waiters.shift();
    if (waiter) waiter(value);
    else this.items.push(value);
  };

  isEmpty(): boolean {
    return this.items.length === 0;
  }

  pop(timeout: number): Promise<T | null> {
    if (this.items.length > 0) return Promise.resolve(this.items.shift()!);
    return new Promise((resolve) => {
      const waiter = (value: T) => {
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        resolve(null);
      }, timeout * 1000);
      this.waiters.push(waiter);
    });
  }
}

const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

describe("TestKeyspaceNotificationsManager", () => {
  let r: Redis;
  let originalFlags: string;
  let managers: Manager[];

  beforeEach(async () => {
    r = newClient();
    const flags = (await r.sendCommand(["config", "get", "notify-keyspace-events"])) as unknown;
    originalFlags = Array.isArray(flags)
      ? String(flags[1] ?? "")
      : String((flags as Record<string, string>)["notify-keyspace-events"] ?? "");
    await r.sendCommand(["config", "set", "notify-keyspace-events", "KEA"]);
    await r.sendCommand(["select", DB]);
    managers = [];
  });

  afterEach(async () => {
    for (const manager of managers) {
      try {
        await manager.close();
      } catch {
        // boundary: teardown is best effort
      }
    }
    await r.sendCommand(["config", "set", "notify-keyspace-events", originalFlags]);
    r.close();
  });

  function newManager(
    options: ConstructorParameters<typeof Manager>[0] extends infer O
      ? Omit<O & object, "redis">
      : never = {},
  ): Manager {
    const manager = new Manager({ redis: r.dup({ reconnectAttempts: 0 }), ...options });
    managers.push(manager);
    return manager;
  }

  async function assertPop<T>(queue: Queue<T>, { timeout = 2 } = {}): Promise<T> {
    const value = await queue.pop(timeout);
    if (value == null) expect.unreachable("timed out waiting for a queue item");
    return value;
  }

  async function waitUntil(block: () => unknown, { timeout = 2 } = {}): Promise<void> {
    const deadline = Date.now() + timeout * 1000;
    for (;;) {
      if (await block()) return;

      if (Date.now() > deadline) expect.unreachable(`condition not met within ${timeout}s`);
      await sleep(0.01);
    }
  }

  it("dispatches typed notification to pattern handler", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    const channel = CHANNELS.keyspace("mykey", { db: DB });
    await manager.subscribe(channel, { handler: queue.push });

    await r.set("mykey", "value");

    const notification = await assertPop(queue);
    expect(notification.family).toBe("keyspace");
    expect(notification.db).toBe(DB);
    expect(notification.event).toBe("set");
    expect(notification.key).toBe("mykey");
    expect(notification.pattern).toBe(channel);
  });

  it("typed subscription helpers", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    await manager.subscribeKeyevent("del", { db: DB }, queue.push);

    await r.set("doomed", "value");
    await r.del("doomed");

    const notification = await assertPop(queue);
    expect(notification.family).toBe("keyevent");
    expect(notification.db).toBe(DB);
    expect(notification.event).toBe("del");
    expect(notification.key).toBe("doomed");
  });

  it("pattern subscription receives matching channels", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    await manager.subscribeKeyspace("user:*", { db: DB }, queue.push);

    await r.set("user:42", "v");

    const notification = await assertPop(queue);
    expect(notification.key).toBe("user:42");
    expect(notification.event).toBe("set");
    expect(notification.pattern).toBe(CHANNELS.keyspace("user:*", { db: DB }));
  });

  it("default handler receives unrouted patterns", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    await manager.onNotification(queue.push);
    await manager.subscribe(CHANNELS.keyevent("del", { db: DB }));

    await r.set("somekey", "v");
    await r.del("somekey");

    expect((await assertPop(queue)).key).toBe("somekey");
  });

  it("error handler receives non notification messages and loop survives", async () => {
    const notifications = new Queue<Notification>();
    const errors = new Queue<unknown>();
    const manager = newManager({ errorHandler: errors.push });
    await manager.subscribe("app-events:*", { handler: notifications.push });
    await manager.subscribeKeyspace("realkey", { db: DB }, notifications.push);

    await r.publish("app-events:deploy", "hello");

    const error = await assertPop(errors);
    expect(error).toBeInstanceOf(ParseError);
    expect((error as ParseError).channel).toBe("app-events:deploy");

    await r.set("realkey", "v");

    expect((await assertPop(notifications)).key).toBe("realkey");
  });

  it("error handler receives handler exceptions and loop survives", async () => {
    const errors = new Queue<unknown>();
    const notifications = new Queue<Notification>();
    const manager = newManager({ errorHandler: errors.push });
    let calls = 0;
    await manager.subscribeKeyspace("flaky", { db: DB }, (notification) => {
      calls += 1;
      if (calls === 1) throw new Error("boom");

      notifications.push(notification);
    });

    await r.set("flaky", "v");

    expect(((await assertPop(errors)) as Error).message).toBe("boom");

    await r.del("flaky");

    expect((await assertPop(notifications)).event).toBe("del");
  });

  it("subscribe blocks until confirmed", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    await manager.subscribe(CHANNELS.keyspace("confirmed", { db: DB }), { handler: queue.push });

    await r.set("confirmed", "v");

    expect((await assertPop(queue)).event).toBe("set");
  });

  it("dynamic subscribe and unsubscribe while running", async () => {
    const queue = new Queue<Notification>();
    const channelA = CHANNELS.keyspace("a", { db: DB });
    const channelB = CHANNELS.keyspace("b", { db: DB });
    const manager = newManager();
    await manager.subscribe(channelA, { handler: queue.push });
    await manager.subscribe(channelB, { handler: queue.push });

    await r.set("b", "v");

    expect((await assertPop(queue)).key).toBe("b");

    await manager.unsubscribe(channelB);

    await r.set("b", "v2");
    await r.set("a", "v");

    expect((await assertPop(queue)).key).toBe("a");
    expect(queue.isEmpty()).toBeTruthy();
    expect(await manager.patterns()).toEqual([channelA]);
  });

  it("resubscribing a pattern replaces its handler", async () => {
    const first = new Queue<Notification>();
    const second = new Queue<Notification>();
    const channel = CHANNELS.keyspace("k", { db: DB });
    const manager = newManager();
    await manager.subscribe(channel, { handler: first.push });
    await manager.subscribe(channel, { handler: second.push });

    await r.set("k", "v");

    expect((await assertPop(second)).event).toBe("set");
    expect(first.isEmpty()).toBeTruthy();
  });

  it("unsubscribe of unknown pattern is a noop", async () => {
    const queue = new Queue<Notification>();
    const channel = CHANNELS.keyspace("known", { db: DB });
    const manager = newManager();
    await manager.subscribe(channel, { handler: queue.push });

    await manager.unsubscribe(CHANNELS.keyspace("never-subscribed", { db: DB }));

    expect(await manager.patterns()).toEqual([channel]);
    await r.set("known", "v");
    expect((await assertPop(queue)).event).toBe("set");
  });

  it("unsubscribing all stops listener and resubscribe restarts it", async () => {
    const queue = new Queue<Notification>();
    const channel = CHANNELS.keyspace("k", { db: DB });
    const manager = newManager();
    await manager.subscribe(channel, { handler: queue.push });
    await manager.unsubscribe();

    expect(await manager.patterns()).toHaveLength(0);
    await waitUntil(async () => !(await manager.isSubscribed()));

    await r.set("k", "v");

    await manager.subscribe(channel, { handler: queue.push });

    expect(await manager.isSubscribed()).toBeTruthy();
    await r.del("k");

    expect((await assertPop(queue)).event).toBe("del");
    expect(queue.isEmpty()).toBeTruthy();
  });

  it("close is idempotent and stops delivery", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    await manager.subscribe(CHANNELS.keyspace("k", { db: DB }), { handler: queue.push });
    await manager.close();
    await manager.close();

    expect(await manager.isClosed()).toBeTruthy();
    expect(await manager.isSubscribed()).toBeFalsy();
    await waitUntil(async () => Number(await r.pubsub("numpat")) === 0);

    await r.set("k", "v");
    await sleep(0.1);

    expect(queue.isEmpty()).toBeTruthy();
    await expect(manager.subscribe(CHANNELS.keyspace("k", { db: DB }))).rejects.toThrow(
      SubscriptionError,
    );
  });

  it("close from within handler does not deadlock", async () => {
    const manager = newManager();
    const closed = new Queue<boolean>();
    await manager.subscribe(CHANNELS.keyspace("k", { db: DB }), {
      handler: async () => {
        await manager.close();
        closed.push(true);
      },
    });

    await r.set("k", "v");

    await assertPop(closed);
    await waitUntil(() => manager.isClosed());
    await waitUntil(async () => Number(await r.pubsub("numpat")) === 0);
  });

  it("manager uses dedicated connection", async () => {
    const manager = newManager();
    await manager.subscribe(CHANNELS.keyspace("k", { db: DB }));

    expect(r.isSubscribed()).toBeFalsy();
    expect(await r.ping()).toBe("PONG");
  });

  it("auto resubscribe after connection loss", async () => {
    const notifications = new Queue<Notification>();
    const errors = new Queue<unknown>();
    const reconnected = new Queue<boolean>();
    const manager = newManager({ errorHandler: errors.push, reconnectAttempts: [0.05, 0.1, 0.2] });
    await manager.onReconnect(() => reconnected.push(true));
    await manager.subscribeKeyspace("k", { db: DB }, notifications.push);

    await r.sendCommand(["client", "kill", "TYPE", "pubsub"]);

    expect(await assertPop(errors)).toBeInstanceOf(BaseConnectionError);
    await assertPop(reconnected, { timeout: 5 });

    await r.set("k", "v");

    expect((await assertPop(notifications)).event).toBe("set");
  });

  it("restarting a dead listener replays every registered pattern", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager({ errorHandler: () => {}, reconnectAttempts: [] });
    await manager.subscribe(CHANNELS.keyspace("old", { db: DB }), { handler: queue.push });

    await r.sendCommand(["client", "kill", "TYPE", "pubsub"]);
    await waitUntil(async () => !(await manager.isSubscribed()));

    await manager.subscribe(CHANNELS.keyspace("new", { db: DB }), { handler: queue.push });

    await r.set("old", "v");
    await r.set("new", "v");

    const keys: string[] = [];
    for (let i = 0; i < 2; i++) keys.push((await assertPop(queue)).key);
    expect(keys.sort()).toEqual(["new", "old"]);
  });

  it("restarting a dead listener fires on reconnect", async () => {
    const reconnects = new Queue<boolean>();
    const manager = newManager({ errorHandler: () => {}, reconnectAttempts: [] });
    await manager.onReconnect(() => reconnects.push(true));
    await manager.subscribe(CHANNELS.keyspace("old", { db: DB }), { handler: () => {} });

    expect(reconnects.isEmpty()).toBeTruthy();

    await r.sendCommand(["client", "kill", "TYPE", "pubsub"]);
    await waitUntil(async () => !(await manager.isSubscribed()));

    await manager.subscribe(CHANNELS.keyspace("new", { db: DB }), { handler: () => {} });

    await assertPop(reconnects, { timeout: 5 });
  });

  it("invalid reconnect attempts fail at construction", () => {
    const build = (reconnectAttempts: unknown) =>
      new Manager({ redis: newClient(), reconnectAttempts: reconnectAttempts as number });

    expect(() => build(1.5)).toThrow(ArgumentError);
    let message = "";
    try {
      build(1.5);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/reconnect_attempts/);
    expect(() => build(["fast"])).toThrow(ArgumentError);
    for (const delays of [[NaN], [Infinity], [-1], [0.5, NaN]]) {
      expect(() => build(delays)).toThrow(ArgumentError);
    }
  });

  it("unsubscribe from within handler is immediate", async () => {
    const queue = new Queue<Notification>();
    let elapsed: number | null = null;
    const manager = newManager();
    const channel = CHANNELS.keyspace("oneshot", { db: DB });
    await manager.subscribe(channel, {
      handler: async (notification: Notification) => {
        const started = Date.now();
        await manager.unsubscribe(channel);
        elapsed = (Date.now() - started) / 1000;
        queue.push(notification);
      },
    });
    await manager.subscribe(CHANNELS.keyspace("other", { db: DB }), { handler: queue.push });

    await r.set("oneshot", "v");

    expect((await assertPop(queue)).key).toBe("oneshot");
    expect(elapsed).toBeLessThan(1);

    await waitUntil(async () => Number(await r.pubsub("numpat")) === 1);
    await waitUntil(async () => {
      const patterns = await manager.patterns();
      return patterns.length === 1 && patterns[0] === CHANNELS.keyspace("other", { db: DB });
    });
    await r.set("oneshot", "v2");
    await r.set("other", "v");

    expect((await assertPop(queue)).key).toBe("other");
    expect(queue.isEmpty()).toBeTruthy();
  });

  it("transient in handler subscription leaves no residue", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    const transient = CHANNELS.keyspace("transient", { db: DB });
    await manager.subscribe(CHANNELS.keyspace("trigger", { db: DB }), {
      handler: async (notification: Notification) => {
        await manager.subscribe(transient, { handler: () => {} });
        await manager.unsubscribe(transient);
        queue.push(notification);
      },
    });

    await r.set("trigger", "v");

    expect((await assertPop(queue)).key).toBe("trigger");
    await waitUntil(() => manager._unvalidated.size === 0);
    expect([...manager._handlers.keys()]).not.toContain(transient);
  });

  it("subscribe from within handler takes effect", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    const late = CHANNELS.keyspace("late", { db: DB });
    await manager.subscribe(CHANNELS.keyspace("first", { db: DB }), {
      handler: async (notification: Notification) => {
        if (!(await manager.patterns()).includes(late)) {
          await manager.subscribe(late, { handler: queue.push });
        }
        queue.push(notification);
      },
    });

    await r.set("first", "v");

    expect((await assertPop(queue)).key).toBe("first");
    await waitUntil(async () => Number(await r.pubsub("numpat")) === 2);
    await r.set("late", "v");

    expect((await assertPop(queue)).key).toBe("late");
  });

  it("completed unsubscribe marks its registration dead", async () => {
    const manager = newManager();
    const channel = CHANNELS.keyspace("dead", { db: DB });
    await manager.subscribe(channel, { handler: () => {} });
    const entry = manager._handlers.get(channel)!;

    await manager.unsubscribe(channel);

    expect(entry.failed).toBeTruthy();
  });

  it("close interrupts a reconnect backoff", async () => {
    const errors = new Queue<unknown>();
    const manager = newManager({ errorHandler: errors.push, reconnectAttempts: [30] });
    await manager.subscribeKeyspace("k", { db: DB });

    await r.sendCommand(["client", "kill", "TYPE", "pubsub"]);
    await assertPop(errors);

    const started = Date.now();
    await manager.close();
    const elapsed = (Date.now() - started) / 1000;

    expect(await manager.isClosed()).toBeTruthy();
    expect(elapsed).toBeLessThan(3);
  });

  it("empty reconnect schedule disables reconnection", async () => {
    const queue = new Queue<Notification>();
    const errors = new Queue<unknown>();
    const manager = newManager({ errorHandler: errors.push, reconnectAttempts: [] });
    await manager.subscribeKeyspace("k", { db: DB }, queue.push);

    await r.sendCommand(["client", "kill", "TYPE", "pubsub"]);

    expect(await assertPop(errors)).toBeInstanceOf(BaseConnectionError);
    await waitUntil(async () => !(await manager.isSubscribed()));
    await waitUntil(async () => Number(await r.pubsub("numpat")) === 0);
    await sleep(0.2);

    expect(await manager.isSubscribed()).toBeFalsy();
    expect(await manager.patterns()).toHaveLength(0);
    expect(await manager.registeredPatterns()).toEqual([CHANNELS.keyspace("k", { db: DB })]);
    await r.set("k", "v");
    await sleep(0.1);

    expect(queue.isEmpty()).toBeTruthy();
  });
});
