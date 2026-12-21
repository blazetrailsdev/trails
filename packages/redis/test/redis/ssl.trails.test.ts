import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CannotConnectError, Redis, type RedisOptions } from "@blazetrails/redis";
import { Config } from "@blazetrails/redis/client.js";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import tls from "node:tls";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { RedisMock } from "../support/redis-mock.js";

const path = (name: string) => join(import.meta.dirname, "../support/ssl", name);

describe.runIf(process.env.REDIS_URL)("ssl_params", () => {
  const caFile = path("trusted-ca.crt");
  const tempDir = () => {
    const dir = mkdtempSync(join(tmpdir(), "redis-ssl-"));
    onTestFinished(() => rmSync(dir, { recursive: true }));
    return dir;
  };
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

  const trustAnchors = async (sslParams: Record<string, unknown>) => {
    const connect = vi.spyOn(tls, "connect");
    await expect(ping({ sslParams }, "untrusted")).rejects.toThrow(CannotConnectError);
    const [options] = connect.mock.calls.at(-1)!;
    connect.mockRestore();
    return (options as tls.ConnectionOptions).ca;
  };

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
    const der = join(tempDir(), "trusted-cert.der");
    writeFileSync(der, new OpenSSL.X509.Certificate(pem.cert)._der!);
    expect(await ping({ sslParams: { caFile, cert: der, key } })).toBe("PONG");
  });

  it("trusts exactly what ca_path or cert_store holds", async () => {
    const caPath = tempDir();
    const certStore = new OpenSSL.X509.Store();
    const stores = [{ caPath }, { certStore }];
    for (const sslParams of stores) expect(await trustAnchors(sslParams)).toEqual([]);
    writeFileSync(join(caPath, "0a1b2c3d.0"), readFileSync(caFile));
    await certStore.addFile(caFile);
    for (const sslParams of stores) expect(await ping({ sslParams })).toBe("PONG");
    certStore.setDefaultPaths();
    expect(await trustAnchors({ certStore })).toEqual(
      expect.arrayContaining([...tls.rootCertificates]),
    );
  });

  it("raises for a verification setting the handshake cannot apply", async () => {
    for (const sslParams of [{ verifyDepth: 1 }, { verifyCallback: () => false }]) {
      await expect(ping({ sslParams })).rejects.toThrow(NotImplementedError);
    }
  });

  it("speaks TLS to the sentinel and to the master it names", async () => {
    let port = 0;
    const connect = vi.spyOn(tls, "connect");
    onTestFinished(() => connect.mockRestore());
    const commands = {
      sentinel: (_subcommand: string, name: string) =>
        name === "master1" ? ["localhost", String(port)] : [],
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

  it("takes ssl from the url scheme only without an ssl option or sentinels", () => {
    expect(new Config({ url: "redis://127.0.0.1", ssl: true }).ssl).toBe(true);
    expect(new Config({ url: "rediss://master1", sentinels: [] }).ssl).toBe(false);
  });

  it("validates the sentinel name and role", () => {
    expect(() => new Config({ sentinels: [] })).toThrow(
      "RedisClient::SentinelConfig requires either a name or an url with a host",
    );
    expect(() => new Config({ sentinels: [], name: "master1", role: "primary" })).toThrow(
      /Expected role to be either :master or :replica/,
    );
  });
});
