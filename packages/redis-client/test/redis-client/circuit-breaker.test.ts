import { CannotConnectError, CircuitBreaker, RedisClient } from "@blazetrails/redis-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ClientTest, tcpConfig, travel } from "../support/client-test-helper.js";

describe("RedisClient", () => {
  describe("CircuitBreakerTest", () => {
    const t = new ClientTest((overrides) => new RedisClient({ ...tcpConfig(), ...overrides }));
    let circuitBreaker: CircuitBreaker;

    beforeEach(async () => {
      await t.setup();
      circuitBreaker = new CircuitBreaker({
        errorThreshold: 3,
        errorThresholdTimeout: 2,
        successThreshold: 2,
        errorTimeout: 1,
      });
    });

    afterEach(() => t.teardown());

    it("open circuit after consecutive errors", async () => {
      await openCircuit(circuitBreaker);
      await assertOpen(circuitBreaker);
    });

    it("track errors during error threshold window", async () => {
      await assertClosed(circuitBreaker);
      for (let i = 0; i < circuitBreaker.errorThreshold - 1; i++) await recordError(circuitBreaker);

      await travel(circuitBreaker.errorThresholdTimeout - 0.01, async () => {
        await recordError(circuitBreaker);
        await assertOpen(circuitBreaker);
      });
    });

    it("allow use after the errors timedout", async () => {
      await openCircuit(circuitBreaker);
      await assertOpen(circuitBreaker);

      await travel(circuitBreaker.errorThresholdTimeout, async () => {
        await assertClosed(circuitBreaker);
      });
    });

    it("reopen immediately when half open", async () => {
      await openCircuit(circuitBreaker);
      await assertOpen(circuitBreaker);

      await travel(circuitBreaker.errorTimeout, async () => {
        await recordError(circuitBreaker);
        await assertOpen(circuitBreaker);
      });
    });

    it("close fully after success threshold is reached", async () => {
      await openCircuit(circuitBreaker);
      await assertOpen(circuitBreaker);

      await travel(circuitBreaker.errorTimeout, async () => {
        for (let i = 0; i < circuitBreaker.successThreshold; i++)
          await assertClosed(circuitBreaker);

        await recordError(circuitBreaker);
        await assertClosed(circuitBreaker);
      });
    });

    async function assertOpen(circuitBreaker: CircuitBreaker): Promise<void> {
      await expect(circuitBreaker.protect(async () => null)).rejects.toThrow(
        CircuitBreaker.OpenCircuitError,
      );
    }

    async function assertClosed(circuitBreaker: CircuitBreaker): Promise<void> {
      expect(await circuitBreaker.protect(async () => "result")).toBe("result");
    }

    async function openCircuit(circuitBreaker: CircuitBreaker): Promise<void> {
      for (let i = 0; i < circuitBreaker.errorThreshold; i++) await recordError(circuitBreaker);
    }

    async function recordError(circuitBreaker: CircuitBreaker): Promise<void> {
      await expect(
        circuitBreaker.protect(async () => {
          throw new CannotConnectError("Oh no!");
        }),
      ).rejects.toThrow(CannotConnectError);
    }
  });
});
