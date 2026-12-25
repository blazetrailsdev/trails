import { createServer, type Server, type TlsOptions, type TLSSocket } from "node:tls";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stderr } from "../lib/process-adapter.js";
import { OpenSSL, SSLSocket, type StoreContext, type VerifyCallback } from "../lib/openssl.js";
import { Net } from "../lib/net/protocol.js";
import { Socket } from "../lib/socket.js";
import "../lib/net/http.js";

type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;
type Issued = { cert: Certificate; key: RSA };

function issue(cn: string, serial: number, ext: [string, string], ca: Issued | null = null) {
  const key = new OpenSSL.PKey.RSA(2048);
  const cert = new OpenSSL.X509.Certificate();
  cert.version = 2;
  cert.serial = serial;
  cert.subject = OpenSSL.X509.Name.parse(`/CN=${cn}`);
  cert.issuer = ca?.cert.subject ?? cert.subject;
  cert.publicKey = key.publicKey;
  cert.notBefore = new Date(Date.now() - 3600 * 1000);
  cert.notAfter = new Date(Date.now() + 3600 * 1000);
  cert.addExtension(new OpenSSL.X509.ExtensionFactory().createExtension(...ext));
  cert.sign(ca?.key ?? key, OpenSSL.Digest.SHA256);
  return { cert, key };
}

const root = issue("root", 1, ["basicConstraints", "CA:TRUE"]);
const mid = issue("mid", 2, ["basicConstraints", "CA:TRUE"], root);
const commonLeaf = issue("leaf", 3, ["subjectAltName", "DNS:localhost"], mid);

const servers: { server: Server; sockets: TLSSocket[] }[] = [];

async function serve(
  chain: Certificate[],
  leaf: Issued = commonLeaf,
  options: TlsOptions = {},
): Promise<{ port: number; received: () => string }> {
  let received = "";
  const sockets: TLSSocket[] = [];
  const server = createServer(
    {
      cert: [leaf.cert, ...chain].map((c) => c.toPem()).join(""),
      key: leaf.key.toPem(),
      ...options,
    },
    (socket) => {
      sockets.push(socket);
      socket.on("error", () => null);
      socket.on("data", (data) => {
        received += data.toString("latin1");
        socket.end("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok");
      });
    },
  );
  server.on("tlsClientError", () => null);
  servers.push({ server, sockets });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, received: () => received };
}

afterEach(async () => {
  for (const { server, sockets } of servers.splice(0)) {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
});

type Seen = [boolean, number, number, string | undefined][];

function record(seen: Seen, answer: (ok: boolean) => unknown): VerifyCallback {
  return (ok: boolean, ctx: StoreContext) => {
    const subject = ctx.currentCert?.subject._entries.map(([, value]) => value).join();
    seen.push([ok, ctx.error, ctx.errorDepth, subject]);
    return answer(ok);
  };
}

async function handshake(
  chain: Certificate[],
  params: Record<string, unknown>,
  {
    trust = true,
    hostname = "localhost",
    leaf,
  }: { trust?: boolean; hostname?: string; leaf?: Issued } = {},
): Promise<{ message: string; verifyResult: number }> {
  const { port } = await serve(chain, leaf);
  const context = new OpenSSL.SSL.SSLContext();
  const certStore = new OpenSSL.X509.Store();
  if (trust) certStore.addCert(root.cert);
  context.setParams({ certStore, ...params });
  const io = await Socket.tcp("127.0.0.1", port);
  const ssl = new SSLSocket(io, context);
  ssl.hostname = hostname;
  let message = "ok";
  try {
    while ((await ssl.connectNonblock({ exception: false })) === "wait_readable") {
      if ((await io.waitReadable(5)) === null) throw new Error("no handshake");
    }
  } catch (e) {
    expect(e).toBeInstanceOf(OpenSSL.SSL.SSLError);
    message = /\(([^()]*)\)$/.exec((e as Error).message)![1];
  } finally {
    io.close();
  }
  return { message, verifyResult: ssl.verifyResult };
}

describe("ossl_ssl_verify_callback", () => {
  it("runs from the root down and rejects on anything but true", async () => {
    const seen: Seen = [];
    expect(await handshake([mid.cert], { verifyCallback: record(seen, (ok) => ok) })).toEqual({
      message: "ok",
      verifyResult: 0,
    });
    expect(seen).toEqual([
      [true, 0, 2, "root"],
      [true, 0, 1, "mid"],
      [true, 0, 0, "leaf"],
    ]);
    expect(await handshake([mid.cert], { verifyCallback: () => 1 })).toEqual({
      message: "certificate rejected",
      verifyResult: 28,
    });
  });

  it("goes on with an untrusted chain its true accepts", async () => {
    const cases: [Certificate[], Seen][] = [
      [
        [mid.cert],
        [
          [false, 20, 1, "mid"],
          [true, 0, 0, "leaf"],
        ],
      ],
      [
        [],
        [
          [false, 20, 0, "leaf"],
          [false, 21, 0, "leaf"],
          [true, 0, 0, "leaf"],
        ],
      ],
      [
        [mid.cert, root.cert],
        [
          [false, 19, 2, "root"],
          [true, 0, 2, "root"],
          [true, 0, 1, "mid"],
          [true, 0, 0, "leaf"],
        ],
      ],
    ];
    for (const [chain, expected] of cases) {
      const seen: Seen = [];
      const params = { verifyCallback: record(seen, () => true) };
      expect((await handshake(chain, params, { trust: false })).message).toBe("ok");
      expect(seen).toEqual(expected);
    }
    const seen: Seen = [];
    const params = { verifyCallback: record(seen, (ok) => ok) };
    expect(await handshake([mid.cert], params, { trust: false })).toEqual({
      message: "unable to get local issuer certificate",
      verifyResult: 20,
    });
  });

  it("is handed a hostname mismatch at the leaf", async () => {
    const seen: Seen = [];
    const params = { verifyCallback: record(seen, (ok) => ok) };
    expect(await handshake([mid.cert], params, { hostname: "other" })).toEqual({
      message: "hostname mismatch",
      verifyResult: 62,
    });
    expect(seen.at(-1)).toEqual([false, 62, 0, "leaf"]);
  });

  it("rejects when it raises, with a warning", async () => {
    const write = vi.spyOn(stderr, "write").mockReturnValue(true);
    const verifyCallback = () => {
      throw new Error("x");
    };
    expect((await handshake([mid.cert], { verifyCallback })).message).toBe("certificate rejected");
    expect(write.mock.calls.join("")).toContain("exception in verify_callback is ignored");
    write.mockRestore();
  });

  it("limits the chain to verify_depth intermediates", async () => {
    expect(await handshake([mid.cert], { verifyDepth: 0 })).toEqual({
      message: "certificate chain too long",
      verifyResult: 22,
    });
    expect((await handshake([mid.cert], { verifyDepth: 1 })).message).toBe("ok");
    expect((await handshake([mid.cert], { verifyDepth: 1 }, { trust: false })).message).toBe(
      "unable to get local issuer certificate",
    );
    const seen: Seen = [];
    await handshake([mid.cert], { verifyDepth: 0, verifyCallback: record(seen, () => true) });
    expect(seen).toEqual([
      [false, 22, 1, "mid"],
      [false, 20, 1, "mid"],
      [true, 0, 0, "leaf"],
    ]);
  });
});

describe("OpenSSL::SSL.verify_certificate_identity in the handshake", () => {
  const leaf = issue("127.0.0.1", 4, ["basicConstraints", "CA:FALSE"], mid);

  it("reads the Common Name of a certificate with no subjectAltName, an IP address included", async () => {
    expect(await handshake([mid.cert], {}, { leaf, hostname: "127.0.0.1" })).toEqual({
      message: "ok",
      verifyResult: 0,
    });
    expect(await handshake([mid.cert], {}, { leaf, hostname: "127.0.0.2" })).toEqual({
      message: "hostname mismatch",
      verifyResult: 62,
    });
  });
});

describe("Net::HTTP verify_callback and verify_depth", () => {
  async function start(ivars: Record<string, unknown>, options: TlsOptions) {
    const { port, received } = await serve([mid.cert], commonLeaf, options);
    const http = new Net.HTTP("localhost", port);
    http.useSsl = true;
    const store = new OpenSSL.X509.Store();
    store.addCert(root.cert);
    Object.assign(http, { certStore: store }, ivars);
    const get = () =>
      http.get("/").then(
        (res) => res.code,
        (e: unknown) => e,
      );
    return { get, received };
  }

  async function get(ivars: Record<string, unknown>, trust = true) {
    const { port, received } = await serve([mid.cert]);
    const http = new Net.HTTP("localhost", port);
    http.useSsl = true;
    const store = new OpenSSL.X509.Store();
    if (trust) store.addCert(root.cert);
    Object.assign(http, { certStore: store }, ivars);
    const code = await http.get("/").then(
      (res) => res.code,
      (e: unknown) => e,
    );
    return { code, received: received() };
  }

  it("decide the handshake before the request is written", async () => {
    expect((await get({})).code).toBe("200");
    expect((await get({ verifyCallback: () => true }, false)).code).toBe("200");
    for (const ivars of [{ verifyCallback: () => false }, { verifyDepth: 0 }]) {
      const { code, received } = await get(ivars);
      expect(code).toBeInstanceOf(OpenSSL.SSL.SSLError);
      expect(received).toBe("");
    }
  });

  it.each(["TLSv1.2", "TLSv1.3"] as const)(
    "keep the session of a rejected %s chain from being resumed",
    async (maxVersion) => {
      const ivars = { verifyCallback: () => false, verifyHostname: false };
      const { get, received } = await start(ivars, { maxVersion });
      for (let attempt = 0; attempt < 3; attempt++) {
        expect(await get()).toBeInstanceOf(OpenSSL.SSL.SSLError);
      }
      expect(received()).toBe("");
    },
  );

  it("resume the session of an accepted chain without verifying it again", async () => {
    const verifyCallback = vi.fn((ok: boolean) => ok);
    const { get } = await start({ verifyCallback }, { maxVersion: "TLSv1.2" });
    expect(await get()).toBe("200");
    const calls = verifyCallback.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    expect(await get()).toBe("200");
    expect(verifyCallback).toHaveBeenCalledTimes(calls);
  });
});

describe("SSLContext#ca_path", () => {
  it("may name a directory that does not exist", async () => {
    expect((await handshake([mid.cert], { caPath: "/nonexistent" })).message).toBe("ok");
  });
});
