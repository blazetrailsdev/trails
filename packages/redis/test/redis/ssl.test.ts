import { CannotConnectError, Redis } from "@blazetrails/redis";
import { describe, expect, it } from "vitest";
import { LOW_TIMEOUT, OPTIONS } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("SslTest", () => {
  it("connection to non ssl server", async () => {
    await expect(async () => {
      const redis = new Redis({ ...OPTIONS, ssl: true, timeout: LOW_TIMEOUT });
      try {
        await redis.ping();
      } finally {
        await redis.close();
      }
    }).rejects.toThrow(CannotConnectError);
  });

  // BLOCKED: redis-ssl-params-and-tls-mock
  it.skip("verified ssl connection", () => {});

  // BLOCKED: redis-ssl-params-and-tls-mock
  it.skip("unverified ssl connection", () => {});

  // BLOCKED: redis-ssl-params-and-tls-mock
  it.skip("verify certificates by default", () => {});

  // BLOCKED: redis-ssl-params-and-tls-mock
  it.skip("ssl blocking", () => {});
});
