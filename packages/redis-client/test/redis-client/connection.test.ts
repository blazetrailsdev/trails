import {
  CannotConnectError,
  CircuitBreaker,
  type ConfigOptions,
  ConnectionError,
  DeadlineExceededError,
  MasterDownError,
  NoScriptError,
  OutOfMemoryError,
  ProtocolError,
  ReadOnlyError,
  ReadTimeoutError,
  RedisClient,
  RESP3,
  RubyConnection,
  TimeoutError,
  WriteTimeoutError,
} from "@blazetrails/redis-client";
import { fetch } from "@blazetrails/ruby-compat/hash";
import type { Socket } from "@blazetrails/ruby-compat/socket";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { createSecureContext, TLSSocket } from "node:tls";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ClientTest,
  DEFAULT_TIMEOUT,
  simulateNetworkErrors,
  sslConfig,
  tcpConfig,
  travel,
  unixConfig,
  assertRaises,
} from "../support/client-test-helper.js";
import { CERTS_PATH } from "../support/servers.js";
import { TCPServer } from "../support/tcp-server.js";
import { Toxiproxy } from "../support/toxiproxy.js";

type ErrorClass = new (...args: never[]) => Error;

async function assertTimeout(
  error: ErrorClass,
  block: () => Promise<unknown>,
  fasterThan = DEFAULT_TIMEOUT + 0.2,
): Promise<void> {
  const start = RedisClient.now();
  await expect(block()).rejects.toThrow(error);
  expect(RedisClient.now() - start).toBeLessThan(fasterThan);
}

function ConnectionTests(t: ClientTest<RedisClient>): void {
  const newClient = (overrides: ConfigOptions = {}): RedisClient => t.newClient(overrides);

  it("connection working", async () => {
    expect(await t.redis.call("PING")).toBe("PONG");
  });

  it("connected?", async () => {
    const client = newClient();
    expect(await client.isConnected()).toBeFalsy();

    await client.call("PING");
    expect(await t.redis.isConnected()).toBeTruthy();

    t.redis.close();
    expect(await t.redis.isConnected()).toBeFalsy();

    await t.redis.call("PING");
    t.redis._rawConnection!.close();
    expect(await t.redis.isConnected()).toBeFalsy();
  });

  it("connect failure", async () => {
    const client = newClient({ host: "example.com" });
    const error = await assertRaises([ConnectionError], {}, () => client.call("PING"));

    expect(error.message).toMatch(/ \(rediss?:\/\/example.com:.*\)$/);
  });

  it("redis down after connect", async () => {
    await t.redis.call("PING");
    await Toxiproxy.get(/redis/).down(async () => {
      const error = await assertRaises([ConnectionError], {}, () => t.redis.call("PING"));

      expect(error.message).toMatch(/ \(rediss?:\/\/127.0.0.1:.*\)$/);
    });
  });

  it("redis down before connect", async () => {
    t.redis.close();
    await Toxiproxy.get(/redis/).down(async () => {
      const error = await assertRaises([ConnectionError], {}, () => t.redis.call("PING"));

      expect(error.message).toMatch(/ \(rediss?:\/\/127.0.0.1:.*\)$/);
    });
  });

  it("tcp connect upstream timeout", async () => {
    t.redis.close();
    await Toxiproxy.get(/redis/)
      .upstream("timeout", { timeout: 2_000 })
      .apply(() => assertTimeout(ConnectionError, () => t.redis.call("PING")));
  });

  it("tcp connect downstream timeout", async () => {
    t.redis.close();
    await Toxiproxy.get(/redis/)
      .upstream("timeout", { timeout: 2_000 })
      .apply(() => assertTimeout(ConnectionError, () => t.redis.call("PING")));
  });

  it("tcp upstream timeout", async () => {
    await t.redis.call("PING");
    await Toxiproxy.get(/redis/)
      .upstream("timeout", { timeout: 2_000 })
      .apply(() => assertTimeout(TimeoutError, () => t.redis.call("PING")));
  });

  it("tcp upstream latency", async () => {
    await t.redis.call("PING");
    await Toxiproxy.get(/redis/)
      .upstream("latency", { latency: 2_000 })
      .apply(() => assertTimeout(TimeoutError, () => t.redis.call("PING")));
  });

  it("tcp downstream timeout", async () => {
    await t.redis.call("PING");
    await Toxiproxy.get(/redis/)
      .downstream("timeout", { timeout: 2_000 })
      .apply(() => assertTimeout(TimeoutError, () => t.redis.call("PING")));
  });

  it("deadline", async () => {
    await t.redis.call("PING");
    t.redis.timeout = 5;
    await Toxiproxy.get(/redis/)
      .downstream("latency", { latency: 2_000 })
      .apply(() =>
        t.redis.with({ deadline: 0.1 }, () =>
          assertTimeout(DeadlineExceededError, () => t.redis.call("PING")),
        ),
      );
  });

  it("nested deadline cannot extend the outer one", async () => {
    await t.redis.call("PING");
    t.redis.timeout = 5;
    const start = RedisClient.now();
    await t.redis.with({ deadline: 0.1 }, () =>
      t.redis.with({ deadline: 5 }, async () => {
        await expect(t.redis.call("BLPOP", "nested-deadline-list", "1")).rejects.toThrow(
          DeadlineExceededError,
        );
      }),
    );
    expect(RedisClient.now() - start).toBeLessThan(0.5);
  });

  it("nested shorter deadline applies then restores the outer one", async () => {
    await t.redis.call("PING");
    t.redis.timeout = 5;
    await t.redis.with({ deadline: 5 }, async () => {
      await t.redis.with({ deadline: 0.1 }, async () => {
        await expect(t.redis.call("BLPOP", "nested-deadline-list", "1")).rejects.toThrow(
          DeadlineExceededError,
        );
      });
      expect(await t.redis.call("BLPOP", "nested-deadline-list", "0.2")).toBeNull();
    });
  });

  it("deadline error includes the server url", async () => {
    await t.redis.call("PING");
    t.redis.timeout = 5;
    await t.redis.with({ deadline: 0.1 }, async () => {
      const error = await assertRaises([DeadlineExceededError], {}, () =>
        t.redis.call("BLPOP", "deadline-list", "1"),
      );
      expect(error.message).toContain(t.redis.config.serverUrl);
    });
  });

  it("deadline with nil read timeout", async () => {
    await t.redis.call("PING");
    t.redis.readTimeout = null;
    await t.redis.with({ deadline: 0.1 }, async () => {
      await expect(t.redis.call("BLPOP", "deadline-list", "1")).rejects.toThrow(
        DeadlineExceededError,
      );
    });
  });

  it("expired deadline does not send the command", async () => {
    await t.redis.call("DEL", "deadline-counter");
    const clientId = await t.redis.call("CLIENT", "ID");

    await t.redis.with({ deadline: 0 }, async () => {
      await expect(t.redis.call("INCR", "deadline-counter")).rejects.toThrow(DeadlineExceededError);
      await expect(
        t.redis.pipelined((pipeline) => pipeline.call("INCR", "deadline-counter")),
      ).rejects.toThrow(DeadlineExceededError);
    });

    expect(await t.redis.call("GET", "deadline-counter")).toBeNull();
    expect(await t.redis.call("CLIENT", "ID")).toBe(clientId);
  });

  it("expired deadline while connecting", async () => {
    const client = newClient({ id: "deadline-prelude" });
    await client.with({ deadline: 0 }, async () => {
      await expect(client.call("PING")).rejects.toThrow(DeadlineExceededError);
    });

    expect(await client.call("CLIENT", "GETNAME")).toBe("deadline-prelude");
  });

  it("deadline aborts the server side blocking command", async () => {
    await t.redis.call("DEL", "deadline-queue");
    const client = newClient({ timeout: 5 });
    const clientId = await client.call("CLIENT", "ID");
    await client.with({ deadline: 0.1 }, async () => {
      await expect(client.call("BLPOP", "deadline-queue", 1)).rejects.toThrow(
        DeadlineExceededError,
      );
    });

    const waitUntil = RedisClient.now() + 0.5;
    while (
      (await t.redis.call("CLIENT", "LIST", "ID", clientId)) !== "" &&
      RedisClient.now() <= waitUntil
    ) {
      await sleep(10);
    }
    expect(await t.redis.call("CLIENT", "LIST", "ID", clientId)).toBe("");

    await t.redis.call("LPUSH", "deadline-queue", "job");
    expect(await t.redis.call("LRANGE", "deadline-queue", 0, -1)).toEqual(["job"]);
  });

  it("deadline refuses blocking calls that cannot fit", async () => {
    await t.redis.call("DEL", "deadline-queue");
    const clientId = await t.redis.call("CLIENT", "ID");
    await t.redis.with({ deadline: 0.5 }, async () => {
      for (const timeout of [1, 0, false] as const) {
        const error = await assertRaises([DeadlineExceededError], {}, () =>
          t.redis.blockingCall(timeout, "BLPOP", "deadline-queue", timeout || 0),
        );
        expect(error.message).toContain("blocking timeout");
      }

      await expect(
        t.redis.pipelined((pipeline) => {
          pipeline.blockingCall(0.3, "BLPOP", "deadline-queue", 0.3);
          pipeline.blockingCall(0.3, "BLPOP", "deadline-queue", 0.3);
        }),
      ).rejects.toThrow(DeadlineExceededError);

      expect(await t.redis.blockingCall(0.1, "BLPOP", "deadline-queue", 0.1)).toBeNull();
    });
    expect(await t.redis.call("CLIENT", "ID")).toBe(clientId);
  });

  it("deadline while reading a pipeline", async () => {
    await t.redis.call("PING");
    t.redis.timeout = 5;
    await Toxiproxy.get(/redis/)
      .downstream("latency", { latency: 2_000 })
      .apply(() =>
        t.redis.with({ deadline: 0.2 }, () =>
          assertTimeout(DeadlineExceededError, () =>
            t.redis.pipelined((pipeline) => {
              pipeline.call("SET", "deadline-pipeline", "1");
              pipeline.call("GET", "deadline-pipeline");
            }),
          ),
        ),
      );
    expect(await t.redis.call("GET", "deadline-pipeline")).toBe("1");
  });

  it("deadline while reading a transaction", async () => {
    await t.redis.call("PING");
    t.redis.timeout = 5;
    await Toxiproxy.get(/redis/)
      .downstream("latency", { latency: 2_000 })
      .apply(() =>
        t.redis.with({ deadline: 0.2 }, () =>
          assertTimeout(DeadlineExceededError, () =>
            t.redis.multi((transaction) => transaction.call("SET", "deadline-multi", "1")),
          ),
        ),
      );
    expect(await t.redis.call("GET", "deadline-multi")).toBe("1");
  });

  it("tcp downstream latency", async () => {
    await t.redis.call("PING");
    await Toxiproxy.get(/redis/)
      .downstream("latency", { latency: 2_000 })
      .apply(() => assertTimeout(TimeoutError, () => t.redis.call("PING")));
  });

  it("zero read timeout does not wait", async () => {
    await t.redis.call("PING");
    t.redis.readTimeout = 0;
    await expect(t.redis.call("BLPOP", "zero-timeout-list", "1")).rejects.toThrow(ReadTimeoutError);
  });

  it("nil read timeout waits", async () => {
    await t.redis.call("PING");
    t.redis.readTimeout = null;
    expect(await t.redis.call("BLPOP", "nil-timeout-list", "0.1")).toBeNull();
  });

  it("reconnect on next try", async () => {
    const value = "a".repeat(75);
    await t.redis.call("SET", "foo", value);
    await Toxiproxy.get(/redis/)
      .downstream("limit_data", { bytes: 120 })
      .apply(async () => {
        expect(await t.redis.call("GET", "foo")).toBe(value);
        await expect(t.redis.call("GET", "foo")).rejects.toThrow(ConnectionError);
      });
    expect(await t.redis.isConnected()).toBeFalsy();
    expect(await t.redis.call("GET", "foo")).toBe(value);
  });

  it("reconnect attempts disabled", async () => {
    const client = newClient({ reconnectAttempts: false });
    await simulateNetworkErrors(client, ["PING"], async () => {
      await expect(client.call("PING")).rejects.toThrow(ConnectionError);
    });
  });

  it("reconnect attempts enabled", async () => {
    const client = newClient({ reconnectAttempts: 1 });
    await simulateNetworkErrors(client, ["PING"], async () => {
      expect(await client.call("PING")).toBe("PONG");
    });
  });

  it("reconnect attempts enabled pipelines", async () => {
    const client = newClient({ reconnectAttempts: 1 });
    await simulateNetworkErrors(client, ["PING"], async () => {
      expect(await client.pipelined((p) => p.call("PING"))).toEqual(["PONG"]);
    });
  });

  it("reconnect attempts enabled transactions", async () => {
    const client = newClient({ reconnectAttempts: 1 });
    await simulateNetworkErrors(client, ["PING"], async () => {
      expect(await client.multi((p) => p.call("PING"))).toEqual(["PONG"]);
    });
  });

  it("reconnect attempts enabled watching transactions", async () => {
    const client = newClient({ reconnectAttempts: 1 });
    await simulateNetworkErrors(client, ["PING"], async () => {
      await expect(client.multi({ watch: ["foo"] }, (p) => p.call("PING"))).rejects.toThrow(
        ConnectionError,
      );
    });
  });

  it("reconnect attempts enabled inside watching transactions", async () => {
    const client = newClient({ reconnectAttempts: 1 });
    await simulateNetworkErrors(client, ["GET"], async () => {
      await expect(
        client.multi({ watch: ["foo"] }, async (transaction) => {
          await expect(client.call("GET", "foo")).rejects.toThrow(ConnectionError);
          transaction.call("SET", "foo", "2");
        }),
      ).rejects.toThrow(ConnectionError);
    });
  });

  it("reconnect with non idempotent commands", async () => {
    const client = newClient({ reconnectAttempts: 1 });

    await simulateNetworkErrors(client, ["INCR"], async () => {
      expect(await client.call("INCR", "counter")).toBe(2);
    });
    expect(await client.call("GET", "counter")).toBe("2");
  });

  it("reconnect with call once", async () => {
    const client = newClient({ reconnectAttempts: 1 });

    await simulateNetworkErrors(client, ["INCR"], async () => {
      await expect(client.callOnce("INCR", "counter")).rejects.toThrow(ConnectionError);
    });
    expect(await client.call("GET", "counter")).toBe("1");
  });

  it("reconnect reuse", async () => {
    for (let i = 0; i < 5; i++) {
      t.redis.close();
      expect(await t.redis.call("PING")).toBe("PONG");
    }
  });

  it("reconnect config change", async () => {
    expect(await t.redis.call("PING")).toBe("PONG");
    t.redis.close();
    t.redis._config = RedisClient.config({ ...tcpConfig(), port: 1 });
    await expect(t.redis.call("PING")).rejects.toThrow(CannotConnectError);
  });

  it("circuit breaker", async () => {
    const circuitBreaker = new CircuitBreaker({
      errorThreshold: 3,
      successThreshold: 2,
      errorTimeout: 1,
    });
    t.redis = newClient({ circuitBreaker });

    expect(await t.redis.call("PING")).toBe("PONG");
    await Toxiproxy.get(/redis/).down(async () => {
      for (let i = 0; i < circuitBreaker.errorThreshold; i++) {
        await expect(t.redis.call("PING")).rejects.toThrow(ConnectionError);
      }
    });

    expect(await newClient().call("PING")).toBe("PONG");

    await expect(t.redis.call("PING")).rejects.toThrow(CircuitBreaker.OpenCircuitError);

    await expect(t.redis.config.newClient().call("PING")).rejects.toThrow(
      CircuitBreaker.OpenCircuitError,
    );

    await travel(circuitBreaker.errorTimeout, async () => {
      expect(await t.redis.call("PING")).toBe("PONG");
    });
  });

  it("circuit breaker initial connection exception", async () => {
    const circuitBreaker = new CircuitBreaker({
      errorThreshold: 1,
      successThreshold: 1,
      errorTimeout: 1,
    });
    t.redis = newClient({ circuitBreaker, reconnectAttempts: 2 });

    await Toxiproxy.get(/redis/).down(async () => {
      const error = await assertRaises([CannotConnectError], {}, () => t.redis.call("PING"));
      expect(error).not.toBeInstanceOf(CircuitBreaker.OpenCircuitError);
    });
  });

  it("killed connection", async () => {
    const client = newClient({ reconnectAttempts: 1, id: "background" });

    const thread = new Thread(() => client.blockingCall(false, "BLPOP", "list", 0));
    await thread.join(0.1);
    expect(thread.isAlive()).toBeTruthy();

    const secondClient = newClient();

    const list: string = await secondClient.call("CLIENT", "LIST");
    const id = /^id=(\d+)/.exec(list.split("\n").find((l) => l.includes("name=background"))!)![1];
    expect(await secondClient.call("CLIENT", "KILL", "ID", id)).toBe(1);
    await secondClient.call("LPUSH", "list", "hello");
    expect(await thread.value()).toEqual(["list", "hello"]);
  });

  it("oom errors", async () => {
    const configClient = newClient();
    const oldMaxMemory = fetch(await configClient.call("config", "get", "maxmemory"), "maxmemory");
    try {
      await configClient.call("config", "set", "maxmemory", "1");
      const client = newClient();
      await expect(client.call("SET", "foo", "a".repeat(1000))).rejects.toThrow(OutOfMemoryError);

      await expect(
        client.call("EVAL", `redis.call('SET', 'foo', '${"a".repeat(1000)}')`, 0),
      ).rejects.toThrow(OutOfMemoryError);
    } finally {
      await configClient.call("config", "set", "maxmemory", oldMaxMemory);
    }
  });

  it("script errors", async () => {
    const error = await assertRaises([NoScriptError], {}, () =>
      t.redis.call("EVALSHA", "invalid", 0),
    );
    expect(error.code).toBe("NOSCRIPT");
  });

  it("idle timeout", async () => {
    const client = newClient({ idleTimeout: 5 });
    const id = await client.call("CLIENT", "ID");
    expect(await t.redis.call("CLIENT", "KILL", "ID", id)).toBe(1);

    await travel((client.idleTimeout as number) + 1, async () => {
      expect(await client.call("PING")).toBe("PONG");
    });
  });

  it("no idle timeout", async () => {
    const client = newClient({ idleTimeout: 5 });
    const id = await client.call("CLIENT", "ID");
    expect(await t.redis.call("CLIENT", "KILL", "ID", id)).toBe(1);

    await expect(client.call("PING")).rejects.toThrow(ConnectionError);
  });
}

type Command = [name: string, ...args: string[]];

function replying(reply: (command: Command) => string): (session: Socket) => Promise<void> {
  return async (session) => {
    const io = new RubyConnection.BufferedIO(session, { readTimeout: 1, writeTimeout: 1 });
    let command: Command;
    while ((command = (await RESP3.load(io)) as Command)) session.write(reply(command));
    session.close();
  };
}

describe("RedisClient", () => {
  describe("TCPConnectionTest", () => {
    const t = new ClientTest((overrides) => new RedisClient({ ...tcpConfig(), ...overrides }));
    const newClient = t.newClient;
    let tcpServer: TCPServer | undefined;

    beforeEach(() => t.setup());

    afterEach(async () => {
      await t.teardown();
      await tcpServer?.close();
      tcpServer = undefined;
    });

    ConnectionTests(t);

    it("deadline caps the ssl handshake", async () => {
      tcpServer = await TCPServer.open();
      const client = newClient({ ...sslConfig(), port: tcpServer.port, connectTimeout: 2 });

      const start = RedisClient.now();
      await client.with({ deadline: 0.2 }, async () => {
        await expect(client.call("PING")).rejects.toThrow(DeadlineExceededError);
      });
      expect(RedisClient.now() - start).toBeLessThan(1);
    });

    it("deadline while writing", async () => {
      tcpServer = await TCPServer.open(undefined, (socket) => {
        socket.once("data", () => {
          socket.pause();
          socket.write("%0\r\n");
        });
      });

      const client = newClient({ port: tcpServer.port, writeTimeout: 5, reconnectAttempts: 0 });
      const start = RedisClient.now();
      await client.with({ deadline: 0.3 }, async () => {
        await expect(client.call("SET", "large", "x".repeat(20_000_000))).rejects.toThrow(
          DeadlineExceededError,
        );
      });
      expect(RedisClient.now() - start).toBeLessThan(1);
    });

    it("deadline skips retries that would overrun it", async () => {
      const closed = await TCPServer.open();
      const { port } = closed;
      await closed.close();
      const client = newClient({ port, reconnectAttempts: [1.0] });

      const start = RedisClient.now();
      await client.with({ deadline: 0.3 }, async () => {
        await expect(client.call("PING")).rejects.toThrow(CannotConnectError);
      });
      expect(RedisClient.now() - start).toBeLessThan(0.5);
    });

    it("connecting to a ssl server", async () => {
      const client = newClient({ ...sslConfig(), ssl: false });
      const error = await assertRaises([CannotConnectError], {}, () => client.call("PING"));

      expect(error.message).toMatch(/ \(rediss?:\/\/.*:.*\)$/);
    });

    it("protocol error", async () => {
      tcpServer = await TCPServer.open(undefined, (socket) => {
        socket.end("invalid");
      });
      const { port } = tcpServer;

      const error = await assertRaises([ProtocolError], {}, () => newClient({ port }).call("PING"));

      expect(error.message).toMatch(new RegExp(` \\(rediss?://127.0.0.1:${port}\\)$`));
    });

    it("boolean replies", async () => {
      tcpServer = await TCPServer.open(
        replying((command) => {
          switch (command[0]) {
            case "HELLO":
              return "_\r\n";
            case "ECHO":
              return command[1];
            default:
              return `-ERR Unknown command ${command[0]}\r\n`;
          }
        }),
      );

      const client = newClient({ port: tcpServer.port });
      expect(await client.call("ECHO", "#t\r\n")).toBe(true);
      expect(await client.call("ECHO", "#f\r\n")).toBe(false);
      expect(await client.call("ECHO", "_\r\n")).toBeNull();
    });

    const refusingSet = (message: string) =>
      replying((command) => {
        switch (command[0]) {
          case "HELLO":
            return "_\r\n";
          case "PING":
            return "+PING\r\n";
          case "SET":
            return `-${message}\r\n`;
          default:
            return `-ERR Unknown command ${command[0]}\r\n`;
        }
      });

    it("reconnect on readonly", async () => {
      tcpServer = await TCPServer.open(
        refusingSet("READONLY You can't write against a read only replica."),
      );
      const { port } = tcpServer;

      const client = newClient({ port });
      await client.call("PING");
      const error = await assertRaises([ReadOnlyError], {}, () => client.call("SET", "foo", "bar"));
      expect(await client.isConnected()).toBeFalsy();
      expect(error.message).toMatch(new RegExp(` \\(rediss?://127.0.0.1:${port}\\)$`));
    });

    it("reconnect on masterdown", async () => {
      tcpServer = await TCPServer.open(
        refusingSet(
          "MASTERDOWN Link with MASTER is down and replica-serve-stale-data is set to 'no'",
        ),
      );

      const client = newClient({ port: tcpServer.port });
      await client.call("PING");
      await expect(client.call("SET", "foo", "bar")).rejects.toThrow(MasterDownError);
      expect(await client.isConnected()).toBeFalsy();
    });
  });

  describe("SSLConnectionTest", () => {
    const t = new ClientTest((overrides) => new RedisClient({ ...sslConfig(), ...overrides }));
    const newClient = t.newClient;

    beforeEach(() => t.setup());
    afterEach(() => t.teardown());

    ConnectionTests(t);

    it("connecting to a raw tcp server", async () => {
      const client = newClient({ ...tcpConfig(), ssl: true });
      await expect(client.call("PING")).rejects.toThrow(CannotConnectError);
    });

    it("write timeout when server stops reading", async () => {
      const secureContext = createSecureContext({
        cert: await readFile(`${CERTS_PATH}/redis.crt`),
        key: await readFile(`${CERTS_PATH}/redis.key`),
      });
      const tcpServer = await TCPServer.open(undefined, (socket) => {
        const session = new TLSSocket(socket, { isServer: true, secureContext });
        session.on("error", () => null);
        session.once("data", () => {
          session.pause();
          session.write("%0\r\n");
        });
      });

      try {
        const client = newClient({
          port: tcpServer.port,
          writeTimeout: 0.5,
          reconnectAttempts: 0,
        });
        const writer = new Thread(() => client.call("SET", "large", "x".repeat(20_000_000)));
        writer.reportOnException = false;

        await expect((async () => await writer.join(5))()).rejects.toThrow(WriteTimeoutError);
      } finally {
        await tcpServer.close();
      }
    });
  });

  describe("UnixConnectionTest", () => {
    const t = new ClientTest((overrides) => new RedisClient({ ...unixConfig(), ...overrides }));

    beforeEach(() => t.setup());
    afterEach(() => t.teardown());

    it("connection working", async () => {
      expect(await t.redis.call("PING")).toBe("PONG");
    });

    it("missing socket", async () => {
      await expect(t.newClient({ path: "/tmp/does-not-exist" }).call("PING")).rejects.toThrow(
        CannotConnectError,
      );
    });
  });
});
