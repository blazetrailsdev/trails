import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CannotConnectError, Redis, type RedisOptions } from "@blazetrails/redis";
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
        await redis.close();
      }
    });

  it("rejects a trusted certificate issued for another host", async () => {
    const host = "localhost";
    await expect(ping({ host, sslParams: { caFile } })).rejects.toThrow(CannotConnectError);
    expect(await ping({ host, sslParams: { caFile, verifyHostname: false } })).toBe("PONG");
  });

  it("names the reason a handshake failed", async () => {
    const failed = /certificate verify failed.* \(rediss:\/\/127\.0\.0\.1:\d+\)$/;
    await expect(ping({ sslParams: { caFile } }, "untrusted")).rejects.toThrow(failed);
    const mismatch = /hostname mismatch.* \(rediss:\/\/localhost:\d+\)$/;
    await expect(ping({ host: "localhost", sslParams: { caFile } })).rejects.toThrow(mismatch);
  });

  it("applies the store's time", async () => {
    const certStore = new OpenSSL.X509.Store();
    await certStore.addFile(caFile);
    certStore.time = new Date(0);
    await expect(ping({ sslParams: { certStore } })).rejects.toThrow(CannotConnectError);
  });

  it("lets verify_callback accept an untrusted chain", async () => {
    const seen: boolean[] = [];
    const verifyCallback = (ok: boolean) => seen.push(ok) > 0;
    expect(await ping({ sslParams: { caFile, verifyCallback } }, "untrusted")).toBe("PONG");
    expect(seen).toContain(false);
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
    writeFileSync(der, new OpenSSL.X509.Certificate(pem.cert).toDer());
    expect(await ping({ sslParams: { caFile, cert: der, key } })).toBe("PONG");
  });

  const withDefaultCas = async (cas: string[], block: () => Promise<unknown>) => {
    const defaults = tls.getCACertificates("default");
    tls.setDefaultCACertificates(cas);
    try {
      await block();
    } finally {
      tls.setDefaultCACertificates(defaults);
    }
  };

  it("trusts exactly what cert_store holds", () =>
    withDefaultCas([readFileSync(caFile, "utf8")], async () => {
      const certStore = new OpenSSL.X509.Store();
      await expect(ping({ sslParams: { certStore } })).rejects.toThrow(CannotConnectError);
      certStore.setDefaultPaths();
      expect(await ping({ sslParams: { certStore } })).toBe("PONG");
      const fileStore = new OpenSSL.X509.Store();
      await fileStore.addFile(caFile);
      expect(await ping({ sslParams: { certStore: fileStore } })).toBe("PONG");
    }));

  it("trusts the host's default CA certificates by default", async () => {
    await withDefaultCas([readFileSync(caFile, "utf8")], async () => {
      expect(await ping({})).toBe("PONG");
    });
    await withDefaultCas([], () => expect(ping({})).rejects.toThrow(CannotConnectError));
  });

  it("reads the hashed certificates of ca_path", async () => {
    const caPath = mkdtempSync(join(tmpdir(), "redis-ssl-"));
    onTestFinished(() => rmSync(caPath, { recursive: true }));
    writeFileSync(join(caPath, "ca.crt"), readFileSync(caFile));
    await expect(ping({ sslParams: { caPath } })).rejects.toThrow(CannotConnectError);
    writeFileSync(join(caPath, "0123abcd.0"), readFileSync(caFile));
    expect(await ping({ sslParams: { caPath } })).toBe("PONG");
  });

  it("applies verify_depth and verify_callback", async () => {
    expect(await ping({ sslParams: { caFile, verifyDepth: 0 } })).toBe("PONG");
    const verifyCallback = () => 0;
    await expect(ping({ sslParams: { caFile, verifyCallback } })).rejects.toThrow(
      CannotConnectError,
    );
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
      await redis.close();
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
          await redis.close();
          relay.close();
        }
      });
    expect(await relayed("trusted")).toBe("PONG");
    expect(connect.mock.calls.at(-1)![0]).not.toHaveProperty("servername");
    await expect(relayed("untrusted")).rejects.toThrow(CannotConnectError);
  });
});
