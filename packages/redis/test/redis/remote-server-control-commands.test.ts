import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { CommandError, Redis } from "@blazetrails/redis";
import { Process } from "@blazetrails/ruby-compat/process";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises, Client, OPTIONS } from "../helper.js";
import type { PipelinedConnection } from "@blazetrails/redis/pipeline.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestRemoteServerControlCommands", () => {
  const t = new Client();
  const r = () => t.r;
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());
  async function withHotkeysSessionCleanup(blk: () => Promise<unknown>): Promise<void> {
    try {
      await clearHotkeysSession();
      await blk();
    } finally {
      await clearHotkeysSession();
    }
  }

  async function clearHotkeysSession() {
    try {
      await r().hotkeysStop();
      await r().hotkeysReset();
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
    }
  }

  it("info", async () => {
    const keys = [
      "redis_version",
      "uptime_in_seconds",
      "uptime_in_days",
      "connected_clients",
      "used_memory",
      "total_connections_received",
      "total_commands_processed",
    ];

    const info = (await r().info()) as Record<string, string>;

    for (const k of keys) {
      const msg = `expected #info to include ${k}`;
      expect(Object.keys(info).includes(k), msg).toBeTruthy();
    }
  });

  it("info commandstats", async () => {
    await r().config("resetstat");
    await r().get("foo");
    await r().get("bar");

    const result = (await r().info("commandstats")) as Record<string, Record<string, string>>;
    expect(result["get"]["calls"]).toBe("2");
  });

  it("waitaof", () =>
    t.targetVersion("7.2.0", async () => {
      await r().set("foo", "bar");

      const [local, replicas] = await r().waitaof(0, 0, 0);

      expect(local).toBe(0);
      expect(replicas).toBeTypeOf("number");
    }));

  it("waitaof with local fsync", () =>
    t.targetVersion("7.2.0", async () => {
      const original = ((await r().config("get", "appendonly")) as Record<string, string>)[
        "appendonly"
      ];
      try {
        await r().config("set", "appendonly", "yes");
        await r().set("foo", "bar");

        expect((await r().waitaof(1, 0, 5000))[0]).toBe(1);
      } finally {
        await r().config("set", "appendonly", original);
      }
    }));

  it("waitaof with numlocal when aof is disabled", () =>
    t.targetVersion("7.2.0", async () => {
      const original = ((await r().config("get", "appendonly")) as Record<string, string>)[
        "appendonly"
      ];
      try {
        await r().config("set", "appendonly", "no");

        const error = await assertRaises(CommandError, async () => {
          await r().waitaof(1, 0, 0);
        });
        expect(error.message).toMatch(/appendonly is disabled/);
      } finally {
        await r().config("set", "appendonly", original);
      }
    }));

  it("waitaof returns when the timeout expires", () =>
    t.targetVersion("7.2.0", async () => {
      await r().set("foo", "bar");

      const started = Process.clockGettime(Process.CLOCK_MONOTONIC);

      const [local, replicas] = await r().waitaof(0, 100, 100);
      const elapsed = Process.clockGettime(Process.CLOCK_MONOTONIC) - started;

      expect(local).toBe(0);
      expect(replicas).toBeTypeOf("number");
      expect(elapsed).toBeLessThan(2);
    }));

  it("waitaof sends the arguments in order", async () => {
    let received: unknown = null;
    const commands = {
      waitaof: (...args: string[]) => {
        received = args;
        return "*2\r\n:1\r\n:0\r\n";
      },
    };

    await t.redisMock(commands, async (redis: Redis) => {
      expect(await redis.waitaof(0, 1, 1000)).toEqual([1, 0]);
    });

    expect(received).toEqual(["0", "1", "1000"]);
  });

  it("waitaof in pipeline", () =>
    t.targetVersion("7.2.0", async () => {
      await r().set("foo", "bar");

      const result = await r().pipelined((pipe: PipelinedConnection) => {
        void pipe.waitaof(0, 0, 0);
      });

      const [local, replicas] = result[0] as [number, number];
      expect(local).toBe(0);
      expect(replicas).toBeTypeOf("number");
    }));

  it("hotkeys start get stop reset", () =>
    t.targetVersion("8.6.0", async () => {
      await withHotkeysSessionCleanup(async () => {
        expect(await r().hotkeysStart({ metrics: ["cpu", "net"], count: 10 })).toBe("OK");
        await r().set("hotkeys:a", "x");
        await r().set("hotkeys:b", "x");
        for (let i = 0; i < 20; i++) {
          await r().get("hotkeys:a");
        }
        await r().get("hotkeys:b");

        const result = (await r().hotkeysGet()) as Record<string, unknown>;

        expect(result["tracking-active"]).toBe(1);
        expect(result["selected-slots"]).toEqual([[0, 16_383]]);
        for (const field of [
          "sample-ratio",
          "all-commands-all-slots-us",
          "net-bytes-all-commands-all-slots",
          "collection-start-time-unix-ms",
          "collection-duration-ms",
          "total-cpu-time-user-ms",
          "total-cpu-time-sys-ms",
          "total-net-bytes",
        ]) {
          expect(result[field], field).toBeTypeOf("number");
        }
        for (const field of ["by-cpu-time-us", "by-net-bytes"]) {
          expect(
            (result[field] as [string, number][]).map((e) => e[0]),
            field,
          ).toContain("hotkeys:a");
          for (const [key, value] of result[field] as [string, number][]) {
            expect(key).toBeTypeOf("string");
            expect(value).toBeTypeOf("number");
          }
        }

        expect((result["by-net-bytes"] as [string, number][])[0][0]).toBe("hotkeys:a");

        expect(await r().hotkeysStop()).toBe("OK");
        expect((await r().hotkeysGet())!["tracking-active"]).toBe(0);
        expect(await r().hotkeysReset()).toBe("OK");
        expect(await r().hotkeysGet()).toBeNull();
        expect(await r().hotkeysStop()).toBeNull();
      });
    }));

  it("hotkeys start with a single metric omits the other fields", () =>
    t.targetVersion("8.6.0", async () => {
      await withHotkeysSessionCleanup(async () => {
        expect(await r().hotkeysStart({ metrics: "cpu" })).toBe("OK");
        await r().get("hotkeys:a");

        const result = (await r().hotkeysGet()) as Record<string, unknown>;

        expect(Object.hasOwn(result, "total-cpu-time-user-ms")).toBeTruthy();
        expect(result["by-cpu-time-us"]).toBeInstanceOf(Array);
        expect(Object.hasOwn(result, "total-net-bytes")).toBeFalsy();
        expect(Object.hasOwn(result, "by-net-bytes")).toBeFalsy();
      });
    }));

  it("hotkeys start twice raises", () =>
    t.targetVersion("8.6.0", async () => {
      await withHotkeysSessionCleanup(async () => {
        await r().hotkeysStart({ metrics: "cpu" });

        const error = await assertRaises(CommandError, async () => {
          await r().hotkeysStart({ metrics: "net" });
        });
        expect(error.message).toMatch(/already in progress/);
      });
    }));

  it("hotkeys reset while active raises", () =>
    t.targetVersion("8.6.0", async () => {
      await withHotkeysSessionCleanup(async () => {
        await r().hotkeysStart({ metrics: "cpu" });

        const error = await assertRaises(CommandError, async () => {
          await r().hotkeysReset();
        });
        expect(error.message).toMatch(/stop tracking first/);
      });
    }));

  it("hotkeys start with slots outside cluster mode raises", () =>
    t.targetVersion("8.6.0", async () => {
      await withHotkeysSessionCleanup(async () => {
        const error = await assertRaises(CommandError, async () => {
          await r().hotkeysStart({ metrics: "cpu", slots: [0] });
        });
        expect(error.message).toMatch(/non-cluster mode/);
      });
    }));

  it("hotkeys start sends the arguments in order", async () => {
    let received: unknown = null;
    const commands = {
      hotkeys: (...args: string[]) => {
        received = args;
        return "+OK";
      },
    };

    await t.redisMock(commands, async (redis: Redis) => {
      expect(
        await redis.hotkeysStart({
          metrics: ["cpu", "net"],
          count: 10,
          duration: 60,
          sample: 5,
          slots: [0, 1],
        }),
      ).toBe("OK");
    });

    expect(received).toEqual([
      "START",
      "METRICS",
      "2",
      "CPU",
      "NET",
      "COUNT",
      "10",
      "DURATION",
      "60",
      "SAMPLE",
      "5",
      "SLOTS",
      "2",
      "0",
      "1",
    ]);
  });

  it("hotkeys start omits empty slots", async () => {
    let received: unknown = null;
    const commands = {
      hotkeys: (...args: string[]) => {
        received = args;
        return "+OK";
      },
    };

    await t.redisMock(commands, async (redis: Redis) => {
      await redis.hotkeysStart({ metrics: "net", slots: [] });
    });

    expect(received).toEqual(["START", "METRICS", "1", "NET"]);
  });

  it("hotkeys start requires a metric", async () => {
    await expect(async () => {
      await r().hotkeysStart({ metrics: [] });
    }).rejects.toThrow(ArgumentError);
  });

  it("hotkeys get in pipeline", () =>
    t.targetVersion("8.6.0", async () => {
      await withHotkeysSessionCleanup(async () => {
        await r().hotkeysStart({ metrics: "net" });
        await r().get("hotkeys:a");

        const result = await r().pipelined((pipe: PipelinedConnection) => {
          void pipe.hotkeysGet();
        });

        const reply = result[0] as Record<string, unknown>;
        expect(reply["tracking-active"]).toBe(1);
        expect(reply["by-net-bytes"]).toBeInstanceOf(Array);
      });
    }));

  it("info with a single section", async () => {
    const info = (await r().info("server")) as Record<string, string>;

    expect(Object.hasOwn(info, "redis_version")).toBeTruthy();
    expect(!Object.hasOwn(info, "connected_clients")).toBeTruthy();
  });

  it("info with nil section behaves like no section", async () => {
    expect(Object.keys(await r().info(null))).toEqual(Object.keys(await r().info()));
  });

  it("info with multiple sections", () =>
    t.targetVersion("7.0.0", async () => {
      const info = (await r().info("server", "clients")) as Record<string, string>;

      expect(Object.hasOwn(info, "redis_version")).toBeTruthy();
      expect(Object.hasOwn(info, "connected_clients")).toBeTruthy();
      expect(!Object.hasOwn(info, "used_memory")).toBeTruthy();

      expect(Object.keys(await r().info(["server", "clients"]))).toEqual(Object.keys(info));
    }));

  it("info with commandstats and another section is not nested", () =>
    t.targetVersion("7.0.0", async () => {
      await r().get("foo");

      const info = await r().info("server", "commandstats");

      expect(Object.hasOwn(info, "redis_version")).toBeTruthy();
      expect(Object.hasOwn(info, "cmdstat_get")).toBeTruthy();
    }));

  it("monitor redis", async () => {
    const log: string[] = [];

    const thread = new Thread(() =>
      kernelCatch("break", () =>
        new Redis(OPTIONS).monitor((line) => {
          log.push(line as string);
          if (/set/.test(line as string)) kernelThrow("break");
        }),
      ),
    );

    while (log.length === 0) {
      await Thread.pass();
    }

    await r().set("foo", "s1");

    await thread.join();

    expect(/\b15\b.* "set" "foo" "s1"/.test(log.at(-1)!)).toBeTruthy();
  });

  it("monitor returns value for break", async () => {
    const result = await kernelCatch("break", () =>
      r().monitor((line) => kernelThrow("break", line)),
    );

    expect(result).toBe("OK");
  });

  it("echo", async () => {
    expect(await r().echo("foo bar baz\n")).toBe("foo bar baz\n");
  });

  it("debug", async () => {
    await r().set("foo", "s1");

    expect(typeof (await r().debug("object", "foo")) === "string").toBeTruthy();
  });

  it("object", async () => {
    await r().lpush("list", "value");

    expect(await r().object("refcount", "list")).toBe(1);
    const encoding = await r().object("encoding", "list");
    expect(
      encoding === "ziplist" || encoding === "quicklist" || encoding === "listpack",
      "Wrong encoding for list",
    ).toBeTruthy();
    expect(typeof (await r().object("idletime", "list")) === "number").toBeTruthy();
  });

  it("sync", async () => {
    await t.redisMock({ sync: () => "+OK" }, async (redis: Redis) => {
      expect(await redis.sync()).toBe("OK");
    });
  });

  it("slowlog", async () => {
    await r().slowlog("reset");
    const result = await r().slowlog("len");
    expect(result).toBe(0);
  });

  it("client", async () => {
    expect(r()._client).toEqual(Reflect.get(r(), "_client"));
  });

  it("client list", async () => {
    const keys = [
      "addr",
      "fd",
      "name",
      "age",
      "idle",
      "flags",
      "db",
      "sub",
      "psub",
      "multi",
      "qbuf",
      "qbuf-free",
      "obl",
      "oll",
      "omem",
      "events",
      "cmd",
    ];

    const clients = (await r().client("list")) as Record<string, string>[];
    for (const client of clients) {
      for (const k of keys) {
        const msg = `expected #client(:list) to include ${k}`;
        expect(Object.keys(client).includes(k), msg).toBeTruthy();
      }
    }
  });

  it("client kill", async () => {
    await r().client("setname", "redis-rb");
    let clients = (await r().client("list")) as Record<string, string>[];
    let i = clients.find((client) => client["name"] === "redis-rb") ?? null;
    expect(await r().client("kill", i!["addr"])).toBe("OK");

    clients = (await r().client("list")) as Record<string, string>[];
    i = clients.find((client) => client["name"] === "redis-rb") ?? null;
    expect(i).toBeNull();
  });

  it("client getname and setname", async () => {
    expect(await r().client("getname")).toBeNull();

    await r().client("setname", "redis-rb");
    const name = await r().client("getname");
    expect(name).toBe("redis-rb");
  });

  it("cluster slot stats sends the subcommand and arguments", () =>
    t.targetVersion("8.2.0", async () => {
      let received: unknown = null;
      const reply = [[0, { "key-count": 0 }]];
      const commands = {
        cluster: (...args: string[]) => {
          received = args;
          return reply;
        },
      };

      await t.redisMock(commands, async (redis: Redis) => {
        await redis.cluster("slot-stats", "SLOTSRANGE", 0, 100);
      });

      expect(received).toEqual(["slot-stats", "SLOTSRANGE", "0", "100"]);
    }));

  it("cluster slot stats hashifies the per slot metrics", () =>
    t.targetVersion("8.2.0", async () => {
      const reply = [
        ["0", { "key-count": "5" }],
        ["1", { "key-count": "3" }],
      ];

      await t.redisMock({ cluster: () => reply }, async (redis: Redis) => {
        expect(await redis.cluster("slot-stats", "SLOTSRANGE", 0, 1)).toEqual(reply);
      });
    }));
});
