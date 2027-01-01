import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:tls";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { expect, it } from "vitest";
import { RedisClient } from "../lib/index.js";

it("trusts the certificates of SSL_CERT_FILE over rediss://", async () => {
  const key = new OpenSSL.PKey.RSA(2048);
  const cert = new OpenSSL.X509.Certificate();
  cert.version = 2;
  cert.serial = 1;
  cert.subject = cert.issuer = OpenSSL.X509.Name.parse("/CN=localhost");
  cert.publicKey = key.publicKey;
  cert.notBefore = new Date(Date.now() - 3600 * 1000);
  cert.notAfter = new Date(Date.now() + 3600 * 1000);
  const extensions = new OpenSSL.X509.ExtensionFactory();
  cert.addExtension(extensions.createExtension("basicConstraints", "CA:TRUE"));
  cert.addExtension(extensions.createExtension("subjectAltName", "DNS:localhost"));
  cert.sign(key, OpenSSL.Digest.SHA256);
  const dir = mkdtempSync(join(tmpdir(), "redis-default-paths-"));
  const file = join(dir, "ca.pem");
  writeFileSync(file, cert.toPem());

  const server = createServer({ key: key.toPem(), cert: cert.toPem() }, (socket) => {
    socket.on("error", () => {});
    socket.on("data", (data) => {
      if (data.includes("HELLO")) socket.write("%1\r\n$5\r\nproto\r\n:3\r\n");
      if (data.includes("PING")) socket.write("+PONG\r\n");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `rediss://localhost:${(server.address() as AddressInfo).port}`;
  const ping = async () => {
    const client = RedisClient.config({ url, reconnectAttempts: 0 }).newClient();
    try {
      return await client.call("PING");
    } finally {
      await client.close();
    }
  };
  try {
    await expect(ping()).rejects.toThrow(RedisClient.CannotConnectError);
    setEnv("SSL_CERT_FILE", file);
    expect(await ping()).toBe("PONG");
  } finally {
    setEnv("SSL_CERT_FILE", undefined);
    server.close();
    rmSync(dir, { recursive: true });
  }
});
