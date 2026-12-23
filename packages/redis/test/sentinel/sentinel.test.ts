import { createServer, type AddressInfo } from "node:net";
import {
  CannotConnectError,
  CommandError,
  ConnectionError,
  Redis,
  RedisClientError,
  type RedisOptions,
} from "@blazetrails/redis";
import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PROTOCOL, Sentinel } from "../helper.js";
import { RedisMock, type Commands } from "../support/redis-mock.js";

const { MASTER_PORT } = Sentinel;

type RoleClient = Redis & { role(): Promise<unknown[]> };
const MASTER_LOOKUP = [
  ["get-master-addr-by-name", "master1"],
  ["sentinels", "master1"],
];
const PEERS = [
  { ip: "127.0.0.1", port: "26381" },
  { ip: "127.0.0.1", port: "26382" },
];

const rejection = (promise: Promise<unknown>) => promise.then(String, (e) => e);

describe.runIf(process.env.REDIS_URL)("SentinelTest", () => {
  const t = new Sentinel();
  const opened: Redis[] = [];
  const track = (redis: Redis) => (opened.push(redis), redis);
  const build = (options: RedisOptions) =>
    track(new Redis({ role: "master", protocol: PROTOCOL, ...options }));

  beforeEach((context) => t.setup(context));
  afterEach(async () => {
    for (const redis of opened.splice(0)) redis.close();
    await t.teardown();
  });

  const expectedAuth = (username: string | null, password: string) => {
    if (PROTOCOL === 3) return ["auth", username ?? "default", password];
    return username != null ? ["auth", username, password] : ["auth", password];
  };

  const recordingSentinel = (log: string[][], port: number, peers: unknown[] = PEERS) => ({
    auth: (...args: string[]) => {
      log.push(["auth", ...args]);
      return "+OK";
    },
    select: (db: string) => {
      log.push(["select", db]);
      return "-ERR unknown command `select`";
    },
    sentinel: (command: string, ...args: string[]) => {
      log.push([command, ...args]);
      switch (command) {
        case "get-master-addr-by-name":
          return ["127.0.0.1", String(port)];
        case "sentinels":
          return peers;
        default:
          throw new Error(`Unexpected command ${JSON.stringify([command, ...args])}`);
      }
    },
  });

  const recordingMaster = (log: string[][], authLog = log, authReply = "+OK") => ({
    auth: (...args: string[]) => {
      authLog.push(["auth", ...args]);
      return authReply;
    },
    role: () => {
      log.push(["role"]);
      return ["master"];
    },
  });

  const start = (commands: Commands, block: (port: number) => unknown) =>
    RedisMock.start(commands, {}, block);

  it("sentinel master role connection", async () => {
    await t.waitForQuorum();

    const actual = await (t.redis as RoleClient).role();

    expect(actual[0]).toBe("master");
  });

  it("sentinel slave role connection", async () => {
    await t.waitForQuorum();

    const redis = track(t.buildSlaveRoleClient());
    const actual = await (redis as RoleClient).role();

    expect(actual[0]).toBe("slave");
    expect(actual[2]).toBe(Number(MASTER_PORT));
  });

  it("without reconnect", async () => {
    await t.waitForQuorum();

    await t.redis.withoutReconnect(async () => {
      await t.redis.get("key");
    });
  });

  const slaves = (flags: string) => ({
    sentinel: () => [
      { ip: "127.0.0.1", port: "6382", flags },
      { ip: "127.0.0.1", port: "6383", flags: "s_down,slave,disconnected" },
    ],
  });

  it("the client can connect to available slaves", async () => {
    await start(slaves("slave"), async (port) => {
      const redis = track(t.buildSlaveRoleClient({ sentinels: [{ host: "127.0.0.1", port }] }));
      expect(await redis.ping()).toBe("PONG");
    });
  });

  it("the client raises error when there is no available slaves", async () => {
    await start(slaves("s_down,slave,disconnected"), async (port) => {
      const redis = track(t.buildSlaveRoleClient({ sentinels: [{ host: "127.0.0.1", port }] }));
      await expect(redis.ping()).rejects.toThrow(CannotConnectError);
    });
  });

  const failover = async (peers: unknown[], block: (redis: Redis) => Promise<void>) => {
    const commands: Record<"s1" | "s2", string[][]> = { s1: [], s2: [] };
    const nil = (...args: string[]) => (commands.s1.push(args), "$-1");
    await start({ sentinel: nil }, (s1Port) =>
      start(recordingSentinel(commands.s2, Number(MASTER_PORT), peers), (s2Port) => {
        const sentinels = [s1Port, s2Port].map((port) => ({ host: "127.0.0.1", port }));
        return block(build({ url: "redis://master1", sentinels }));
      }),
    );
    return commands;
  };

  it("sentinel failover", async () => {
    const commands = await failover([], async (redis) => {
      expect(await redis.ping()).toBeTruthy();
    });

    expect(commands.s1).toEqual([["get-master-addr-by-name", "master1"]]);
    expect(commands.s2).toEqual(MASTER_LOOKUP);
  });

  it("sentinel failover prioritize healthy sentinel", async () => {
    const commands = await failover(PEERS, async (redis) => {
      expect(await redis.ping()).toBeTruthy();

      await redis.quit();

      expect(await redis.ping()).toBeTruthy();
    });

    expect(commands.s1).toEqual([["get-master-addr-by-name", "master1"]]);
    expect(commands.s2).toEqual(MASTER_LOOKUP);
  });

  const authenticate = async (
    options: RedisOptions,
    block: (redis: Redis) => Promise<void>,
    authReply?: string,
  ) => {
    const commands: Record<"s1" | "m1", string[][]> = { s1: [], m1: [] };
    const authLog = authReply == null ? commands.m1 : commands.s1;
    await start(recordingMaster(commands.m1, authLog, authReply), (masterPort) =>
      start(recordingSentinel(commands.s1, masterPort), (port) =>
        block(build({ sentinels: [{ host: "127.0.0.1", port }], ...options })),
      ),
    );
    return commands;
  };

  it("sentinel with non sentinel options", async () => {
    const commands = await authenticate({ url: "redis://:foo@master1/15" }, async (redis) => {
      expect(await redis.ping()).toBeTruthy();
    });

    expect(commands.s1).toEqual(MASTER_LOOKUP);
    expect(commands.m1).toEqual([expectedAuth(null, "foo"), ["role"]]);
  });

  it("authentication for sentinel", async () => {
    const commands = await authenticate(
      { name: "master1", sentinelPassword: "foo" },
      async (r) => {
        expect(await r.ping()).toBeTruthy();
      },
      "-ERR Client sent AUTH, but no password is set",
    );

    expect(commands.s1).toEqual([expectedAuth(null, "foo"), ...MASTER_LOOKUP]);
    expect(commands.m1).toEqual([["role"]]);
  });

  it("authentication for sentinel and redis", async () => {
    const options = { name: "master1", password: "bar", sentinelPassword: "foo" };
    const commands = await authenticate(options, async (r) => {
      expect(await r.ping()).toBeTruthy();
    });

    expect(commands.s1).toEqual([expectedAuth(null, "foo"), ...MASTER_LOOKUP]);
    expect(commands.m1).toEqual([expectedAuth(null, "bar"), ["role"]]);
  });

  it("authentication with acl", async () => {
    const options = {
      name: "master1",
      username: "alice",
      password: "bar",
      sentinelUsername: "bob",
      sentinelPassword: "foo",
    };
    const commands = await authenticate(options, async (r) => {
      expect(await r.ping()).toBeTruthy();
    });

    expect(commands.s1).toEqual([expectedAuth("bob", "foo"), ...MASTER_LOOKUP]);
    expect(commands.m1).toEqual([expectedAuth("alice", "bar"), ["role"]]);
  });

  it("sentinel role mismatch", async () => {
    const ex: Error = await rejection(
      start({ role: () => ["slave"] }, async (masterPort) => {
        await start(recordingSentinel([], masterPort, PEERS.slice(0, 1)), async (port) => {
          const sentinels = [{ host: "127.0.0.1", port }];
          const redis = build({ url: "redis://master1", sentinels, reconnectAttempts: 0 });

          expect(await redis.ping()).toBeTruthy();
        });
      }),
    );

    await expect(Promise.reject(ex)).rejects.toThrow(CannotConnectError);
    expect(ex.message).toMatch(/Expected to connect to a master, but the server is a replica/);
  });

  it("sentinel retries", async () => {
    const connections: string[] = [];
    const fails = new Map<string, number>();

    const handler = (id: string, port: number) => ({
      sentinel: (command: string) => {
        connections.push(id);

        const failed = fails.get(id) ?? 0;
        if (failed >= 2) return recordingSentinel([], port).sentinel(command);
        fails.set(id, failed + 1);
        return "close";
      },
    });

    const connect = (
      offsets: [number, number],
      reconnectAttempts: number,
      block: (redis: Redis) => Promise<void>,
    ) =>
      start({ role: () => ["master"] }, async (masterPort) => {
        await start(handler("s1", masterPort), async (s1Port) => {
          await start(handler("s2", masterPort), async (s2Port) => {
            const ports = [s1Port + offsets[0], s2Port + offsets[1]];
            const sentinels = ports.map((port) => ({ host: "127.0.0.1", port }));
            await block(build({ url: "redis://master1", sentinels, reconnectAttempts }));
          });
        });
      });

    await connect([0, 0], 1, async (redis) => {
      expect(await redis.ping()).toBeTruthy();
    });

    expect(connections).toEqual(["s1", "s1", "s2", "s2", "s1", "s1"]);
    connections.length = 0;
    fails.clear();
    const ex: Error = await rejection(
      connect([1, 2], 0, async (redis) => {
        expect(await redis.ping()).toBeTruthy();
      }),
    );

    await expect(Promise.reject(ex)).rejects.toThrow(CannotConnectError);
    expect(ex.message).toMatch(/No sentinels available/);
  });

  it("pipelined translates command errors", async () => {
    const incr = () => "-WRONGTYPE Operation against a key holding the wrong kind of value";
    await withSentinelMaster({ incr }, async (redis) => {
      const error: Error = await rejection(redis.pipelined((pipe) => pipe.incr("key")));
      await expect(Promise.reject(error)).rejects.toThrow(CommandError);
      expect(error.message).toMatch(/WRONGTYPE/);
      expect(error.cause).toBeInstanceOf(RedisClientError);
    });
  });

  it("multi translates command errors", async () => {
    const master = {
      incr: () => "-WRONGTYPE Operation against a key holding the wrong kind of value",
      exec: () => "-EXECABORT Transaction discarded because of previous errors.",
    };
    await withSentinelMaster(master, async (redis) => {
      await expect(redis.multi((tx) => tx.incr("key"))).rejects.toThrow(CommandError);
    });
  });

  it("watch translates command errors", async () => {
    const watch = () => "-ERR WATCH inside MULTI is not allowed";
    await withSentinelMaster({ watch }, async (redis) => {
      await expect(redis.watch("key")).rejects.toThrow(CommandError);
    });
  });

  it("pipelined multi and watch translate connection errors", async () => {
    await withSentinelMaster(null, async (redis) => {
      const multi = () => redis.multi((tx) => tx.incr("key"));
      await expect(redis.pipelined((pipe) => pipe.incr("key"))).rejects.toThrow(CannotConnectError);
      await expect(multi()).rejects.toThrow(CannotConnectError);
      await expect(redis.watch("key")).rejects.toThrow(CannotConnectError);
      await expect(redis.watch("key", rbBlock(multi))).rejects.toThrow(CannotConnectError);
    });
  });

  it("watch does not unwatch after a connection error in multi", async () => {
    const commands: string[] = [];
    const record = (name: string, reply: string) => () => {
      commands.push(name);
      return reply;
    };
    const master = {
      watch: record("watch", "+OK"),
      multi: record("multi", "close"),
      unwatch: record("unwatch", "+OK"),
    };
    await withSentinelMaster(master, async (redis) => {
      await expect(
        redis.watch(
          "key",
          rbBlock(() => redis.multi((tx) => tx.incr("key"))),
        ),
      ).rejects.toThrow(ConnectionError);
    });

    expect(commands).toEqual(["watch", "multi"]);
  });

  async function withSentinelMaster(
    masterCommands: Commands | null,
    block: (redis: Redis) => unknown,
  ): Promise<void> {
    const connect = (masterPort: number) =>
      start(recordingSentinel([], masterPort, []), (port) => {
        const sentinels = [{ host: "127.0.0.1", port }];
        return block(build({ url: "redis://master1", sentinels, reconnectAttempts: 0 }));
      });

    if (masterCommands) {
      await start({ role: () => ["master"], ...masterCommands }, connect);
    } else {
      const server = createServer();
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const closedPort = (server.address() as AddressInfo).port;
      await new Promise((resolve) => server.close(resolve));
      await connect(closedPort);
    }
  }
});
