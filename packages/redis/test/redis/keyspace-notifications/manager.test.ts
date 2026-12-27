import { createServer } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { Thread } from "@blazetrails/ruby-compat/thread";
import {
  BaseConnectionError,
  BaseError,
  CommandError,
  Redis,
  SubscribedClient,
  SubscriptionError,
} from "@blazetrails/redis";
import * as CHANNELS from "@blazetrails/redis/keyspace-notifications/channels.js";
import { ParseError } from "@blazetrails/redis/keyspace-notifications.js";
import { Manager } from "@blazetrails/redis/keyspace-notifications/manager.js";
import type { Notification } from "@blazetrails/redis/keyspace-notifications/notification.js";
import { Client, DB, OPTIONS, PROTOCOL } from "../../helper.js";

const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

describe("TestKeyspaceNotificationsManager", () => {
  const t = new Client();
  let r: Redis;
  let originalFlags: string;
  let managers: Manager[];

  beforeEach(async (context) => {
    await t.setup(context);
    r = t.r;
    const flags = await r.sendCommand(["config", "get", "notify-keyspace-events"]);
    originalFlags = Array.isArray(flags)
      ? String(flags[1] ?? "")
      : String((flags as Record<string, string>)["notify-keyspace-events"] ?? "");
    await r.sendCommand(["config", "set", "notify-keyspace-events", "KEA"]);
    managers = [];
  });

  afterEach(async () => {
    for (const manager of managers) {
      await manager.close().catch(() => null);
    }
    await r.sendCommand(["config", "set", "notify-keyspace-events", originalFlags]);
    await t.teardown();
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
    const value = await queue.pop(false, { timeout });
    if (value == null) flunk("timed out waiting for a queue item");
    return value;
  }

  async function probeRace(queue: Queue<Notification>, registered: boolean): Promise<void> {
    if (registered) {
      let delivered: Notification | null = null;
      for (let j = 0; j < 3; j++) {
        await r.set("race", "v");
        delivered = await queue.pop(false, { timeout: 1 });
        if (delivered) break;
      }

      if (!delivered) flunk("no delivery despite a settled registration");
      expect(delivered.key).toBe("race");
    } else {
      await r.set("race", "v");
      await sleep(0.05);

      expect(queue.isEmpty()).toBeTruthy();
    }
  }

  function flunk(message: string): never {
    expect.unreachable(message);
  }

  async function waitUntil(block: () => unknown, { timeout = 2 } = {}): Promise<void> {
    const deadline = Date.now() + timeout * 1000;
    for (;;) {
      if (await block()) return;

      if (Date.now() > deadline) flunk(`condition not met within ${timeout}s`);
      await sleep(0.01);
    }
  }

  it("dispatches typed notification to pattern handler", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    const channel = CHANNELS.keyspace("mykey", { db: DB });
    await manager.subscribe(channel, { handler: (notification) => queue.push(notification) });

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
    await manager.subscribeKeyevent("del", { db: DB }, (notification) => queue.push(notification));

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
    await manager.subscribeKeyspace("user:*", { db: DB }, (notification) =>
      queue.push(notification),
    );

    await r.set("user:42", "v");

    const notification = await assertPop(queue);
    expect(notification.key).toBe("user:42");
    expect(notification.event).toBe("set");
    expect(notification.pattern).toBe(CHANNELS.keyspace("user:*", { db: DB }));
  });

  it("default handler receives unrouted patterns", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    await manager.onNotification((notification) => queue.push(notification));
    await manager.subscribe(CHANNELS.keyevent("del", { db: DB }));

    await r.set("somekey", "v");
    await r.del("somekey");

    expect((await assertPop(queue)).key).toBe("somekey");
  });

  it("error handler receives non notification messages and loop survives", async () => {
    const notifications = new Queue<Notification>();
    const errors = new Queue<unknown>();
    const manager = newManager({ errorHandler: (error) => errors.push(error) });
    await manager.subscribe("app-events:*", {
      handler: (notification) => notifications.push(notification),
    });
    await manager.subscribeKeyspace("realkey", { db: DB }, (notification) =>
      notifications.push(notification),
    );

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
    const manager = newManager({ errorHandler: (error) => errors.push(error) });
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
    await manager.subscribe(CHANNELS.keyspace("confirmed", { db: DB }), {
      handler: (notification) => queue.push(notification),
    });

    await r.set("confirmed", "v");

    expect((await assertPop(queue)).event).toBe("set");
  });

  it("dynamic subscribe and unsubscribe while running", async () => {
    const queue = new Queue<Notification>();
    const channelA = CHANNELS.keyspace("a", { db: DB });
    const channelB = CHANNELS.keyspace("b", { db: DB });
    const manager = newManager();
    await manager.subscribe(channelA, { handler: (notification) => queue.push(notification) });
    await manager.subscribe(channelB, { handler: (notification) => queue.push(notification) });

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
    await manager.subscribe(channel, { handler: (notification) => first.push(notification) });
    await manager.subscribe(channel, { handler: (notification) => second.push(notification) });

    await r.set("k", "v");

    expect((await assertPop(second)).event).toBe("set");
    expect(first.isEmpty()).toBeTruthy();
  });

  it("unsubscribe of unknown pattern is a noop", async () => {
    const queue = new Queue<Notification>();
    const channel = CHANNELS.keyspace("known", { db: DB });
    const manager = newManager();
    await manager.subscribe(channel, { handler: (notification) => queue.push(notification) });

    await manager.unsubscribe(CHANNELS.keyspace("never-subscribed", { db: DB }));

    expect(await manager.patterns()).toEqual([channel]);
    await r.set("known", "v");
    expect((await assertPop(queue)).event).toBe("set");
  });

  it("unsubscribing all stops listener and resubscribe restarts it", async () => {
    const queue = new Queue<Notification>();
    const channel = CHANNELS.keyspace("k", { db: DB });
    const manager = newManager();
    await manager.subscribe(channel, { handler: (notification) => queue.push(notification) });
    await manager.unsubscribe();

    expect(await manager.patterns()).toHaveLength(0);
    await waitUntil(async () => !(await manager.isSubscribed()));

    await r.set("k", "v");

    await manager.subscribe(channel, { handler: (notification) => queue.push(notification) });

    expect(await manager.isSubscribed()).toBeTruthy();
    await r.del("k");

    expect((await assertPop(queue)).event).toBe("del");
    expect(queue.isEmpty()).toBeTruthy();
  });

  it("close is idempotent and stops delivery", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    await manager.subscribe(CHANNELS.keyspace("k", { db: DB }), {
      handler: (notification) => queue.push(notification),
    });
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
    const manager = newManager({
      errorHandler: (error) => errors.push(error),
      reconnectAttempts: [0.05, 0.1, 0.2],
    });
    await manager.onReconnect(() => reconnected.push(true));
    await manager.subscribeKeyspace("k", { db: DB }, (notification) =>
      notifications.push(notification),
    );

    await r.client("kill", "TYPE", "pubsub");

    expect(await assertPop(errors)).toBeInstanceOf(BaseConnectionError);
    await assertPop(reconnected, { timeout: 5 });

    await r.set("k", "v");

    expect((await assertPop(notifications)).event).toBe("set");
  });

  it("restarting a dead listener replays every registered pattern", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager({ errorHandler: () => {}, reconnectAttempts: [] });
    await manager.subscribe(CHANNELS.keyspace("old", { db: DB }), {
      handler: (notification) => queue.push(notification),
    });

    await r.client("kill", "TYPE", "pubsub");
    await waitUntil(async () => !(await manager.isSubscribed()));

    await manager.subscribe(CHANNELS.keyspace("new", { db: DB }), {
      handler: (notification) => queue.push(notification),
    });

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

    await r.client("kill", "TYPE", "pubsub");
    await waitUntil(async () => !(await manager.isSubscribed()));

    await manager.subscribe(CHANNELS.keyspace("new", { db: DB }), { handler: () => {} });

    await assertPop(reconnects, { timeout: 5 });
  });

  it("invalid reconnect attempts fail at construction", () => {
    const build = (reconnectAttempts: unknown) =>
      new Manager({ redis: new Redis(OPTIONS), reconnectAttempts: reconnectAttempts as number });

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
    await manager.subscribe(CHANNELS.keyspace("other", { db: DB }), {
      handler: (notification) => queue.push(notification),
    });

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
          await manager.subscribe(late, { handler: (notification) => queue.push(notification) });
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
    const manager = newManager({
      errorHandler: (error) => errors.push(error),
      reconnectAttempts: [30],
    });
    await manager.subscribeKeyspace("k", { db: DB });

    await r.client("kill", "TYPE", "pubsub");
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
    const manager = newManager({
      errorHandler: (error) => errors.push(error),
      reconnectAttempts: [],
    });
    await manager.subscribeKeyspace("k", { db: DB }, (notification) => queue.push(notification));

    await r.client("kill", "TYPE", "pubsub");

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
  it("close racing the listeners session teardown is safe", async () => {
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited9",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&${CHANNELS.keyspace("closerace", { db: DB })}`,
    ]);
    try {
      for (let i = 0; i < 10; i++) {
        const restricted = new Redis({
          ...OPTIONS,
          username: "kn_limited9",
          password: "knpass",
          protocol: PROTOCOL,
        });
        const manager = new Manager({
          redis: restricted,
          errorHandler: () => {},
          reconnectAttempts: new Array(3).fill(0.01),
        });
        managers.push(manager);
        await manager.subscribe(CHANNELS.keyspace("closerace", { db: DB }), {
          handler: async () => {
            await manager.subscribe(CHANNELS.keyspace("forbidden", { db: DB }), {
              handler: () => {},
            });
          },
        });
        await r.set("closerace", "v");
        await manager.close();

        expect(await manager.isClosed()).toBeTruthy();
        await restricted.close();
      }
    } finally {
      await r.sendCommand(["acl", "DELUSER", "kn_limited9"]);
    }
  });

  it("restart dead listener revives surviving registrations", async () => {
    const reconnects = new Queue<boolean>();
    const queue = new Queue<Notification>();
    const manager = newManager({ errorHandler: () => {} });
    await manager.onReconnect(() => reconnects.push(true));
    await manager.subscribe(CHANNELS.keyspace("revive", { db: DB }), {
      handler: (notification) => queue.push(notification),
    });

    const thread = manager._thread!;
    thread.kill();
    await thread.join();

    await manager._lock.synchronize(() => manager.restartDeadListener());

    await assertPop(reconnects, { timeout: 5 });
    await r.set("revive", "v");

    expect((await assertPop(queue)).key).toBe("revive");
  });

  it("subscribed client write after close raises subscription error", async () => {
    const fake = {
      callV(_command: unknown[]): Promise<void> {
        throw new Error("a write reached the closed connection");
      },
      close(): void {},
    };
    const client = new SubscribedClient(
      fake as unknown as ConstructorParameters<typeof SubscribedClient>[0],
    );
    await client.close();

    await expect(client.callV(["punsubscribe"])).rejects.toThrow(SubscriptionError);
  });

  it("replay rejected pattern is evicted and survivors recover", async () => {
    const allowed = CHANNELS.keyspace("allowed", { db: DB });
    const poisoned = CHANNELS.keyspace("poisoned", { db: DB });
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited6",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&${allowed}`,
      `&${poisoned}`,
    ]);
    try {
      const restricted = new Redis({
        ...OPTIONS,
        username: "kn_limited6",
        password: "knpass",
        protocol: PROTOCOL,
      });
      const errors = new Queue<unknown>();
      const notifications = new Queue<Notification>();
      const manager = new Manager({
        redis: restricted,
        errorHandler: (error) => errors.push(error),
        reconnectAttempts: new Array(20).fill(0.05),
      });
      managers.push(manager);
      await manager.subscribe(allowed, {
        handler: (notification) => notifications.push(notification),
      });
      await manager.subscribe(poisoned, { handler: () => {} });

      await r.sendCommand(["acl", "SETUSER", "kn_limited6", "resetchannels", `&${allowed}`]);
      await r.client("kill", "TYPE", "pubsub");

      await waitUntil(async () => !(await manager.registeredPatterns()).includes(poisoned), {
        timeout: 10,
      });

      let delivered: Notification | null = null;
      for (let i = 0; i < 10; i++) {
        await r.set("allowed", "v");
        delivered = await notifications.pop(false, { timeout: 1 });
        if (delivered) break;
      }

      if (!delivered) flunk("the allowed pattern did not recover after the poison was evicted");
      expect(delivered.key).toBe("allowed");
      expect(await manager.registeredPatterns()).toEqual([allowed]);
    } finally {
      await r.sendCommand(["acl", "DELUSER", "kn_limited6"]);
    }
  });

  it("replay rejection of the probing sessions opening pattern is evicted", async () => {
    const poisoned = CHANNELS.keyspace("poisoned2", { db: DB });
    const allowed = CHANNELS.keyspace("allowed2", { db: DB });
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited7",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&${poisoned}`,
      `&${allowed}`,
    ]);
    try {
      const restricted = new Redis({
        ...OPTIONS,
        username: "kn_limited7",
        password: "knpass",
        protocol: PROTOCOL,
      });
      const notifications = new Queue<Notification>();
      const manager = new Manager({
        redis: restricted,
        errorHandler: () => {},
        reconnectAttempts: new Array(20).fill(0.05),
      });
      managers.push(manager);
      await manager.subscribe(poisoned, { handler: () => {} });
      await manager.subscribe(allowed, {
        handler: (notification) => notifications.push(notification),
      });

      await r.sendCommand(["acl", "SETUSER", "kn_limited7", "resetchannels", `&${allowed}`]);
      await r.client("kill", "TYPE", "pubsub");

      await waitUntil(async () => !(await manager.registeredPatterns()).includes(poisoned), {
        timeout: 10,
      });

      let delivered: Notification | null = null;
      for (let i = 0; i < 10; i++) {
        await r.set("allowed2", "v");
        delivered = await notifications.pop(false, { timeout: 1 });
        if (delivered) break;
      }

      if (!delivered) flunk("the allowed pattern did not recover after the poison was evicted");
      expect(delivered.key).toBe("allowed2");
      expect(await manager.registeredPatterns()).toEqual([allowed]);
    } finally {
      await r.sendCommand(["acl", "DELUSER", "kn_limited7"]);
    }
  });

  it("stale in handler marker does not misdirect the next sessions rejection", async () => {
    const trigger = CHANNELS.keyspace("trigger3", { db: DB });
    const valid = CHANNELS.keyspace("valid3", { db: DB });
    const poisoned = CHANNELS.keyspace("poisoned3", { db: DB });
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited8",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&${trigger}`,
      `&${valid}`,
      `&${poisoned}`,
    ]);
    try {
      const restricted = new Redis({
        ...OPTIONS,
        username: "kn_limited8",
        password: "knpass",
        protocol: PROTOCOL,
      });
      const gate = new Queue<boolean>();
      const release = new Queue<boolean>();
      const validNotifications = new Queue<Notification>();
      const manager = new Manager({
        redis: restricted,
        errorHandler: () => {},
        reconnectAttempts: new Array(20).fill(0.05),
      });
      managers.push(manager);
      await manager.subscribe(trigger, {
        handler: async () => {
          if (!(await manager.registeredPatterns()).includes(valid)) {
            await manager.subscribe(valid, {
              handler: (notification) => validNotifications.push(notification),
            });
            gate.push(true);
            await release.pop();
          }
        },
      });
      await manager.subscribe(poisoned, { handler: () => {} });

      await r.set("trigger3", "v");
      await gate.pop();

      await r.sendCommand([
        "acl",
        "SETUSER",
        "kn_limited8",
        "resetchannels",
        `&${trigger}`,
        `&${valid}`,
      ]);
      await r.client("kill", "TYPE", "pubsub");
      release.push(true);

      await waitUntil(async () => !(await manager.registeredPatterns()).includes(poisoned), {
        timeout: 10,
      });

      expect(await manager.registeredPatterns()).toContainEqual(valid);

      let delivered: Notification | null = null;
      for (let i = 0; i < 10; i++) {
        await r.set("valid3", "v");
        delivered = await validNotifications.pop(false, { timeout: 1 });
        if (delivered) break;
      }

      if (!delivered) flunk("the valid pattern did not survive the poison eviction");
      expect(delivered.key).toBe("valid3");
      expect((await manager.registeredPatterns()).sort()).toEqual([trigger, valid].sort());
    } finally {
      await r.sendCommand(["acl", "DELUSER", "kn_limited8"]);
    }
  });

  it("replacing the last subscription from within a handler", async () => {
    const queue = new Queue<Notification>();
    const manager = newManager();
    const first = CHANNELS.keyspace("swap:first", { db: DB });
    const second = CHANNELS.keyspace("swap:second", { db: DB });
    await manager.subscribe(first, {
      handler: async (notification: Notification) => {
        await manager.unsubscribe();
        await manager.subscribe(second, { handler: (n) => queue.push(n) });
        queue.push(notification);
      },
    });

    await r.set("swap:first", "v");

    expect((await assertPop(queue)).key).toBe("swap:first");
    await waitUntil(async () => {
      const patterns = await manager.patterns();
      return patterns.length === 1 && patterns[0] === second;
    });

    await r.set("swap:second", "v");

    expect((await assertPop(queue)).key).toBe("swap:second");
  });

  it("concurrent unsubscribe and resubscribe stay consistent", async () => {
    const channel = CHANNELS.keyspace("race", { db: DB });
    const manager = newManager();

    for (let i = 0; i < 10; i++) {
      const queue = new Queue<Notification>();
      await manager.subscribe(channel, { handler: (notification) => queue.push(notification) });

      const unsubscriber = new Thread(async () => {
        try {
          await manager.unsubscribe(channel);
        } catch (error) {
          if (!(error instanceof SubscriptionError)) throw error;
        }
      });
      try {
        await manager.subscribe(channel, { handler: (notification) => queue.push(notification) });
      } catch (error) {
        if (!(error instanceof SubscriptionError)) throw error;
      }
      await unsubscriber.join();

      const settle = async (): Promise<boolean> => {
        let registered: boolean;
        const settleDeadline = Date.now() + 3000;
        for (;;) {
          const registry = [...manager._handlers.keys()];
          const confirmed = await manager.patterns();
          registered = registry.length === 1 && registry[0] === channel;
          if (
            (registry.length === 0 || registered) &&
            [...registry].sort().join() === [...confirmed].sort().join() &&
            Number(await r.pubsub("numpat")) === registry.length
          ) {
            return registered;
          }

          if (Date.now() > settleDeadline) {
            flunk(`never settled: registry=${registry} confirmed=${confirmed}`);
          }
          await sleep(0.01);
        }
      };
      await probeRace(queue, await settle());
      await manager.unsubscribe(channel);
    }
  });

  it("subscribe during reconnect backoff triggers immediate reconnect", async () => {
    const errors = new Queue<unknown>();
    const manager = newManager({
      errorHandler: (error) => errors.push(error),
      reconnectAttempts: [30],
    });
    const oldQueue = new Queue<Notification>();
    await manager.subscribe(CHANNELS.keyspace("old", { db: DB }), {
      handler: (notification) => oldQueue.push(notification),
    });

    await r.client("kill", "TYPE", "pubsub");
    await assertPop(errors);

    const newQueue = new Queue<Notification>();
    await manager.subscribe(CHANNELS.keyspace("new", { db: DB }), {
      handler: (notification) => newQueue.push(notification),
    });

    await r.set("old", "v");
    await r.set("new", "v");

    expect((await assertPop(oldQueue)).key).toBe("old");
    expect((await assertPop(newQueue)).key).toBe("new");
  });

  it("blockless writes tolerate a torn down pubsub connection", async () => {
    const manager = newManager();
    await manager.subscribe(CHANNELS.keyspace("a", { db: DB }));
    const internal = manager._redis;

    const tornDown = new NoMethodError("undefined method 'write' for nil", "write", null, false, {
      receiver: null,
    });
    const stub = vi.spyOn(internal, "punsubscribe").mockRejectedValue(tornDown);
    try {
      expect(await manager.writeToSession("punsubscribe", ["a"])).toBeFalsy();

      const otherReceiver = new NoMethodError(
        "undefined method 'write' for an instance of Object",
        "write",
        null,
        false,
        { receiver: {} },
      );
      stub.mockRejectedValue(otherReceiver);

      await expect(manager.writeToSession("punsubscribe", ["a"])).rejects.toThrow(NoMethodError);

      stub.mockRejectedValue(new NoMethodError("undefined method 'write'"));

      await expect(manager.writeToSession("punsubscribe", ["a"])).rejects.toThrow(NoMethodError);
    } finally {
      stub.mockRestore();
    }
  });

  it("server rejected subscribe raises promptly and spares other patterns", async () => {
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&__keyspace@${DB}__:allowed`,
      `&__keyspace@${DB}__:allowed2`,
    ]);
    try {
      const restricted = new Redis({
        ...OPTIONS,
        username: "kn_limited",
        password: "knpass",
        protocol: PROTOCOL,
      });
      const errors = new Queue<unknown>();
      const manager = new Manager({
        redis: restricted,
        errorHandler: (error) => errors.push(error),
      });
      managers.push(manager);
      const queue = new Queue<Notification>();
      await manager.subscribe(CHANNELS.keyspace("allowed", { db: DB }), {
        handler: (notification) => queue.push(notification),
      });

      const started = Date.now();
      const subscribing = manager.subscribe(CHANNELS.keyspace("forbidden", { db: DB }));
      await expect(subscribing).rejects.toThrow(CommandError);
      const error = await subscribing.catch((raised: unknown) => raised);
      const elapsed = (Date.now() - started) / 1000;

      expect((error as Error).message).toMatch(/NOPERM|permission/i);
      expect(elapsed).toBeLessThan(3);

      const queue2 = new Queue<Notification>();
      await manager.subscribe(CHANNELS.keyspace("allowed2", { db: DB }), {
        handler: (notification) => queue2.push(notification),
      });
      await r.set("allowed2", "v");

      expect((await assertPop(queue2)).key).toBe("allowed2");

      let delivered: Notification | null = null;
      for (let i = 0; i < 5; i++) {
        await r.set("allowed", "v");
        delivered = await queue.pop(false, { timeout: 1 });
        if (delivered) break;
      }

      if (!delivered) flunk("the allowed pattern did not recover after the rejection");
      expect(delivered.key).toBe("allowed");
      expect((await manager.patterns()).sort()).toEqual([
        CHANNELS.keyspace("allowed", { db: DB }),
        CHANNELS.keyspace("allowed2", { db: DB }),
      ]);
    } finally {
      await r.sendCommand(["acl", "DELUSER", "kn_limited"]);
    }
  });

  it("replacing a confirmed pattern waits for a fresh acknowledgment", async () => {
    const gate = new Queue<boolean>();
    const release = new Queue<boolean>();
    try {
      const manager = newManager({ errorHandler: () => {} });
      await manager.subscribe(CHANNELS.keyspace("fresh", { db: DB }), {
        handler: async () => {
          gate.push(true);
          await release.pop();
        },
      });
      await r.set("fresh", "v1");
      await gate.pop();

      const replaced = new Queue<Notification>();
      const replacer = new Thread(async () => {
        await manager.subscribe(CHANNELS.keyspace("fresh", { db: DB }), {
          handler: (n) => replaced.push(n),
        });
        return "done";
      });
      await sleep(0.2);
      expect(replacer.isAlive()).toBeTruthy();

      release.push(true);
      expect(await replacer.value()).toBe("done");
      await r.set("fresh", "v2");

      expect((await assertPop(replaced)).key).toBe("fresh");
    } finally {
      release.push(true);
    }
  });

  it("in handler rejection is attributed by issue order not map position", async () => {
    const shared = CHANNELS.keyspace("shared", { db: DB });
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited2",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&${CHANNELS.keyspace("trigger", { db: DB })}`,
      `&${shared}`,
    ]);
    try {
      const restricted = new Redis({
        ...OPTIONS,
        username: "kn_limited2",
        password: "knpass",
        protocol: PROTOCOL,
      });
      const manager = new Manager({ redis: restricted, errorHandler: () => {} });
      managers.push(manager);
      const replaced = new Queue<Notification>();
      const fired = new Queue<boolean>();
      await manager.subscribe(CHANNELS.keyspace("trigger", { db: DB }), {
        handler: async () => {
          if (!fired.isEmpty()) return;

          fired.push(true);
          await manager.subscribe(shared, CHANNELS.keyspace("forbidden", { db: DB }), {
            handler: () => {},
          });
          await manager.subscribe(shared, {
            handler: (notification) => replaced.push(notification),
          });
        },
      });
      await r.set("trigger", "v");
      expect(await fired.pop(false, { timeout: 3 })).toBeTruthy();

      await waitUntil(
        async () =>
          (await manager.registeredPatterns()).sort().join() ===
          [CHANNELS.keyspace("trigger", { db: DB }), shared].sort().join(),
        { timeout: 5 },
      );
      let received: Notification | null = null;
      await waitUntil(
        async () => {
          await r.set("shared", "v");
          received = await replaced.pop(false, { timeout: 0.5 });
          return received != null;
        },
        { timeout: 5 },
      );

      expect(received!.key).toBe("shared");
    } finally {
      await r.sendCommand(["acl", "DELUSER", "kn_limited2"]).catch(() => null);
    }
  });

  it("rejected blocking subscribe is not blamed on in handler batches", async () => {
    const trigger = CHANNELS.keyspace("trigger", { db: DB });
    const inhandler = CHANNELS.keyspace("inhandler", { db: DB });
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited3",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&${trigger}`,
      `&${inhandler}`,
    ]);
    try {
      const restricted = new Redis({
        ...OPTIONS,
        username: "kn_limited3",
        password: "knpass",
        protocol: PROTOCOL,
      });
      const manager = new Manager({ redis: restricted, errorHandler: () => {} });
      managers.push(manager);
      const gate = new Queue<boolean>();
      const release = new Queue<boolean>();
      const received = new Queue<Notification>();
      await manager.subscribe(trigger, {
        handler: async () => {
          gate.push(true);
          await release.pop();
          await manager.subscribe(inhandler, {
            handler: (notification) => received.push(notification),
          });
        },
      });
      await r.set("trigger", "v");
      await gate.pop();

      const rejector = new Thread(async () => {
        try {
          await manager.subscribe(CHANNELS.keyspace("forbidden", { db: DB }));
          return null;
        } catch (error) {
          return error;
        }
      });
      await sleep(0.2);
      release.push(true);

      expect(await rejector.value()).toBeInstanceOf(CommandError);
      await waitUntil(
        async () =>
          (await manager.registeredPatterns()).sort().join() ===
            [inhandler, trigger].sort().join() && (await manager.isSubscribed()),
        { timeout: 5 },
      );
      let notification: Notification | null = null;
      await waitUntil(
        async () => {
          await r.set("inhandler", "v");
          notification = await received.pop(false, { timeout: 0.5 });
          return notification != null;
        },
        { timeout: 5 },
      );

      expect(notification!.key).toBe("inhandler");
    } finally {
      await r.sendCommand(["acl", "DELUSER", "kn_limited3"]).catch(() => null);
    }
  });

  it("error handler observes the dead session as unsubscribed", async () => {
    let manager: Manager | null = null;
    const states = new Queue<{ error: unknown; subscribed: boolean; patterns: string[] }>();
    manager = newManager({
      errorHandler: async (error) =>
        states.push({
          error,
          subscribed: await manager!.isSubscribed(),
          patterns: await manager!.patterns(),
        }),
    });
    await manager.subscribeKeyspace("k", { db: DB }, () => {});

    await r.client("kill", "TYPE", "pubsub");

    const state = await states.pop(false, { timeout: 3 });
    expect(state).not.toBeNull();
    expect(state!.error).toBeInstanceOf(BaseConnectionError);
    expect(state!.subscribed).toBeFalsy();
    expect(state!.patterns).toHaveLength(0);
  });

  it("in handler rejection after acked blocking subscribe converges in one session", async () => {
    const trigger = CHANNELS.keyspace("trigger", { db: DB });
    const valid = CHANNELS.keyspace("valid", { db: DB });
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited4",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&${trigger}`,
      `&${valid}`,
    ]);
    try {
      const restricted = new Redis({
        ...OPTIONS,
        username: "kn_limited4",
        password: "knpass",
        protocol: PROTOCOL,
      });
      const rejections = new Queue<unknown>();
      const manager = new Manager({
        redis: restricted,
        errorHandler: (error) => {
          if (error instanceof CommandError) rejections.push(error);
        },
      });
      managers.push(manager);
      const gate = new Queue<boolean>();
      const release = new Queue<boolean>();
      await manager.subscribe(trigger, {
        handler: async () => {
          gate.push(true);
          await release.pop();
          await manager.subscribe(CHANNELS.keyspace("forbidden", { db: DB }), {
            handler: () => {},
          });
        },
      });
      await r.set("trigger", "v");
      await gate.pop();

      const waiter = new Thread(async () => {
        try {
          await manager.subscribe(valid, { handler: () => {} });
          return "ok";
        } catch (error) {
          if (!(error instanceof CommandError)) throw error;
          return error;
        }
      });
      await sleep(0.2);
      release.push(true);

      await waiter.join(5);
      expect(await rejections.pop(false, { timeout: 3 })).toBeInstanceOf(CommandError);
      await waitUntil(
        async () =>
          !(await manager.registeredPatterns()).includes(
            CHANNELS.keyspace("forbidden", { db: DB }),
          ) && (await manager.isSubscribed()),
        { timeout: 5 },
      );
      await sleep(0.5);

      expect(rejections.isEmpty()).toBeTruthy();
    } finally {
      await r.sendCommand(["acl", "DELUSER", "kn_limited4"]).catch(() => null);
    }
  });

  it("an earlier commands ack does not satisfy a later resubscribes wait", async () => {
    const gate = new Queue<boolean>();
    const release = new Queue<boolean>();
    try {
      const manager = newManager({ errorHandler: () => {} });
      await manager.subscribe(CHANNELS.keyspace("park", { db: DB }), {
        handler: async () => {
          gate.push(true);
          await release.pop();
        },
      });
      const target = CHANNELS.keyspace("generation", { db: DB });
      await manager.subscribe(target, { handler: () => {} });

      await r.set("park", "v1");
      await gate.pop();

      const first = new Thread(() => manager.subscribe(target, { handler: () => {} }));
      await sleep(0.2);
      await r.set("park", "v2");
      await sleep(0.1);
      const replaced = new Queue<Notification>();
      const second = new Thread(() =>
        manager.subscribe(target, { handler: (n) => replaced.push(n) }),
      );
      await sleep(0.2);

      release.push(true);
      await gate.pop();
      await sleep(0.2);
      expect(second.isAlive()).toBeTruthy();

      release.push(true);
      await second.join(3);
      expect(second.isAlive()).toBeFalsy();
      await first.join(3);

      await r.set("generation", "v");
      expect((await assertPop(replaced)).key).toBe("generation");
    } finally {
      release.push(true);
      release.push(true);
    }
  });

  it("reissues are bounded per session while the listener is delayed", async () => {
    const gate = new Queue<boolean>();
    const release = new Queue<boolean>();
    try {
      const manager = newManager({ errorHandler: () => {} });
      await manager.subscribe(CHANNELS.keyspace("park", { db: DB }), {
        handler: async () => {
          gate.push(true);
          await release.pop();
        },
      });
      const target = CHANNELS.keyspace("bounded", { db: DB });
      await manager.subscribe(target, { handler: () => {} });

      await r.set("park", "v1");
      await gate.pop();

      const resubscriber = new Thread(() => manager.subscribe(target, { handler: () => {} }));
      await sleep(0.6);

      const pending = await manager._lock.synchronize(
        () => (manager._pendingAcks.get(target) ?? []).length,
      );
      expect(pending).toBeLessThanOrEqual(2);

      release.push(true);
      await resubscriber.join(3);

      expect(resubscriber.isAlive()).toBeFalsy();
    } finally {
      release.push(true);
    }
  });

  it("owned client never runs the source clients transport retries", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    await new Promise((resolve) => server.close(resolve));
    const source = new Redis({ host: "127.0.0.1", port, timeout: 1, reconnectAttempts: [30] });
    try {
      const manager = source.keyspaceNotifications({
        errorHandler: () => {},
        reconnectAttempts: [],
      });
      managers.push(manager);

      const started = performance.now();
      const subscribing = manager.subscribeKeyspace("k", { db: DB }, () => {});
      await expect(subscribing).rejects.toThrow(BaseError);
      const error = await subscribing.catch((error: unknown) => error);
      const elapsed = (performance.now() - started) / 1000;

      expect(error).toBeInstanceOf(BaseConnectionError);
      expect(elapsed, "subscribe waited out a transport-level retry ladder").toBeLessThan(4);
      await waitUntil(() => !manager._thread!.isAlive(), { timeout: 2 });
    } finally {
      await source.close();
    }
  });

  it("acked in handler batch is not blamed for a later batches rejection", async () => {
    const trigger = CHANNELS.keyspace("trigger", { db: DB });
    const x = CHANNELS.keyspace("shared", { db: DB });
    const y = CHANNELS.keyspace("sibling", { db: DB });
    const forbidden = CHANNELS.keyspace("forbidden", { db: DB });
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited5",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&${trigger}`,
      `&${x}`,
      `&${y}`,
    ]);
    const release = new Queue<boolean>();
    try {
      const restricted = new Redis({
        ...OPTIONS,
        username: "kn_limited5",
        password: "knpass",
        protocol: PROTOCOL,
      });
      const manager = new Manager({ redis: restricted, errorHandler: () => {} });
      managers.push(manager);
      const fired = new Queue<boolean>();
      await manager.subscribe(trigger, {
        handler: async () => {
          if (!fired.isEmpty()) return;

          await manager.subscribe(x, y, { handler: () => {} });
          await manager.subscribe(forbidden, { handler: () => {} });
          fired.push(true);
          await release.pop();
        },
      });
      await r.set("trigger", "v");
      await fired.pop();

      const replacer = new Thread(async () => {
        try {
          await manager.subscribe(x, { handler: () => {} });
          return "subscribed";
        } catch (error) {
          return error;
        }
      });
      await sleep(0.2);
      release.push(true);

      expect(await replacer.value()).toBe("subscribed");
      await waitUntil(
        async () =>
          (await manager.registeredPatterns()).sort().join() === [trigger, x, y].sort().join(),
        { timeout: 5 },
      );
    } finally {
      release.push(true);
      await r.sendCommand(["acl", "DELUSER", "kn_limited5"]).catch(() => null);
    }
  });

  it("failed resubscribe rollback keeps the live confirmation visible", async () => {
    const gate = new Queue<boolean>();
    const release = new Queue<boolean>();
    try {
      const received = new Queue<Notification>();
      const manager = newManager({ errorHandler: () => {} });
      await manager.subscribe(CHANNELS.keyspace("park", { db: DB }), {
        handler: async () => {
          gate.push(true);
          await release.pop();
        },
      });
      const target = CHANNELS.keyspace("kept", { db: DB });
      await manager.subscribe(target, { handler: (notification) => received.push(notification) });

      await r.set("park", "v1");
      await gate.pop();

      const replacer = new Thread(async () => {
        try {
          await manager.subscribe(target, { handler: () => {} });
          return "subscribed";
        } catch (error) {
          return error;
        }
      });
      await sleep(0.5);
      expect(await manager.patterns()).toContainEqual(target);

      expect(await replacer.value()).toBeInstanceOf(SubscriptionError);
      expect(await manager.patterns()).toContainEqual(target);

      release.push(true);
      await r.set("kept", "v");

      expect((await assertPop(received)).key).toBe("kept");
    } finally {
      release.push(true);
    }
  }, 15_000);

  it("attributed rejection marks replaced registrations dead for rollbacks", async () => {
    const trigger = CHANNELS.keyspace("trigger", { db: DB });
    const forbidden = CHANNELS.keyspace("forbidden", { db: DB });
    await r.sendCommand([
      "acl",
      "SETUSER",
      "kn_limited4",
      "on",
      ">knpass",
      "+@all",
      "resetchannels",
      `&${trigger}`,
    ]);
    const release = new Queue<boolean>();
    try {
      const restricted = new Redis({
        ...OPTIONS,
        username: "kn_limited4",
        password: "knpass",
        protocol: PROTOCOL,
      });
      const manager = new Manager({ redis: restricted, errorHandler: () => {} });
      managers.push(manager);
      const fired = new Queue<boolean>();
      await manager.subscribe(trigger, {
        handler: async () => {
          if (!fired.isEmpty()) return;

          await manager.subscribe(forbidden, { handler: () => {} });
          fired.push(true);
          await release.pop();
        },
      });
      await r.set("trigger", "v");
      await fired.pop();

      const replacer = new Thread(async () => {
        try {
          await manager.subscribe(forbidden, { handler: () => {} });
          return "subscribed";
        } catch (error) {
          return error;
        }
      });
      await sleep(0.2);
      release.push(true);

      expect(await replacer.value()).toBeInstanceOf(CommandError);
      await waitUntil(async () => !(await manager.registeredPatterns()).includes(forbidden), {
        timeout: 5,
      });
      expect(await manager.registeredPatterns()).toEqual([trigger]);
    } finally {
      release.push(true);
      await r.sendCommand(["acl", "DELUSER", "kn_limited4"]).catch(() => null);
    }
  });
});
