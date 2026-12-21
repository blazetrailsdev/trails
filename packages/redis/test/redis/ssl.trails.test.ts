import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CannotConnectError, Redis, type RedisOptions } from "@blazetrails/redis";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { RedisMock } from "../support/redis-mock.js";

const path = (name: string) => join(import.meta.dirname, "../support/ssl", name);

describe.runIf(process.env.REDIS_URL)("ssl_params", () => {
  const ping = (options: RedisOptions, server = "trusted") =>
    RedisMock.start(
      { ping: () => "+PONG" },
      {
        ssl: true,
        sslParams: {
          cert: new OpenSSL.X509.Certificate(readFileSync(path(`${server}-cert.crt`), "utf8")),
          key: new OpenSSL.PKey.RSA(readFileSync(path(`${server}-cert.key`), "utf8")),
        },
      },
      async (port) => {
        const redis = new Redis({ host: "127.0.0.1", port, ssl: true, ...options });
        try {
          return await redis.ping();
        } finally {
          redis.close();
        }
      },
    );

  it("rejects a trusted certificate issued for another host", async () => {
    const sslParams = { caFile: path("trusted-ca.crt") };
    await expect(ping({ host: "localhost", sslParams })).rejects.toThrow(CannotConnectError);
    expect(
      await ping({ host: "localhost", sslParams: { ...sslParams, verifyHostname: false } }),
    ).toBe("PONG");
  });

  it("accepts an untrusted certificate under VERIFY_NONE", async () => {
    const sslParams = { verifyMode: OpenSSL.SSL.VERIFY_NONE };
    expect(await ping({ sslParams }, "untrusted")).toBe("PONG");
  });

  it("reads a String cert and key as a path or as PEM", async () => {
    const caFile = path("trusted-ca.crt");
    const cert = path("trusted-cert.crt");
    const key = path("trusted-cert.key");
    expect(await ping({ sslParams: { caFile, cert, key } })).toBe("PONG");
    const pem = { cert: readFileSync(cert, "utf8"), key: readFileSync(key, "utf8") };
    expect(await ping({ sslParams: { caFile, ...pem } })).toBe("PONG");
  });
});
