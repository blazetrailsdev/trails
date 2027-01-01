import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  const ssl = new URL("../../redis/test/support/ssl/", import.meta.url).pathname;
  const file = `${ssl}trusted-ca.crt`;
  let listener: Server;

  beforeAll(async () => {
    const key = readFileSync(`${ssl}trusted-cert.key`);
    const cert = readFileSync(`${ssl}trusted-cert.crt`);
    writeFileSync(join(dir, "0123abcd.0"), readFileSync(file));
    listener = createServer({ key, cert }, (_req, res) => res.end("ok"));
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
    const http = new Net.HTTP("127.0.0.1", (listener.address() as AddressInfo).port, null);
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

  it("drops the built-in certificates once SSL_CERT_FILE and SSL_CERT_DIR are both set", async () => {
    const store = new OpenSSL.X509.Store();
    store.setDefaultPaths();
    const context = new OpenSSL.SSL.SSLContext();
    context.certStore = store;
    expect(await context._setup()).toMatchObject({ ca: null, defaultPaths: true });
    setEnv("SSL_CERT_FILE", "/nonexistent");
    expect(await context._setup()).toMatchObject({ ca: null, defaultPaths: true });
    setEnv("SSL_CERT_DIR", "/nonexistent");
    expect(await context._setup()).toMatchObject({ ca: [], defaultPaths: false });
  });
});
