import type { AddressInfo } from "node:net";
import { createServer, type Server } from "node:https";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OpenSSL } from "../lib/openssl.js";
import { Net } from "../lib/net/protocol.js";
import "../lib/net/http.js";

type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;

function issueCert(
  cn: string,
  serial: number,
  extension: [string, string],
  ca: { cert: Certificate; key: RSA } | null = null,
): { cert: Certificate; key: RSA } {
  const key = new OpenSSL.PKey.RSA(2048);
  const cert = new OpenSSL.X509.Certificate();
  cert.version = 2;
  cert.serial = serial;
  cert.subject = OpenSSL.X509.Name.parse(`/CN=${cn}`);
  cert.issuer = ca?.cert.subject ?? cert.subject;
  cert.publicKey = key.publicKey;
  cert.notBefore = new Date(Date.now() - 3600 * 1000);
  cert.notAfter = new Date(Date.now() + 3600 * 1000);
  cert.addExtension(new OpenSSL.X509.ExtensionFactory().createExtension(...extension));
  cert.sign(ca?.key ?? key, OpenSSL.Digest.SHA256);
  return { cert, key };
}

describe("SSLContext#_setup over a TLS server that requires a client certificate", () => {
  const ca = issueCert("Test CA", 1, ["basicConstraints", "CA:TRUE"]);
  const server = issueCert("server", 2, ["subjectAltName", "DNS:elsewhere.example"], ca);
  const client = issueCert("client", 3, ["basicConstraints", "CA:FALSE"], ca);
  let listener: Server;

  beforeAll(async () => {
    listener = createServer(
      {
        ca: ca.cert.toPem(),
        cert: server.cert.toPem(),
        key: server.key.toPem(),
        requestCert: true,
        rejectUnauthorized: true,
        maxVersion: "TLSv1.2",
      },
      (req, res) =>
        res.end((req.socket as never as { getCipher(): { name: string } }).getCipher().name),
    );
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
  });
  afterAll(() => void listener.close());

  async function get(ivars: Record<string, unknown>): Promise<string> {
    const http = new Net.HTTP("localhost", (listener.address() as AddressInfo).port);
    http.useSsl = true;
    http.certStore = new OpenSSL.X509.Store();
    (http.certStore as InstanceType<typeof OpenSSL.X509.Store>).addCert(ca.cert);
    Object.assign(http, { verifyHostname: false }, ivars);
    return new TextDecoder().decode((await http.get("/")).body as unknown as Uint8Array);
  }

  it("succeeds with cert and key set and fails without them", async () => {
    expect(await get({ cert: client.cert, key: client.key })).toMatch(/AES/);
    await expect(get({})).rejects.toThrow();
    await expect(get({ cert: client.cert })).rejects.toThrow();
  });

  it("negotiates one of the context's ciphers", async () => {
    const ciphers = "ECDHE-RSA-AES256-GCM-SHA384";
    expect(await get({ cert: client.cert, key: client.key, ciphers })).toBe(ciphers);
  });

  it("checks the hostname unless verify_hostname is false", async () => {
    await expect(get({ cert: client.cert, key: client.key, verifyHostname: true })).rejects.toThrow(
      OpenSSL.SSL.SSLError,
    );
  });

  it("hands over the chain, and the verify depth, and raises for a public key", async () => {
    const context = new OpenSSL.SSL.SSLContext();
    context.setParams({
      cert: client.cert,
      key: client.key,
      extraChainCert: [ca.cert],
      verifyDepth: 1,
    });
    const setup = await context._setup();
    expect(setup.cert).toBe(client.cert.toPem() + ca.cert.toPem());
    expect([setup.key, setup.verifyDepth]).toEqual([client.key.toPem(), 1]);
    context.key = client.key.publicKey;
    await expect(context._setup()).rejects.toThrow("private key is needed");
  });
});
