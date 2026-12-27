import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CannotConnectError, Redis } from "@blazetrails/redis";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { LOW_TIMEOUT, OPTIONS } from "../helper.js";
import { RedisMock, type MockOptions } from "../support/redis-mock.js";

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

  it("verified ssl connection", () =>
    RedisMock.start({ ping: () => "+PONG" }, sslServerOpts("trusted"), async (port) => {
      const redis = new Redis({
        host: "127.0.0.1",
        port,
        ssl: true,
        sslParams: { caFile: sslCaFile() },
      });
      expect(await redis.ping()).toBe("PONG");
      await redis.close();
    }));

  it("unverified ssl connection", async () => {
    await expect(
      RedisMock.start({ ping: () => "+PONG" }, sslServerOpts("untrusted"), async (port) => {
        const redis = new Redis({ port, ssl: true, sslParams: { caFile: sslCaFile() } });
        await redis.ping();
      }),
    ).rejects.toThrow(CannotConnectError);
  });

  it("verify certificates by default", async () => {
    await expect(
      RedisMock.start({ ping: () => "+PONG" }, sslServerOpts("untrusted"), async (port) => {
        const redis = new Redis({ port, ssl: true });
        await redis.ping();
      }),
    ).rejects.toThrow(CannotConnectError);
  });

  it("ssl blocking", () =>
    RedisMock.start({}, sslServerOpts("trusted"), async (port) => {
      const redis = new Redis({
        host: "127.0.0.1",
        port,
        ssl: true,
        sslParams: { caFile: sslCaFile() },
      });
      expect(await redis.set("boom", "a".repeat(10_000_000))).toBe("OK");
      await redis.close();
    }));

  function sslServerOpts(prefix: string): MockOptions {
    const sslCert = join(certPath(), `${prefix}-cert.crt`);
    const sslKey = join(certPath(), `${prefix}-cert.key`);

    return {
      ssl: true,
      sslParams: {
        cert: new OpenSSL.X509.Certificate(readFileSync(sslCert, "utf8")),
        key: new OpenSSL.PKey.RSA(readFileSync(sslKey, "utf8")),
      },
    };
  }

  function sslCaFile(): string {
    return join(certPath(), "trusted-ca.crt");
  }

  function certPath(): string {
    return join(import.meta.dirname, "../support/ssl");
  }
});
