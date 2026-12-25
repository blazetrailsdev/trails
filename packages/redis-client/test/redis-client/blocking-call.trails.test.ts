import { ReadTimeoutError, RedisClient } from "@blazetrails/redis-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientTest, tcpConfig } from "../support/client-test-helper.js";

describe("RedisClient#blockingCall", () => {
  const t = new ClientTest((overrides) =>
    RedisClient.config({ ...tcpConfig(), ...overrides }).newClient(),
  );

  beforeEach(() => t.setup());
  afterEach(() => t.teardown());

  it.each([
    ["blockingCall", (client: RedisClient) => client.blockingCall(0.3, "BLPOP", "list", 0)],
    ["blockingCallV", (client: RedisClient) => client.blockingCallV(0.3, ["BLPOP", "list", 0])],
  ] as const)(
    "%s is not a use of the connection when a middleware times out",
    async (_name, blocking) => {
      const client = RedisClient.config({ ...tcpConfig(), idleTimeout: 0.2 }).newClient();
      try {
        expect(await client.call("PING")).toBe("PONG");
        const { _middlewares } = client as unknown as {
          _middlewares: { call(command: unknown[], ...rest: unknown[]): unknown };
        };
        const call = vi.spyOn(_middlewares, "call").mockImplementationOnce(async () => {
          await new Promise((resolve) => setTimeout(resolve, 300));
          throw new ReadTimeoutError("timed out");
        });
        await expect(blocking(client)).rejects.toThrow(ReadTimeoutError);
        expect(await client.call("GET", "key")).toBeNull();
        expect(call.mock.calls.map(([command]) => command)).toEqual([
          ["BLPOP", "list", "0"],
          ["PING"],
          ["GET", "key"],
        ]);
      } finally {
        vi.restoreAllMocks();
        client.close();
      }
    },
  );
});
