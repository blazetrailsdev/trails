import { CommandError } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";
import { Authentication } from "../lint/authentication.js";

describe.runIf(process.env.REDIS_URL)("TestConnectionHandling", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  // BLOCKED: port-redis-client-and-rebase-redis-on-it
  it.skip("id", async () => {
    let name: unknown[] | null = null;
    const commands = {
      client: (subcommand: string, ...args: unknown[]) => {
        if (subcommand.toUpperCase() === "SETNAME") name = [subcommand, ...args];
        return "+OK";
      },
      ping: () => "+PONG",
    };

    await t.redisMock(commands, { id: "client-name" }, async (redis) => {
      expect(await redis.ping()).toBe("PONG");
    });

    expect(name).toEqual(["SETNAME", "client-name"]);
  });

  it("ping", async () => {
    expect(await r().ping()).toBe("PONG");
  });

  it("select", async () => {
    await r().set("foo", "bar");

    await r().select(14);
    expect(await r().get("foo")).toBeNull();

    r()._client.close();

    expect(await r().get("foo")).toBe("bar");
  });

  it("quit", async () => {
    await r().quit();

    expect(!r()._client.isConnected()).toBeTruthy();
  });

  it("close", async () => {
    let quit = 0;

    const commands = {
      quit: () => {
        quit += 1;
        return "+OK";
      },
    };

    await t.redisMock(commands, async (redis) => {
      expect(quit).toBe(0);

      await redis.quit();

      expect(quit).toBe(1);

      await redis.ping();

      redis.close();

      expect(quit).toBe(1);

      expect(!redis.isConnected()).toBeTruthy();
    });
  });

  it("disconnect", async () => {
    let quit = 0;

    const commands = {
      quit: () => {
        quit += 1;
        return "+OK";
      },
    };

    await t.redisMock(commands, async (redis) => {
      expect(quit).toBe(0);

      await redis.quit();

      expect(quit).toBe(1);

      await redis.ping();

      redis.disconnectBang();

      expect(quit).toBe(1);

      expect(!redis.isConnected()).toBeTruthy();
    });
  });

  it("shutdown", async () => {
    const commands = {
      shutdown: () => "exit",
    };

    await t.redisMock(commands, async (redis) => {
      expect(await redis.shutdown()).toBeNull();
    });
  });

  it("shutdown with options", async () => {
    let received: unknown[] | null = null;
    const commands = {
      shutdown: (...args: unknown[]) => {
        received = args;
        return "exit";
      },
    };

    await t.redisMock(commands, async (redis) => {
      expect(await redis.shutdown({ save: false, now: true, force: true })).toBeNull();
    });
    expect(received).toEqual(["NOSAVE", "NOW", "FORCE"]);

    await t.redisMock(commands, async (redis) => {
      expect(await redis.shutdown({ save: true })).toBeNull();
    });
    expect(received).toEqual(["SAVE"]);
  });

  it("shutdown with abort", async () => {
    let received: unknown[] | null = null;
    const commands = {
      shutdown: (...args: unknown[]) => {
        received = args;
        return "+OK\r\n";
      },
      ping: () => "+PONG\r\n",
    };

    await t.redisMock(commands, async (redis) => {
      expect(await redis.shutdown({ abort: true })).toBe("OK");
      expect(await redis.ping()).toBe("PONG");
    });
    expect(received).toEqual(["ABORT"]);
  });

  it("shutdown with error", async () => {
    let connections = 0;
    const commands = {
      select: () => {
        connections += 1;
        return "+OK\r\n";
      },
      connections: () => `:${connections}\r\n`,
      shutdown: () => "-ERR could not shutdown\r\n",
    };

    await t.redisMock(commands, async (redis) => {
      const before = await redis.call("connections");

      await expect(redis.shutdown()).rejects.toThrow(CommandError);

      expect(await redis.call("connections")).toBe(before);
    });
  });

  it("slaveof", async () => {
    await t.redisMock(
      { slaveof: (host: unknown, port: unknown) => `+SLAVEOF ${host} ${port}` },
      async (redis) => {
        expect(await redis.slaveof("somehost", 6381)).toBe("SLAVEOF somehost 6381");
      },
    );
  });

  it("bgrewriteaof", async () => {
    await t.redisMock({ bgrewriteaof: () => "+BGREWRITEAOF" }, async (redis) => {
      expect(await redis.bgrewriteaof()).toBe("BGREWRITEAOF");
    });
  });

  it("config get", async () => {
    expect(((await r().config("get", "*")) as Record<string, unknown>)["timeout"]).not.toBeNull();

    const config = (await r().config("get", "timeout")) as Record<string, unknown>;
    expect(Object.keys(config)).toEqual(["timeout"]);
    expect(Object.values(config).filter((v) => v != null).length !== 0).toBeTruthy();
  });

  it("config set", async () => {
    try {
      expect(await r().config("set", "timeout", 200)).toBe("OK");
      expect(((await r().config("get", "*")) as Record<string, unknown>)["timeout"]).toBe("200");

      expect(await r().config("set", "timeout", 100)).toBe("OK");
      expect(((await r().config("get", "*")) as Record<string, unknown>)["timeout"]).toBe("100");
    } finally {
      await r().config("set", "timeout", 300);
    }
  });

  Authentication(t);
});
