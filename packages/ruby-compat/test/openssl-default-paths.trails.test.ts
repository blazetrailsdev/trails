import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { OpenSSL } from "../lib/openssl.js";
import "../lib/net/http.js";
import { Net } from "../lib/net/protocol.js";
import { setEnv } from "../lib/process-adapter.js";

describe("OpenSSL::X509::Store#set_default_paths", () => {
  const dir = mkdtempSync(join(tmpdir(), "default-paths-"));
  const file = join(dir, "ca.pem");
  let listener: Server;

  beforeAll(async () => {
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
    writeFileSync(file, cert.toPem());
    writeFileSync(join(dir, "0123abcd.0"), cert.toPem());
    listener = createServer({ key: key.toPem(), cert: cert.toPem() }, (_req, res) => res.end("ok"));
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
  });
  afterEach(() => {
    setEnv("SSL_CERT_FILE", undefined);
    setEnv("SSL_CERT_DIR", undefined);
  });
  afterAll(() => {
    listener.close();
    rmSync(dir, { recursive: true });
  });

  async function get(): Promise<string> {
    const http = new Net.HTTP("localhost", (listener.address() as AddressInfo).port, null);
    http.useSsl = true;
    return new TextDecoder().decode((await http.get("/")).body as Uint8Array);
  }

  it("trusts the certificates of SSL_CERT_FILE", async () => {
    await expect(get()).rejects.toThrow(OpenSSL.SSL.SSLError);
    setEnv("SSL_CERT_FILE", file);
    expect(await get()).toBe("ok");
  });

  it("trusts the certificates of each SSL_CERT_DIR named by subject hash", async () => {
    setEnv("SSL_CERT_DIR", `/nonexistent:${dir}`);
    expect(await get()).toBe("ok");
    rmSync(join(dir, "0123abcd.0"));
    await expect(get()).rejects.toThrow(OpenSSL.SSL.SSLError);
  });

  it("takes SSL_CERT_FILE in place of the built-in certificates", async () => {
    const store = new OpenSSL.X509.Store();
    store.setDefaultPaths();
    const context = new OpenSSL.SSL.SSLContext();
    context.certStore = store;
    expect(await context._setup()).toMatchObject({ ca: null, defaultPaths: true });
    setEnv("SSL_CERT_FILE", "/nonexistent");
    expect(await context._setup()).toMatchObject({ ca: [], defaultPaths: false });
  });
});
