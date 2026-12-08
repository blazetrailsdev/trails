import { randomInt } from "node:crypto";
import { createServer, type Server as NetServer, type Socket } from "node:net";
import { createSecureContext, TLSSocket, type SecureContext } from "node:tls";
import { OpenSSL } from "@blazetrails/ruby-compat";
import {
  Certificate,
  ExtensionFactory,
  Name,
  RSA,
  SSLContext,
  type Extension,
} from "@blazetrails/ruby-compat/openssl";
import { HTTP } from "@blazetrails/ruby-compat/net/http";

/**
 * Campfire's `PushServiceTestHelper`: a push service on 127.0.0.1 for delivery tests, TLS with a
 * certificate for HOST from a test CA the process trusts, HTTP/1.1 keep-alive. HOST doesn't resolve,
 * so a delivery that looked it up instead of using its pinned address would fail.
 */
export const HOST = "push.test";
export const IP = "127.0.0.1";

type HangUp = "fin" | "close_notify" | null;

type ServerOptions = {
  status?: string;
  hangUpAfterResponse?: HangUp;
  dropRequest?: (number: number) => boolean;
  certificate?: (connection: number) => string;
};

const SHA256 = OpenSSL.Digest.SHA256;

function sign(
  {
    subject,
    key,
    caKey,
    ca = null,
  }: { subject: string; key: RSA; caKey: RSA; ca?: Certificate | null },
  extensions: (factory: ExtensionFactory) => Extension[],
): Certificate {
  const certificate = new Certificate();
  certificate.version = 2;
  certificate.serial = randomInt(1, 2 ** 47);
  certificate.subject = Name.parse(subject);
  certificate.issuer = ca ? ca.subject : certificate.subject;
  certificate.publicKey = key;
  certificate.notBefore = new Date(Date.now() - 60_000);
  certificate.notAfter = new Date(Date.now() + 3_600_000);
  const factory = new ExtensionFactory();
  factory.subjectCertificate = certificate;
  factory.issuerCertificate = ca ?? certificate;
  for (const extension of extensions(factory)) certificate.addExtension(extension);
  return certificate.sign(caKey, SHA256);
}

let caKey: RSA | null = null;
let ca: Certificate | null = null;
const contexts = new Map<string, SecureContext>();

function authority(): { ca: Certificate; caKey: RSA } {
  if (ca === null || caKey === null) {
    caKey = RSA.generate(2048);
    ca = sign({ subject: "CN=Push service test CA", key: caKey, caKey }, (extensions) => [
      extensions.createExtension("basicConstraints", "CA:TRUE", true),
      extensions.createExtension("keyUsage", "keyCertSign", true),
    ]);
    SSLContext.DEFAULT_CERT_STORE.addCert(ca.toPem());
  }
  return { ca, caKey };
}

export function contextFor(name: string): SecureContext {
  let context = contexts.get(name);
  if (!context) {
    const { ca, caKey } = authority();
    const key = RSA.generate(2048);
    const cert = sign({ subject: `CN=${name}`, key, caKey, ca }, (extensions) => [
      extensions.createExtension("subjectAltName", `DNS:${name}`),
    ]);
    context = createSecureContext({ key: key._privateKeyPem!, cert: cert.toPem() });
    contexts.set(name, context);
  }
  return context;
}

export class Server {
  port = 0;
  private status: string;
  private hangUpAfterResponse: HangUp;
  private dropRequest: (number: number) => boolean;
  private certificate: (connection: number) => string;
  private _connections = 0;
  private _requests: string[] = [];
  private closed: boolean[] = [];
  private waiters: ((value: boolean) => void)[] = [];
  private listener: NetServer;
  private sockets = new Set<Socket>();

  constructor({
    status = "201 Created",
    hangUpAfterResponse = null,
    dropRequest = () => false,
    certificate = () => HOST,
  }: ServerOptions = {}) {
    this.status = status;
    this.hangUpAfterResponse = hangUpAfterResponse;
    this.dropRequest = dropRequest;
    this.certificate = certificate;
    this.listener = createServer((socket) => this.serve(socket));
  }

  async start(): Promise<this> {
    await new Promise<void>((resolve) => this.listener.listen(0, IP, resolve));
    this.port = (this.listener.address() as { port: number }).port;
    return this;
  }

  get connections(): number {
    return this._connections;
  }

  get requests(): string[] {
    return [...this._requests];
  }

  /** Whether a connection to it closed, waiting for that up to the given seconds. */
  async isHungUp({ within = 5 }: { within?: number } = {}): Promise<boolean> {
    if (this.closed.length > 0) return this.closed.shift()!;
    return await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        resolve(false);
      }, within * 1000);
      const waiter = (value: boolean) => {
        clearTimeout(timer);
        resolve(value);
      };
      this.waiters.push(waiter);
    });
  }

  async stop(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    await new Promise<void>((resolve) => this.listener.close(() => resolve()));
  }

  private markClosed(): void {
    const waiter = this.waiters.shift();
    if (waiter) waiter(true);
    else this.closed.push(true);
  }

  private serve(socket: Socket): void {
    const connection = ++this._connections;
    this.sockets.add(socket);
    socket.once("close", () => {
      this.sockets.delete(socket);
      this.markClosed();
    });
    socket.on("error", () => {});
    const tls = new TLSSocket(socket, {
      isServer: true,
      secureContext: contextFor(this.certificate(connection)),
    });
    tls.on("error", () => socket.destroy());

    let buffer = Buffer.alloc(0);
    let done = false;
    tls.on("data", (chunk: Buffer) => {
      if (done) return;
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const end = buffer.indexOf("\r\n\r\n");
        if (end === -1) return;
        const head = buffer.subarray(0, end).toString("latin1").split("\r\n");
        const length = Number(
          head.find((h) => h.toLowerCase().startsWith("content-length:"))?.split(":", 2)[1] ?? 0,
        );
        if (buffer.length < end + 4 + length) return;
        buffer = buffer.subarray(end + 4 + length);

        this._requests.push(head[0].split(" ")[1]);
        if (this.dropRequest(this._requests.length)) {
          done = true;
          socket.end();
          return;
        }
        const response = `HTTP/1.1 ${this.status}\r\nContent-Length: 0\r\n\r\n`;
        if (this.hangUpAfterResponse === "close_notify") {
          done = true;
          tls.end(response);
          return;
        } else if (this.hangUpAfterResponse === "fin") {
          done = true;
          tls.write(response, () => socket.end());
          return;
        }
        tls.write(response);
      }
    });
  }
}

export async function withPushService(
  options: ServerOptions,
  block: (server: Server) => Promise<void>,
): Promise<void> {
  const server = await new Server(options).start();
  try {
    await block(server);
  } finally {
    await server.stop();
  }
}

/** Built as `WebPush::PersistentRequest` builds it for a delivery. */
export function pinnedConnection(server: { port: number }, ip: string = IP): HTTP {
  const http = new HTTP(HOST, server.port, null);
  http.ipaddr = ip;
  http.useSsl = true;
  return http;
}

export function pushRequest(path = "/push"): unknown {
  const request = new HTTP.Post(path);
  request.body = "payload";
  return request;
}
