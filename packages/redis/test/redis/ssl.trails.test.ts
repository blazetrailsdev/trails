import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CannotConnectError, Redis, type RedisOptions } from "@blazetrails/redis";
import { Config, SentinelConfig } from "@blazetrails/redis/client.js";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import tls from "node:tls";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { RedisMock } from "../support/redis-mock.js";

const path = (name: string) => join(import.meta.dirname, "../support/ssl", name);

describe.runIf(process.env.REDIS_URL)("ssl_params", () => {
  const caFile = path("trusted-ca.crt");
  const serverOpts = (server: string) => ({
    ssl: true,
    sslParams: {
      cert: new OpenSSL.X509.Certificate(readFileSync(path(`${server}-cert.crt`), "utf8")),
      key: new OpenSSL.PKey.RSA(readFileSync(path(`${server}-cert.key`), "utf8")),
    },
  });
  const ping = (options: RedisOptions, server = "trusted") =>
    RedisMock.start({ ping: () => "+PONG" }, serverOpts(server), async (port) => {
      const redis = new Redis({ host: "127.0.0.1", port, ssl: true, ...options });
      try {
        return await redis.ping();
      } finally {
        redis.close();
      }
    });

  it("rejects a trusted certificate issued for another host", async () => {
    const host = "localhost";
    await expect(ping({ host, sslParams: { caFile } })).rejects.toThrow(CannotConnectError);
    expect(await ping({ host, sslParams: { caFile, verifyHostname: false } })).toBe("PONG");
  });

  it("accepts an untrusted certificate under VERIFY_NONE", async () => {
    const sslParams = { verifyMode: OpenSSL.SSL.VERIFY_NONE };
    expect(await ping({ sslParams }, "untrusted")).toBe("PONG");
  });

  it("reads a String cert and key as a path to PEM or DER, or as PEM", async () => {
    const [cert, key] = [path("trusted-cert.crt"), path("trusted-cert.key")];
    expect(await ping({ sslParams: { caFile, cert, key } })).toBe("PONG");
    const pem = { cert: readFileSync(cert, "utf8"), key: readFileSync(key, "utf8") };
    expect(await ping({ sslParams: { caFile, ...pem } })).toBe("PONG");
    const dir = mkdtempSync(join(tmpdir(), "redis-ssl-"));
    onTestFinished(() => rmSync(dir, { recursive: true }));
    const der = join(dir, "trusted-cert.der");
    writeFileSync(der, new OpenSSL.X509.Certificate(pem.cert)._der!);
    expect(await ping({ sslParams: { caFile, cert: der, key } })).toBe("PONG");
  });

  it("trusts exactly what cert_store holds", async () => {
    const certStore = new OpenSSL.X509.Store();
    const connect = vi.spyOn(tls, "connect");
    onTestFinished(() => connect.mockRestore());
    await expect(ping({ sslParams: { certStore } })).rejects.toThrow(CannotConnectError);
    expect(connect.mock.calls.at(-1)![0]).toMatchObject({ ca: [] });
    await certStore.addFile(caFile);
    expect(await ping({ sslParams: { certStore } })).toBe("PONG");
    certStore.setDefaultPaths();
    expect(await ping({ sslParams: { certStore } })).toBe("PONG");
    const ca = expect.arrayContaining([...tls.rootCertificates]);
    expect(connect.mock.calls.at(-1)![0]).toMatchObject({ ca });
  });

  it("trusts the host's extra CA certificates by default", async () => {
    const extra = readFileSync(caFile, "utf8");
    const roots = vi.spyOn(tls, "getCACertificates").mockReturnValue([extra]);
    onTestFinished(() => roots.mockRestore());
    expect(await ping({})).toBe("PONG");
  });

  it("raises for a verification setting the handshake cannot apply", async () => {
    for (const sslParams of [{ verifyDepth: 0 }, { verifyCallback: () => 0 }, { caPath: "/" }]) {
      await expect(ping({ sslParams })).rejects.toThrow(NotImplementedError);
    }
  });

  it("speaks TLS to the sentinel and to the master it names", async () => {
    let port = 0;
    const connect = vi.spyOn(tls, "connect");
    onTestFinished(() => connect.mockRestore());
    const commands = {
      sentinel: (subcommand: string) =>
        subcommand === "get-master-addr-by-name" ? ["localhost", String(port)] : [],
      role: () => ["master"],
      ping: () => "+PONG",
    };
    const options = { ...serverOpts("trusted"), concurrent: true };
    await RedisMock.start(commands, options, async (mockPort) => {
      port = mockPort;
      const redis = new Redis({
        url: "redis://master1",
        sentinels: [{ host: "localhost", port }],
        ssl: true,
        sslParams: { caFile, verifyHostname: false },
      });
      expect(await redis.ping()).toBe("PONG");
      redis.close();
    });
    const names = connect.mock.calls.map(([to]) => (to as tls.ConnectionOptions).servername);
    expect(names).toEqual(["localhost", "localhost"]);
  });

  it("verifies the chain but no hostname over a unix socket", async () => {
    const connect = vi.spyOn(tls, "connect");
    onTestFinished(() => connect.mockRestore());
    const dir = mkdtempSync(join(tmpdir(), "redis-ssl-"));
    onTestFinished(() => rmSync(dir, { recursive: true }));
    const relayed = (server: string) =>
      RedisMock.start({ ping: () => "+PONG" }, serverOpts(server), async (port) => {
        const path = join(dir, `${server}.sock`);
        const relay = createServer((socket) => {
          const upstream = createConnection({ host: "127.0.0.1", port });
          socket.on("error", () => upstream.destroy()).pipe(upstream);
          upstream.on("error", () => socket.destroy()).pipe(socket);
        });
        await new Promise<void>((resolve) => relay.listen(path, resolve));
        const redis = new Redis({ path, ssl: true, sslParams: { caFile } });
        try {
          return await redis.ping();
        } finally {
          redis.close();
          relay.close();
        }
      });
    expect(await relayed("trusted")).toBe("PONG");
    expect(connect.mock.calls.at(-1)![0]).not.toHaveProperty("servername");
    await expect(relayed("untrusted")).rejects.toThrow(CannotConnectError);
    expect(new Config({ path: "/redis.sock" })).toMatchObject({ host: null, port: null });
  });

  it("defaults a sentinel config to two reconnect attempts", () => {
    const sentinel = { sentinels: [], name: "master1" };
    expect(new SentinelConfig(sentinel).reconnectAttempts).toEqual([0, 0]);
    expect(new SentinelConfig({ ...sentinel, reconnectAttempts: null }).reconnectAttempts).toEqual([
      0, 0,
    ]);
    expect(new SentinelConfig({ ...sentinel, reconnectAttempts: 0 }).reconnectAttempts).toEqual([]);
    expect(new Config({}).reconnectAttempts).toBe(false);
  });

  it("takes ssl from the url scheme only without an ssl option or sentinels", () => {
    expect(new Config({ url: "redis://127.0.0.1", ssl: true }).ssl).toBe(true);
    expect(new SentinelConfig({ url: "rediss://master1", sentinels: [] }).ssl).toBe(false);
  });

  it("validates the sentinel name and role", () => {
    expect(() => new SentinelConfig({ sentinels: [] })).toThrow(
      "RedisClient::SentinelConfig requires either a name or an url with a host",
    );
    expect(() => new SentinelConfig({ sentinels: [], name: "master1", role: "primary" })).toThrow(
      /Expected role to be either :master or :replica/,
    );
  });
});
