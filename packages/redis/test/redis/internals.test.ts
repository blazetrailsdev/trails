import { createServer } from "node:net";
import {
  CannotConnectError,
  ConnectionError,
  ReadOnlyError,
  Redis,
  TimeoutError,
  type RedisOptions,
} from "@blazetrails/redis";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client, OPTIONS } from "../helper.js";
import { RedisMock, type Reply, type Session } from "../support/redis-mock.js";

const PAYLOAD_SIZE = 128 * 1024;

describe.runIf(process.env.REDIS_URL)("TestInternals", () => {
  const t = new Client();
  const r = () => t.r;
  const opened: Redis[] = [];
  const build = (options: RedisOptions) => {
    const redis = new Redis(options);
    opened.push(redis);
    return redis;
  };

  beforeEach((context) => t.setup(context));
  afterEach(async () => {
    for (const redis of opened.splice(0)) redis.close();
    await t.teardown();
  });

  it("time", async () => {
    const rv = await r().time();

    const redisUsec = rv[0] * 1_000_000 + rv[1];
    const rubyUsec = Date.now() * 1000;

    expect(Math.abs(rubyUsec - redisUsec) < 500_000).toBeTruthy();
  });

  it("connection timeout", async () => {
    const opts = { ...OPTIONS, host: "10.255.255.254", connectTimeout: 0.1, timeout: 5.0 };
    const startTime = Date.now();
    await expect(build(opts).ping()).rejects.toThrow(CannotConnectError);
    expect((Date.now() - startTime) / 1000 <= opts.timeout).toBeTruthy();
  });

  it("missing socket", async () => {
    const opts = { path: "/missing.sock" };
    await expect(build(opts).ping()).rejects.toThrow(CannotConnectError);
  });

  function closeOnPing(
    seq: number[],
    options: RedisOptions,
    block: (redis: Redis) => unknown,
  ): Promise<unknown> {
    let request = 0;

    const command = (): Reply => {
      const idx = request;
      request += 1;

      return seq.includes(idx) ? null : `+${idx}`;
    };

    return t.redisMock({ ping: command }, { timeout: 0.1, ...options }, block);
  }

  it("retry by default", async () => {
    await closeOnPing([0], {}, async (redis) => {
      expect(await redis.ping()).toBe("1");
    });
  });

  it("dont retry when wrapped in without reconnect", async () => {
    await closeOnPing([0], {}, async (redis) => {
      await expect(redis.withoutReconnect(() => redis.ping())).rejects.toThrow(ConnectionError);
    });
  });

  it("retry only once when read raises econnreset", async () => {
    await closeOnPing([0, 1], {}, async (redis) => {
      await expect(redis.ping()).rejects.toThrow(ConnectionError);

      expect(!redis._client.isConnected()).toBeTruthy();
    });
  });

  it("retry with custom reconnect attempts", async () => {
    await closeOnPing([0, 1], { reconnectAttempts: 2 }, async (redis) => {
      expect(await redis.ping()).toBe("2");
    });
  });

  it("retry with custom reconnect attempts can still fail", async () => {
    await closeOnPing([0, 1, 2], { reconnectAttempts: 2 }, async (redis) => {
      await expect(redis.ping()).rejects.toThrow(ConnectionError);

      expect(!redis._client.isConnected()).toBeTruthy();
    });
  });

  it("retry with custom reconnect attempts and exponential backoff", async () => {
    await closeOnPing([0, 1, 2], { reconnectAttempts: [0.01, 0.02, 0.04] }, async (redis) => {
      const sleep = vi.spyOn(redis._client.config, "sleep").mockResolvedValue(0);

      expect(await redis.ping()).toBe("3");
      expect(sleep).toHaveBeenNthCalledWith(1, 0.01);
      expect(sleep).toHaveBeenNthCalledWith(2, 0.02);
      expect(sleep).toHaveBeenNthCalledWith(3, 0.04);
    });
  });

  it("retry pipeline first command", async () => {
    await closeOnPing([0], {}, async (redis) => {
      const results = await redis.pipelined((pipeline) => {
        pipeline.ping();
      });
      expect(results).toEqual(["1"]);
    });
  });

  async function readCommand(session: Session): Promise<string[] | null> {
    const line = await session.gets();
    if (line == null) return null;
    const argv: string[] = [];
    for (let i = parseInt(line.slice(1), 10); i > 0; i--) {
      const bytes = parseInt((await session.gets())!.slice(1), 10);
      if (bytes === PAYLOAD_SIZE) return ["payload"];
      argv.push((await session.read(bytes))!);
      await session.read(2);
    }
    return argv;
  }

  function closeOnConnection(seq: number[], block: (redis: Redis) => unknown): Promise<unknown> {
    let connections = 0;

    const handler = async (session: Session) => {
      const n = connections;
      connections += 1;

      let command: string[] | null;
      while ((command = await readCommand(session)) != null && command[0] !== "payload") {
        session.write("+OK\r\n");
      }
      if (command == null || seq.includes(n)) return;
      await session.read(PAYLOAD_SIZE + 2);
      session.write(`+${n}\r\n`);
      await session.gets();
    };

    return t.redisMockWithHandler(handler, block);
  }

  it("retry on write error by default", async () => {
    await closeOnConnection([0], async (redis) => {
      expect(await redis._client.callV(["x".repeat(PAYLOAD_SIZE)])).toBe("1");
    });
  });

  it("dont retry on write error when wrapped in without reconnect", async () => {
    await closeOnConnection([0], async (redis) => {
      await expect(
        redis.withoutReconnect(() => redis._client.callV(["x".repeat(PAYLOAD_SIZE)])),
      ).rejects.toThrow(ConnectionError);
    });
  });

  it("connecting to unix domain socket", async () => {
    await build({ ...OPTIONS, path: fetch(process.env, "REDIS_SOCKET_PATH") }).ping();
  });

  function resp3Server(replies: Record<string, string>) {
    return async (session: Session) => {
      const all: Record<string, string> = { HELLO: "%1\r\n$5\r\nproto\r\n:3\r\n", ...replies };
      let command: string[] | null;
      while ((command = await readCommand(session)) != null) {
        session.write(all[command[0].toUpperCase()] ?? "+OK\r\n");
      }
    };
  }

  it("bubble timeout without retrying", async () => {
    await RedisMock.startWithHandler(resp3Server({ PING: "" }), {}, async (port) => {
      const redis = build({ port, timeout: 0.1, reconnectAttempts: 0 });

      await expect(redis.ping()).rejects.toThrow(TimeoutError);
    });
  });

  it("client options", () => {
    const redis = build({ ...OPTIONS, host: "host", port: 1234, db: 1 });

    expect(redis._client.host).toBe("host");
    expect(redis._client.port).toBe(1234);
    expect(redis._client.db).toBe(1);
  });

  it("resolves localhost", async () => {
    await build({ ...OPTIONS, host: "localhost" }).ping();
  });

  function afFamilySupported(host: string): Promise<boolean> {
    return new Promise((resolve) => {
      const s = createServer();
      s.once("error", () => resolve(false));
      s.listen(0, host, () => s.close(() => resolve(true)));
    });
  }

  async function afTest(host: string): Promise<unknown> {
    if (!(await afFamilySupported(host))) t.skip!(`${host} is not available`);
    const commands = {
      ping: () => "+pong",
    };

    return t.redisMock(commands, { host }, (redis) => redis.ping());
  }

  it("connect ipv4", async () => {
    await afTest("127.0.0.1");
  });

  it("connect ipv6", async () => {
    await afTest("::1");
  });

  it("can be duped to create a new connection", async () => {
    const r2 = r().dup();
    opened.push(r2);
    await r2.ping();

    expect(await r2.call("CLIENT", "ID")).not.toBe(await r().call("CLIENT", "ID"));
  });

  it("reconnect on readonly errors", async () => {
    const handler = resp3Server({
      PING: "+PONG\r\n",
      SET: "-READONLY You can't write against a read only replica.\r\n",
    });

    await RedisMock.startWithHandler(handler, {}, async (port) => {
      const redis = build({ host: "127.0.0.1", port, timeout: 2, reconnectAttempts: 0 });
      expect(await redis.ping()).toBe("PONG");

      await expect(redis.set("foo", "bar")).rejects.toThrow(ReadOnlyError);

      expect(redis.isConnected()).toBeFalsy();
    });
  });
});
