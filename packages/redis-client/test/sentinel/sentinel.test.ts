import {
  type Config,
  ConnectionError,
  DeadlineExceededError,
  FailoverError,
  RedisClient,
  SentinelConfig,
  type SentinelConfigOptions,
} from "@blazetrails/redis-client";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertRaises } from "../support/client-test-helper.js";
import {
  REDIS_REPLICA,
  resetSentinels,
  SENTINEL_NAME,
  SENTINEL_REDIS as REDIS,
  SENTINELS,
} from "../support/servers.js";
import { Toxiproxy } from "../support/toxiproxy.js";

type Hash = Record<string, string>;
type Exchange = [command: string[], response: unknown];
type Overrides = Partial<SentinelConfigOptions>;

class SentinelClientMock {
  closeCount = 0;

  constructor(private readonly responses: Exchange[]) {}

  call(...args: unknown[]): Promise<unknown> {
    const block = typeof args.at(-1) === "function" ? args.pop() : null;
    return this.callV(args, block as null);
  }

  async callV(
    command: unknown[],
    block: ((response: unknown) => unknown) | null = null,
  ): Promise<unknown> {
    const [expectedCommand, response] = this.responses.shift() ?? [];
    if (rbInspect(expectedCommand) === rbInspect(command)) {
      return block ? block(response) : response;
    } else {
      throw new RuntimeError(`Expected ${rbInspect(expectedCommand)}, got: ${rbInspect(command)}`);
    }
  }

  close(): void {
    this.closeCount += 1;
  }
}

class CallVOnlySentinelClientMock extends SentinelClientMock {}
Object.defineProperty(CallVOnlySentinelClientMock.prototype, "call", { value: undefined });

const MASTER_COMMAND = ["SENTINEL", "get-master-addr-by-name", "cache"];
const REPLICAS_COMMAND = ["SENTINEL", "replicas", "cache"];

beforeAll(resetSentinels);
afterAll(resetSentinels);

function sentinelTest(protocol: 2 | 3) {
  const responseHash = (hash: Hash): unknown =>
    protocol === 2 ? Object.entries(hash).flat() : hash;
  const t = {} as { config: SentinelConfig };
  const clients: RedisClient[] = [];

  const newConfig = (kwargs: Overrides = {}): SentinelConfig =>
    RedisClient.sentinel({
      name: SENTINEL_NAME,
      sentinels: SENTINELS.map((sentinel) => ({ host: sentinel.host, port: sentinel.port })),
      timeout: 0.1,
      driver: "ruby",
      ...kwargs,
      protocol,
    });

  const newClient = (from: SentinelConfig = t.config): RedisClient => {
    const client = from.newClient();
    clients.push(client);
    return client;
  };

  const address = (server: { host: string; port: number }) => [server.host, server.port];
  const reply = (server: { host: string; port: number }) => [server.host, String(server.port)];
  const resolved = async (config: SentinelConfig) => {
    await config.resolve();
    return [config.host, config.port];
  };

  const sentinelRefreshCommandMock = (additionalSentinels: unknown[] = []): Exchange => {
    const sentinels = SENTINELS.map((sentinel) =>
      responseHash({ ip: sentinel.host, port: String(sentinel.port) }),
    );

    return [
      ["SENTINEL", "sentinels", "cache"],
      [...sentinels, ...additionalSentinels],
    ];
  };

  const replicas = (server: { host: string; port: number }): Exchange => [
    REPLICAS_COMMAND,
    [responseHash({ ip: server.host, port: String(server.port), flags: "slave" })],
  ];

  const stubSentinelClient = (mock: SentinelClientMock, on: SentinelConfig = t.config): void => {
    vi.spyOn(
      on as unknown as { sentinelClient(): SentinelClientMock },
      "sentinelClient",
    ).mockImplementation(() => mock);
  };

  beforeEach(async () => {
    t.config = newConfig();
    const client = newClient();
    try {
      await client.call("FLUSHDB");
    } catch {
      await resetSentinels();
      await newClient(newConfig()).call("FLUSHDB");
    }
    t.config = newConfig();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const client of clients.splice(0)) client.close();
    await resetSentinels();
  });

  const newSentinelIp = "10.0.0.1";
  const newSentinelPort = 1234;
  const refreshingMock = (): SentinelClientMock =>
    new SentinelClientMock([
      [MASTER_COMMAND, reply(REDIS)],
      sentinelRefreshCommandMock([
        responseHash({ ip: newSentinelIp, port: String(newSentinelPort) }),
      ]),
    ]);

  return Object.assign(t, {
    clients,
    newConfig,
    newClient,
    address,
    reply,
    resolved,
    sentinelRefreshCommandMock,
    replicas,
    stubSentinelClient,
    newSentinelIp,
    newSentinelPort,
    refreshingMock,
  });
}

describe("RedisClient", () => {
  for (const [prefix, protocol] of [
    ["", 3],
    ["RESP2", 2],
  ] as const) {
    describe(`${prefix}SentinelTest`, () => {
      const t = sentinelTest(protocol);
      const {
        clients,
        newConfig,
        newClient,
        address,
        reply,
        resolved,
        sentinelRefreshCommandMock,
        replicas,
        stubSentinelClient,
        newSentinelIp,
        newSentinelPort,
        refreshingMock,
      } = t;

      it("new client", async () => {
        expect(await newClient().call("PING")).toBe("PONG");
      });

      it("url list", async () => {
        const sentinelConfig = newConfig({
          sentinels: SENTINELS.map((s) => `redis://${s.host}:${s.port}`),
        });
        expect(await newClient(sentinelConfig).call("PING")).toBe("PONG");
      });

      it("sentinel config", async () => {
        expect(await resolved(t.config)).toEqual(address(REDIS));
      });

      it("sentinel down", async () => {
        expect(await resolved(t.config)).toEqual(address(REDIS));

        const ports = () => t.config.sentinels.slice(0, SENTINELS.length).map((s) => s.port);
        const originalOrder = SENTINELS.map((s) => s.port);
        expect(ports()).toEqual(originalOrder);
        await Toxiproxy.get(/sentinel_(1|3)/).down(async () => {
          await t.config.reset();
          expect(await resolved(t.config)).toEqual(address(REDIS));
          const expectedOrder = [SENTINELS[1].port, SENTINELS[0].port, SENTINELS[2].port];
          expect(ports()).toEqual(expectedOrder);
        });
      });

      it("sentinel all down", async () => {
        await Toxiproxy.get(/sentinel_\d/).down(async () => {
          await expect(newClient().call("PING")).rejects.toThrow(ConnectionError);
        });
      });

      it("deadline caps slow sentinels", async () => {
        await Toxiproxy.get(/sentinel_\d/)
          .downstream("latency", { latency: 2_000 })
          .apply(async () => {
            const client = newClient();
            const start = RedisClient.now();
            await expect(client.with({ deadline: 0.3 }, () => client.call("PING"))).rejects.toThrow(
              DeadlineExceededError,
            );
            expect(RedisClient.now() - start).toBeLessThan(0.6);
            expect(t.config.isResolved()).toBeFalsy();
          });
      });

      it("deadline skips sentinel delays that would overrun it", async () => {
        await Toxiproxy.get(/sentinel_\d/).down(async () => {
          const client = newClient();
          const start = RedisClient.now();
          const error = await assertRaises([DeadlineExceededError], {}, () =>
            client.with({ deadline: 0.1 }, () => client.call("PING")),
          );
          expect(RedisClient.now() - start).toBeLessThan(SentinelConfig.SENTINEL_DELAY);
          expect(error.cause).toBeInstanceOf(ConnectionError);
        });
      });

      it("check role skips the delay that would overrun the deadline", async () => {
        const start = RedisClient.now();
        await expect(t.config.checkRoleBang("slave", RedisClient.now() + 0.1)).rejects.toThrow(
          FailoverError,
        );
        expect(RedisClient.now() - start).toBeLessThan(SentinelConfig.SENTINEL_DELAY);
      });

      it("unknown master", async () => {
        t.config = newConfig({ name: "does-not-exist" });
        const client = newClient();
        await expect(client.call("PING")).rejects.toThrow(ConnectionError);
      });

      it("unresolved config", async () => {
        const client = newClient();

        vi.spyOn(t.config, "serverUrl", "get").mockImplementation(() => {
          throw ConnectionError.withConfig("this should not be called", t.config);
        });
        vi.spyOn(t.config, "isResolved").mockReturnValue(false);
        vi.spyOn(client, "call").mockImplementation(async () => {
          throw ConnectionError.withConfig("call error", t.config);
        });
        const error = await assertRaises([ConnectionError], {}, () => client.call("PING"));

        expect(error.message).toBe("call error");
      });

      it("master failover not ready", async () => {
        const sentinelClientMock = new SentinelClientMock([
          [MASTER_COMMAND, reply(REDIS_REPLICA)],
          sentinelRefreshCommandMock(),
          [MASTER_COMMAND, reply(REDIS_REPLICA)],
          sentinelRefreshCommandMock(),
          [MASTER_COMMAND, reply(REDIS_REPLICA)],
          sentinelRefreshCommandMock(),
        ]);
        stubSentinelClient(sentinelClientMock);
        const client = newClient();
        await expect(client.call("PING")).rejects.toThrow(FailoverError);
      });

      it("master failover ready", async () => {
        const sentinelClientMock = new SentinelClientMock([
          [MASTER_COMMAND, reply(REDIS)],
          sentinelRefreshCommandMock(),
          [MASTER_COMMAND, reply(REDIS_REPLICA)],
          sentinelRefreshCommandMock(),
        ]);
        const replica = new RedisClient({ host: REDIS_REPLICA.host, port: REDIS_REPLICA.port });
        clients.push(replica);
        try {
          expect(await replica.call("REPLICAOF", "NO", "ONE")).toBe("OK");

          stubSentinelClient(sentinelClientMock);
          const client = newClient();
          expect(await client.call("PING")).toBe("PONG");
          const initialServerKey = await t.config.serverKey;

          await Toxiproxy.get(REDIS.name).down(async () => {
            expect(await client.call("PING")).toBe("PONG");
            expect(await t.config.serverKey).not.toEqual(initialServerKey);
          });
        } finally {
          expect(await replica.call("REPLICAOF", REDIS.host, REDIS.port)).toBe("OK");
        }
      });

      it("no replicas", async () => {
        t.config = newConfig({ role: "replica" });
        const tries = SENTINELS.length * (SentinelConfig.DEFAULT_RECONNECT_ATTEMPTS + 1);
        const sentinelClientMock = new SentinelClientMock(
          Array.from({ length: tries }, (): Exchange => [REPLICAS_COMMAND, []]),
        );
        stubSentinelClient(sentinelClientMock);
        await expect(newClient().call("PING")).rejects.toThrow(ConnectionError);
      });

      it("replica failover not ready", async () => {
        t.config = newConfig({ role: "replica" });
        const sentinelClientMock = new SentinelClientMock([
          replicas(REDIS_REPLICA),
          replicas(REDIS),
          replicas(REDIS),
        ]);
        stubSentinelClient(sentinelClientMock);
        const client = newClient();
        expect(await client.call("PING")).toBe("PONG");

        await Toxiproxy.get(REDIS_REPLICA.name).down(async () => {
          await expect(client.call("PING")).rejects.toThrow(FailoverError);
        });
      });

      it("replica failover ready", async () => {
        t.config = newConfig({ role: "replica" });
        const sentinelClientMock = new SentinelClientMock([
          replicas(REDIS),
          replicas(REDIS_REPLICA),
          replicas(REDIS_REPLICA),
          replicas(REDIS_REPLICA),
        ]);

        stubSentinelClient(sentinelClientMock);
        const client = newClient();
        expect(await client.call("PING")).toBe("PONG");
      });

      it("successful connection refreshes sentinels list", async () => {
        expect(t.config.sentinels.length).toBe(SENTINELS.length);

        const sentinelClientMock = refreshingMock();
        stubSentinelClient(sentinelClientMock);
        const client = newClient();
        expect(await client.call("PING")).toBe("PONG");

        expect(t.config.sentinels.length).toBe(SENTINELS.length + 1);
        const last = t.config.sentinels.at(-1) as Config;
        expect(last.host).toBe(newSentinelIp);
        expect(last.port).toBe(newSentinelPort);
        expect(sentinelClientMock.closeCount).toBe(1);
      });

      it("hide sentinel password", () => {
        const config = newConfig({ sentinelPassword: "PASSWORD" });
        expect(rbInspect(config)).not.toMatch("PASSWORD");
        expect(rbObjAsString(config)).not.toMatch("PASSWORD");
      });

      it("sentinel client without call method", async () => {
        const sentinelClientMock = new CallVOnlySentinelClientMock([
          [MASTER_COMMAND, reply(REDIS)],
          sentinelRefreshCommandMock(),
        ]);
        stubSentinelClient(sentinelClientMock);
        expect(await resolved(t.config)).toEqual(address(REDIS));
      });

      it("config user password from url for redis master replica only", async () => {
        const config = newConfig({ url: "redis://george:hunter2@cache/10", name: null });
        expect(config.password).toBe("hunter2");
        expect(config.username).toBe("george");
        expect(config.db).toBe(10);
        expect(await resolved(config)).toEqual(address(REDIS));

        config.sentinels.forEach((sentinel) => {
          expect(sentinel.password).toBeNull();
        });
      });

      it("config ssl from rediss url", async () => {
        const sentinelClientMock = new SentinelClientMock([
          [MASTER_COMMAND, reply(REDIS)],
          sentinelRefreshCommandMock(),
        ]);

        const config = newConfig({ url: "rediss://george:hunter2@cache/10", name: null });

        stubSentinelClient(sentinelClientMock, config);
        expect(config.password).toBe("hunter2");
        expect(config.username).toBe("george");
        expect(config.db).toBe(10);
        expect(config.isSsl()).toBeTruthy();
        expect(await resolved(config)).toEqual(address(REDIS));

        config.sentinels.forEach((sentinel) => {
          expect(sentinel.password).toBeNull();
          expect(sentinel.isSsl()).toBeFalsy();
        });
      });

      it("explicit ssl option overrides url", () => {
        const sentinelClientMock = new SentinelClientMock([
          [MASTER_COMMAND, reply(REDIS)],
          sentinelRefreshCommandMock(),
        ]);

        const config = newConfig({ ssl: true });

        stubSentinelClient(sentinelClientMock, config);
        expect(config.isSsl()).toBeTruthy();

        config.sentinels.forEach((sentinel) => {
          expect(sentinel.isSsl()).toBeTruthy();
        });
      });

      it("sentinel shared username password", () => {
        const config = newConfig({ sentinelUsername: "alice", sentinelPassword: "superpassword" });

        config.sentinels.forEach((sentinel) => {
          expect(sentinel.username).toBe("alice");
          expect(sentinel.password).toBe("superpassword");
        });
      });

      it("sentinel explicit username password", () => {
        const sentinels = SENTINELS.map(({ host, port }) => ({
          host,
          port,
          username: "alice",
          password: "superpassword",
        }));

        const config = newConfig({ sentinels });
        config.sentinels.forEach((sentinel) => {
          expect(sentinel.username).toBe("alice");
          expect(sentinel.password).toBe("superpassword");
        });
      });

      it("sentinel config from url", () => {
        const sentinels = SENTINELS.map((s) => `redis://alice:superpassword@${s.host}:${s.port}`);

        const config = newConfig({ sentinels });
        expect(config.sentinels.length).toBe(SENTINELS.length);
        config.sentinels.forEach((sentinel) => {
          expect(sentinel.username).toBe("alice");
          expect(sentinel.password).toBe("superpassword");
        });
      });
    });
  }

  describe("SentinelTest", () => {
    const { newConfig, newClient, stubSentinelClient, refreshingMock } = sentinelTest(3);

    it("sentinel refresh password", async () => {
      const config = newConfig({ sentinelPassword: "hunter2" });

      expect(config.sentinels.length).toBe(SENTINELS.length);

      const sentinelClientMock = refreshingMock();

      stubSentinelClient(sentinelClientMock, config);
      const client = newClient(config);
      expect(await client.call("PING")).toBe("PONG");

      expect(config.sentinels.length).toBe(SENTINELS.length + 1);
      config.sentinels.forEach((sentinel) => {
        expect(sentinel.password).not.toBeNull();
      });

      expect(sentinelClientMock.closeCount).toBe(1);
    });
  });

  describe("RESP2SentinelTest", () => {
    // PERMANENT-SKIP: test/sentinel/sentinel_test.rb:434 skips it too: "On RESP2, AUTH require the redis server to have a default password".
    it.skip("sentinel refresh password", () => {});
  });
});
