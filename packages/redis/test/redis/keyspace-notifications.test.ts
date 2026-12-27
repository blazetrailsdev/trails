import { Redis } from "@blazetrails/redis";
import * as Channels from "@blazetrails/redis/keyspace-notifications/channels.js";
import type { Manager } from "@blazetrails/redis/keyspace-notifications/manager.js";
import type { Notification } from "@blazetrails/redis/keyspace-notifications/notification.js";
import * as Parser from "@blazetrails/redis/keyspace-notifications/parser.js";
import type { Subscription } from "@blazetrails/redis/subscribe.js";
import { block } from "@blazetrails/ruby-compat/hash";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { rbFSleep, Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client, OPTIONS } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestKeyspaceNotifications", () => {
  const t = new Client();
  const r = () => t.r;
  let originalFlags: string | undefined;
  let managers: Manager[];

  beforeEach(async (context) => {
    await t.setup(context);
    originalFlags = ((await r().config("get", "notify-keyspace-events")) as Record<string, string>)[
      "notify-keyspace-events"
    ];
    managers = [];
  });

  afterEach(async () => {
    for (const manager of managers) {
      await manager.close().catch(() => null);
    }
    if (originalFlags != null) {
      await r().config("set", "notify-keyspace-events", originalFlags);
    }
    await t.teardown();
  });

  function applyFlags(flags: string) {
    return r().config("set", "notify-keyspace-events", flags);
  }

  function newManager(options: Parameters<Redis["keyspaceNotifications"]>[0] = {}): Manager {
    const manager = r().keyspaceNotifications(options);
    managers.push(manager);
    return manager;
  }

  async function assertPop<T>(queue: Queue<T>, { timeout = 2 } = {}): Promise<T> {
    const value = await queue.pop(false, { timeout });
    if (value == null) expect.unreachable("timed out waiting for a queue item");
    return value;
  }

  it("receives keyspace event for set", async () => {
    await applyFlags("KEA");
    const queue = new Queue<Notification>();
    const manager = newManager();
    await manager.subscribeKeyspace("e2e:*", { db: 15 }, (notification) =>
      queue.push(notification),
    );

    await r().set("e2e:key", "value");

    const notification = await assertPop(queue);
    expect(notification.family).toBe("keyspace");
    expect(notification.db).toBe(15);
    expect(notification.event).toBe("set");
    expect(notification.key).toBe("e2e:key");
    expect(notification.subkeys).toHaveLength(0);
  });

  it("receives expired event via keyevent", async () => {
    await applyFlags("KEA");
    const queue = new Queue<Notification>();
    const manager = newManager();
    await manager.subscribeKeyevent("expired", { db: 15 }, (notification) =>
      queue.push(notification),
    );

    await r().set("e2e:short-lived", "value", { px: 50 });

    const notification = await assertPop(queue, { timeout: 5 });
    expect(notification.family).toBe("keyevent");
    expect(notification.event).toBe("expired");
    expect(notification.key).toBe("e2e:short-lived");
  });

  it("dsl layer psubscribe with parser", async () => {
    await applyFlags("KEA");
    const queue = new Queue<"ready" | Notification | null>();
    const subscriber = new Redis(OPTIONS);
    try {
      const pattern = Channels.keyspace("dsl:*", { db: 15 });

      const thread = new Thread(async () => {
        await subscriber.psubscribe(
          pattern,
          block((on: Subscription) => {
            on.psubscribe((_pattern, _count) => queue.push("ready"));
            on.pmessage(async (matched, channel, payload) => {
              queue.push(
                Parser.parse(channel as string, payload as string, { pattern: matched as string }),
              );
              await subscriber.punsubscribe();
            });
          }),
        );
      });
      thread.reportOnException = true;

      expect(await assertPop(queue)).toBe("ready");
      await r().set("dsl:key", "value");

      const notification = (await assertPop(queue)) as Notification;
      expect(notification.event).toBe("set");
      expect(notification.key).toBe("dsl:key");
      expect(notification.pattern).toBe(pattern);
      expect(await thread.join(2), "subscriber thread leaked").toBeTruthy();
    } finally {
      await subscriber.close();
    }
  });

  it("receives subkeyspace for hset fields", () =>
    t.targetVersion("8.8", async () => {
      await applyFlags("KEASTIV");
      const queue = new Queue<Notification>();
      const manager = newManager();
      await manager.subscribeSubkeyspace("e2e:hash", { db: 15 }, (notification) =>
        queue.push(notification),
      );

      await r().hset("e2e:hash", "name", "alice", "email", "a@example.com");

      const notification = await assertPop(queue);
      expect(notification.family).toBe("subkeyspace");
      expect(notification.event).toBe("hset");
      expect(notification.key).toBe("e2e:hash");
      expect(notification.subkeys).toEqual(["name", "email"]);
    }));

  it("receives subkeyevent for hdel", () =>
    t.targetVersion("8.8", async () => {
      await applyFlags("KEASTIV");
      const queue = new Queue<Notification>();
      const manager = newManager();
      await manager.subscribeSubkeyevent("hdel", { db: 15 }, (notification) =>
        queue.push(notification),
      );

      await r().hset("e2e:hash", "name", "alice", "email", "a@example.com");
      await r().hdel("e2e:hash", "name", "email");

      const notification = await assertPop(queue);
      expect(notification.family).toBe("subkeyevent");
      expect(notification.event).toBe("hdel");
      expect(notification.key).toBe("e2e:hash");
      expect(notification.subkeys).toEqual(["name", "email"]);
    }));

  it("receives subkeyspaceitem for single field", () =>
    t.targetVersion("8.8", async () => {
      await applyFlags("KEASTIV");
      const queue = new Queue<Notification>();
      const manager = newManager();
      await manager.subscribeSubkeyspaceitem("e2e:hash", "name", { db: 15 }, (notification) =>
        queue.push(notification),
      );

      await r().hset("e2e:hash", "name", "alice", "email", "a@example.com");

      const notification = await assertPop(queue);
      expect(notification.family).toBe("subkeyspaceitem");
      expect(notification.event).toBe("hset");
      expect(notification.key).toBe("e2e:hash");
      expect(notification.subkey()).toBe("name");

      await rbFSleep(0.1);
      expect(queue.isEmpty()).toBeTruthy();
    }));

  it("receives subkeyspaceevent with key pattern", () =>
    t.targetVersion("8.8", async () => {
      await applyFlags("KEASTIV");
      const queue = new Queue<Notification>();
      const manager = newManager();
      await manager.subscribeSubkeyspaceevent("hset", "e2e:*", { db: 15 }, (notification) =>
        queue.push(notification),
      );

      await r().hset("e2e:hash", "name", "alice");

      const notification = await assertPop(queue);
      expect(notification.family).toBe("subkeyspaceevent");
      expect(notification.event).toBe("hset");
      expect(notification.key).toBe("e2e:hash");
      expect(notification.subkeys).toEqual(["name"]);
    }));

  it("hash field expiration emits subkeys", () =>
    t.targetVersion("8.8", async () => {
      await applyFlags("KEASTIV");
      const queue = new Queue<Notification>();
      const manager = newManager();
      await manager.subscribeSubkeyevent("hexpire", { db: 15 }, (notification) =>
        queue.push(notification),
      );

      await r().hset("e2e:hash", "email", "a@example.com");
      await r().hexpire("e2e:hash", 100, "FIELDS", 1, "email");

      const notification = await assertPop(queue);
      expect(notification.event).toBe("hexpire");
      expect(notification.subkeys).toEqual(["email"]);
    }));

  it("subkeyspaceitem treats glob keys literally", () =>
    t.targetVersion("8.8", async () => {
      await applyFlags("KEASTIV");
      const queue = new Queue<Notification>();
      const manager = newManager();
      await manager.subscribeSubkeyspaceitem("e2e:h*sh", "name", { db: 15 }, (notification) =>
        queue.push(notification),
      );

      await r().hset("e2e:hXsh", "name", "decoy");
      await r().hset("e2e:h*sh", "name", "alice");

      const notification = await assertPop(queue);
      expect(notification.key).toBe("e2e:h*sh");
      expect(notification.subkey()).toBe("name");
      await rbFSleep(0.1);
      expect(queue.isEmpty()).toBeTruthy();
    }));

  it("subkey flags require the type flag", () =>
    t.targetVersion("8.8", async () => {
      await applyFlags("STIV");
      const queue = new Queue<Notification>();
      const manager = newManager();
      await manager.subscribeSubkeyspace("e2e:hash", { db: 15 }, (notification) =>
        queue.push(notification),
      );

      await r().hset("e2e:hash", "name", "alice");

      await rbFSleep(0.1);
      expect(queue.isEmpty()).toBeTruthy();
    }));
});
