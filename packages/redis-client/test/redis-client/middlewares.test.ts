import {
  type ClientConfig,
  type Command,
  CommandError,
  type ConfigOptions,
  ConnectionError,
  type Error as RedisClientError,
  type MiddlewareBlock,
  type Middlewares,
  ProtocolError,
  RedisClient,
} from "@blazetrails/redis-client";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ClientTest, simulateNetworkErrors, tcpConfig } from "../support/client-test-helper.js";
import { TCPServer } from "../support/tcp-server.js";

type Call = [type: string, status: string, ...rest: unknown[]];

const calls: Call[] = [];

const TestMiddleware = {
  async connect(this: Middlewares, config: ClientConfig, block: MiddlewareBlock<unknown>) {
    try {
      const result = await rbCallSuper(this, TestMiddleware.connect, config, block);
      calls.push(["connect", "success", result, config]);
      return result;
    } catch (error) {
      calls.push(["connect", "error", error, config]);
      throw error;
    }
  },

  async call(
    this: Middlewares,
    command: Command,
    config: ClientConfig,
    block: MiddlewareBlock<unknown>,
  ) {
    try {
      const result = await rbCallSuper(this, TestMiddleware.call, command, config, block);
      calls.push(["call", "success", command, result, config]);
      return result;
    } catch (error) {
      calls.push(["call", "error", command, error, config]);
      throw error;
    }
  },

  async callPipelined(
    this: Middlewares,
    commands: Command[],
    config: ClientConfig,
    block: MiddlewareBlock<unknown>,
  ) {
    try {
      const result = await rbCallSuper(this, TestMiddleware.callPipelined, commands, config, block);
      calls.push(["pipeline", "success", commands, result, config]);
      return result;
    } catch (error) {
      calls.push(["pipeline", "error", commands, error, config]);
      throw error;
    }
  },
};

const DummyMiddleware = {
  async call(command: Command): Promise<Command> {
    return command;
  },

  async callPipelined(commands: Command[]): Promise<Command[]> {
    return commands;
  },
};

describe("RedisClient", () => {
  describe("MiddlewaresTest", () => {
    const originalModule = RedisClient.Middlewares;
    const t = new ClientTest((overrides) => new RedisClient({ ...tcpConfig(), ...overrides }));
    const newClient = (overrides: ConfigOptions): RedisClient => t.newClient(overrides);
    const selected = (kind: string): Call[] => calls.filter(([type]) => type === kind);

    beforeEach(async () => {
      RedisClient.Middlewares = class extends originalModule {};
      RedisClient.register(TestMiddleware);
      await t.setup();
      calls.length = 0;
    });

    afterEach(async () => {
      RedisClient.Middlewares = originalModule;
      calls.length = 0;
      await t.teardown();
    });

    function assertCall(call: Call): void {
      expect(calls[0]).toEqual(call);
      expect(calls.length).toBe(1);
    }

    it("call instrumentation", async () => {
      await t.redis.call("PING");
      assertCall(["call", "success", ["PING"], "PONG", t.redis.config]);
    });

    it("failing call instrumentation", async () => {
      await expect(t.redis.call("PONG")).rejects.toThrow(CommandError);
      const call = calls[0];
      expect(call.slice(0, 3)).toEqual(["call", "error", ["PONG"]]);
      expect(call[3]).toBeInstanceOf(CommandError);
    });

    it("call once instrumentation", async () => {
      await t.redis.callOnce("PING");
      assertCall(["call", "success", ["PING"], "PONG", t.redis.config]);
    });

    it("blocking call instrumentation", async () => {
      await t.redis.blockingCall(null, "PING");
      assertCall(["call", "success", ["PING"], "PONG", t.redis.config]);
    });

    it("pipeline instrumentation", async () => {
      await t.redis.pipelined((pipeline) => pipeline.call("PING"));
      assertCall(["pipeline", "success", [["PING"]], ["PONG"], t.redis.config]);
    });

    it("multi instrumentation", async () => {
      await t.redis.multi((transaction) => transaction.call("PING"));
      assertCall([
        "pipeline",
        "success",
        [["MULTI"], ["PING"], ["EXEC"]],
        ["OK", "QUEUED", ["PONG"]],
        t.redis.config,
      ]);
    });

    it("final errors", async () => {
      let client = newClient({ reconnectAttempts: 1 });
      await simulateNetworkErrors(client, ["PING"], async () => {
        expect(await client.call("PING")).toBe("PONG");
      });

      let seen = selected("call");
      expect(seen.length).toBe(2);

      expect(seen[0][1]).toBe("error");
      expect(seen[0][2]).toEqual(["PING"]);
      expect((seen[0][3] as RedisClientError).isFinal()).toBeFalsy();

      let call = seen[1];
      expect(call[1]).toBe("success");
      expect(call[2]).toEqual(["PING"]);

      calls.length = 0;

      client = newClient({ reconnectAttempts: 1 });
      await simulateNetworkErrors(client, ["PING", "PING"], async () => {
        await expect(client.call("PING")).rejects.toThrow(ConnectionError);
      });

      seen = selected("call");
      expect(seen.length).toBe(2);

      expect(seen[0][1]).toBe("error");
      expect(seen[0][2]).toEqual(["PING"]);
      expect((seen[0][3] as RedisClientError).isFinal()).toBeFalsy();

      expect(seen[1][1]).toBe("error");
      expect(seen[1][2]).toEqual(["PING"]);
      expect((seen[1][3] as RedisClientError).isFinal()).toBeTruthy();

      calls.length = 0;

      client = newClient({ reconnectAttempts: 1 });
      await simulateNetworkErrors(client, ["PING"], async () => {
        await expect(client.callOnce("PING")).rejects.toThrow(ConnectionError);
      });

      seen = selected("call");
      expect(seen.length).toBe(1);

      call = seen[0];
      expect(call[1]).toBe("error");
      expect(call[2]).toEqual(["PING"]);
      expect((call[3] as RedisClientError).isFinal()).toBeTruthy();
    });

    it("final errors during reconnect", async () => {
      const client = newClient({ reconnectAttempts: 1 });
      await simulateNetworkErrors(client, ["PING", "HELLO"], async () => {
        await expect(client.call("PING")).rejects.toThrow(ConnectionError);
      });

      const seen = selected("call");
      expect(seen.length).toBe(1);

      expect(seen[0][1]).toBe("error");
      expect(seen[0][2]).toEqual(["PING"]);
      expect((seen[0][3] as RedisClientError).isFinal()).toBeFalsy();

      const pipelineCalls = selected("pipeline");
      expect(pipelineCalls.length).toBe(2);

      const failingPipeline = pipelineCalls[1];
      expect(failingPipeline[1]).toBe("error");
      expect(failingPipeline[2]).toEqual([["HELLO", "3"]]);
      expect((failingPipeline[3] as RedisClientError).isFinal()).toBeTruthy();
    });

    it("command error final", async () => {
      const tcpServer = await TCPServer.open((session) => {
        session.write("-Whoops\r\n");
      });

      try {
        const client = newClient({ port: tcpServer.port, reconnectAttempts: 1, protocol: 2 });
        await expect(client.call("PING")).rejects.toThrow(CommandError);

        const seen = selected("call");
        expect(seen.length).toBe(1);
        expect(seen[0][1]).toBe("error");
        expect(seen[0][2]).toEqual(["PING"]);
        expect((seen[0][3] as RedisClientError).isFinal()).toBeTruthy();
      } finally {
        await tcpServer.close();
      }
    });

    it("protocol error", async () => {
      const tcpServer = await TCPServer.open((session) => {
        session.write("garbage\r\n");
      });

      try {
        const client = newClient({ port: tcpServer.port, reconnectAttempts: 1, protocol: 2 });
        await expect(client.call("PING")).rejects.toThrow(ProtocolError);

        const seen = selected("call");
        expect(seen.length).toBe(2);

        expect(seen[0][1]).toBe("error");
        expect(seen[0][2]).toEqual(["PING"]);
        expect((seen[0][3] as RedisClientError).isFinal()).toBeFalsy();

        expect(seen[1][1]).toBe("error");
        expect(seen[1][2]).toEqual(["PING"]);
        expect((seen[1][3] as RedisClientError).isFinal()).toBeTruthy();
      } finally {
        await tcpServer.close();
      }
    });

    it("instance middleware", async () => {
      const secondClient = newClient({ middlewares: [DummyMiddleware] });
      expect(await secondClient.call("GET", 2)).toEqual(["GET", "2"]);
      expect(await secondClient.pipelined((p) => p.call("GET", 2))).toEqual([["GET", "2"]]);
    });
  });
});
