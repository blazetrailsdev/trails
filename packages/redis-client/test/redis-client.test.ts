import {
  type Command,
  CommandError,
  ConnectionError,
  RedisClient,
  RubyConnection,
  UnsupportedServer,
} from "@blazetrails/redis-client";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { b } from "@blazetrails/ruby-compat/string/b";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RedisClientTests } from "./shared/redis-client-tests.js";
import {
  ClientTest,
  DEFAULT_TIMEOUT,
  tcpConfig,
  unixConfig,
  assertRaises,
} from "./support/client-test-helper.js";
import { HOST, REDIS } from "./support/servers.js";

type PipelineArgs = Parameters<RubyConnection["callPipelined"]>;

function fakeDriver(fails: (command: Command) => boolean, message: string): never {
  const superclass = RubyConnection as unknown as new (...args: unknown[]) => {
    callPipelined(...args: PipelineArgs): Promise<unknown[]>;
  };
  return class extends superclass {
    override async callPipelined(...args: PipelineArgs): Promise<unknown[]> {
      const [commands, , , { exception = true } = {}] = args;
      if (exception) throw new RuntimeError("Expected `exception: false`");

      const results = await super.callPipelined(...args);

      commands.forEach((command, index) => {
        if (fails(command)) {
          const error = new CommandError(message);
          error._setCommand(command);
          results[index] = error;
        }
      });

      return results;
    }
  } as never;
}

const isHello = (command: Command): boolean => command.length === 2 && command[0] === "HELLO";

describe("RedisClientTest", () => {
  const t = new ClientTest((overrides) => new RedisClient({ ...tcpConfig(), ...overrides }));
  const newClient = t.newClient;

  beforeEach(() => t.setup());
  afterEach(() => t.teardown());

  RedisClientTests(t);

  it("preselect database", async () => {
    const client = newClient({ db: 5 });
    expect(await client.call("CLIENT", "INFO")).toContain(" db=5 ");
    await client.call("SELECT", 6);
    expect(await client.call("CLIENT", "INFO")).toContain(" db=6 ");
    client.close();
    expect(await client.call("CLIENT", "INFO")).toContain(" db=5 ");
  });

  it("set client id", async () => {
    const client = newClient({ id: "peter" });
    expect(await client.call("CLIENT", "INFO")).toContain(" name=peter ");
    await client.call("CLIENT", "SETNAME", "steven");
    expect(await client.call("CLIENT", "INFO")).toContain(" name=steven ");
    client.close();
    expect(await client.call("CLIENT", "INFO")).toContain(" name=peter ");
  });

  it("encoding", async () => {
    await t.redis.call("SET", "str", "fée");
    let str = await t.redis.call<string>("GET", "str");

    expect(str).toBe("fée");
    expect(str.isWellFormed()).toBeTruthy();

    const bytes = new Uint8Array([0xff, 0]);
    expect(strNew(bytes).isWellFormed()).toBeFalsy();

    await t.redis.call("SET", "str", bytes);
    str = await t.redis.call("GET", "str");

    expect(b(str)).toEqual(bytes);
    expect(strNew(b(str)) === str).toBeTruthy();
  });

  it("dns resolution failure", async () => {
    const client = newClient({ host: "does-not-exist.example.com", timeout: 1.0 });
    const error = await assertRaises([ConnectionError], {}, () => client.call("PING"));

    expect(error.message).toMatch(/ \(redis:\/\/does-not-exist.example.com:.*\)$/);
  });

  it("older server", async () => {
    const fakeRedis5Driver = fakeDriver(
      isHello,
      "ERR unknown command `HELLO`, with args beginning with: `3`",
    );
    const client = newClient({ driver: fakeRedis5Driver });

    const error = await assertRaises([UnsupportedServer], {}, () => client.call("PING"));
    expect(error.message).toContain("redis-client requires Redis 6+ with HELLO command available");
    expect(error.message).toContain("(redis://");
  });

  it("redis 6 server with missing hello command", async () => {
    const fakeRedis6Driver = fakeDriver(isHello, "ERR unknown command 'HELLO'");
    const client = newClient({ driver: fakeRedis6Driver });

    const error = await assertRaises([UnsupportedServer], {}, () => client.call("PING"));
    expect(error.message).toContain("redis-client requires Redis 6+ with HELLO command available");
    expect(error.message).toContain("(redis://");
  });

  it("driver info on server without setinfo", async () => {
    const fakeRedis71Driver = fakeDriver(
      (command) => command[0] === "CLIENT" && command[1] === "SETINFO",
      "ERR Unknown subcommand or wrong number of arguments for 'SETINFO'",
    );

    const client = newClient({ driver: fakeRedis71Driver, driverInfo: "test_v1.0" });

    expect(await client.call("PING")).toBe("PONG");
    expect(await client.isConnected()).toBeTruthy();
  });

  const looping = (i: number): Thread<Promise<void>> =>
    new Thread(async () => {
      try {
        for (;;) {
          expect(await t.redis.call("SET", `key${i}`, i)).toBe("OK");
        }
      } catch (error) {
        if (!(error instanceof RuntimeError)) throw error;
      }
    });

  it("handle async raise", async () => {
    for (let i = 0; i < 10; i++) {
      const thread = looping(i);
      await thread.join(0.01 + Math.random() * 0.19);
      thread.raise("Timeout Error");
      expect((await thread.join()).isAlive()).toBeFalsy();
      expect(await t.redis.call("GET", `key${i}`)).toBe(String(i));
    }
  });

  it("handle async thread kill", async () => {
    for (let i = 0; i < 10; i++) {
      const thread = looping(i);
      await thread.join(0.01 + Math.random() * 0.19);
      thread.kill();
      expect((await thread.join()).isAlive()).toBeFalsy();
      expect(await t.redis.call("GET", `key${i}`)).toBe(String(i));
    }
  });

  it("measure round trip delay", async () => {
    expect(await t.redis.call("SET", "foo", "bar")).toBe("OK");
    expect(await t.redis.measureRoundTripDelay()).toBeTypeOf("number");
    expect(await t.redis.call("SET", "foo", "bar")).toBe("OK");
    t.redis.close();
    expect(await t.redis.measureRoundTripDelay()).toBeTypeOf("number");
  });

  it("server url", () => {
    expect(t.redis.serverUrl).toBe(`redis://${HOST}:${REDIS.port}`);
  });

  it("timeout", () => {
    expect(t.redis.timeout).toBe(DEFAULT_TIMEOUT);
  });

  it("db", () => {
    expect(t.redis.db).toBe(0);
  });

  it("id", () => {
    expect(t.redis.id).toBeNull();
  });

  it("host", () => {
    expect(t.redis.host).toBe(HOST);
  });

  it("port", () => {
    expect(t.redis.port).toBe(REDIS.port);
  });

  it("path", () => {
    const client = new RedisClient({ ...unixConfig() });
    expect(client.path).toBe(REDIS.socketFile);
  });

  it("username", () => {
    const username = "test";
    const client = newClient({ username });
    expect(client.username).toBe(username);
  });

  it("password", () => {
    const password = "test";
    const client = newClient({ password });
    expect(client.password).toBe(password);
  });

  it("gc safety", async () => {
    const client = newClient();
    await client.call("PING");

    const list = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(String);
    await client.call("LPUSH", "list", list);

    for (let i = 0; i < 3; i++) {
      expect((await client.call<string[]>("LRANGE", "list", 0, -1)).reverse()).toEqual(list);
    }
  });
});
