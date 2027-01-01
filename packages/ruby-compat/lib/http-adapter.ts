import { IOError } from "./io-error.js";
import { syncBuiltinLoader } from "./fs-adapter.js";
import { Thread } from "./thread.js";

export interface HttpRequest {
  method?: string | undefined;
  url?: string | undefined;
  httpVersion?: string | undefined;
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string | undefined; encrypted?: boolean | undefined };
  on(event: "data", listener: (chunk: Uint8Array) => void): unknown;
  on(event: "end" | "error", listener: (error: Error) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  once(event: "end" | "error", listener: (error: Error) => void): unknown;
  removeListener(event: "data", listener: (chunk: Uint8Array) => void): unknown;
  destroy(): unknown;
  readonly destroyed?: boolean | undefined;
  readonly readableEnded?: boolean | undefined;
}

export interface HttpResponse {
  readonly headersSent: boolean;
  readonly writableEnded: boolean;
  readonly destroyed: boolean;
  writeHead(status: number, headers?: Record<string, string | string[]>): unknown;
  write(chunk: string | Uint8Array): unknown;
  end(chunk?: string | Uint8Array): unknown;
  on(event: "close" | "drain", listener: () => void): unknown;
  removeListener(event: "close" | "drain", listener: () => void): unknown;
  socket?: HttpSocket | null;
}

/** @noRailsEquivalent PERMANENT */
export interface HttpSocket {
  readonly writableEnded: boolean;
  readonly writableLength: number;
  readonly writableHighWaterMark: number;
  readonly errored?: Error | null | undefined;
  write(chunk: string | Uint8Array): unknown;
  end(chunk?: string | Uint8Array): unknown;
  destroy(): unknown;
  unshift(chunk: Uint8Array): unknown;
  pause(): unknown;
  resume(): unknown;
  on(event: "data", listener: (chunk: Uint8Array) => void): unknown;
  on(event: "close" | "end" | "drain", listener: () => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  removeListener(event: "data", listener: (chunk: Uint8Array) => void): unknown;
  removeListener(event: "close" | "end" | "drain", listener: () => void): unknown;
  removeListener(event: "error", listener: (error: Error) => void): unknown;
  setNoDelay?(noDelay: boolean): unknown;
  setKeepAlive?(options: {
    enable: boolean;
    initialDelay?: number;
    interval?: number;
    count?: number;
  }): unknown;
  readonly remoteAddress?: string | undefined;
  readonly remotePort?: number | undefined;
  readonly remoteFamily?: string | undefined;
  getCipher?(): { name: string };
}

/** @noRailsEquivalent PERMANENT */
export type HttpUpgradeListener = (req: HttpRequest, socket: HttpSocket, head: Uint8Array) => void;

export interface HttpServer {
  listen(port: number, host: string, listener?: () => void): unknown;
  close(callback?: (error?: Error) => void): unknown;
  closeAllConnections(): void;
  address(): string | { port: number; address?: string } | null;
  keepAliveTimeout: number;
  headersTimeout: number;
  on(event: "upgrade", listener: HttpUpgradeListener): unknown;
  on(event: "connection", listener: (socket: HttpSocket) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  once(event: "error", listener: (error: Error) => void): unknown;
  off(event: "error", listener: (error: Error) => void): unknown;
}

/**
 * The socket `Net::BufferedIO` reads and writes (`vendor/ruby/v3.3.11/lib/net/protocol.rb:116-125`):
 * a `TCPSocket`, which `start_ssl` turns into an `OpenSSL::SSL::SSLSocket`
 * (`vendor/ruby/v3.3.11/lib/net/http.rb:1666-1676`).
 *
 * @noRailsEquivalent PERMANENT
 */
export interface HttpClientSocket {
  readNonblock(): Uint8Array | "wait_readable" | "wait_writable" | null;
  waitReadable(timeout: number | null): Promise<boolean>;
  writeNonblock(str: Uint8Array): boolean;
  waitWritable(timeout: number | null): Promise<boolean>;
  startSsl(options: HttpSslOptions): Promise<void>;
  close(): void;
  isClosed(): boolean;
  isEof(): boolean;
  inspect(): string;
  peeraddr(): [string, number, string, string];
  readonly sslVersion: string | null;
  readonly cipher: string[] | null;
}

/** @noRailsEquivalent PERMANENT */
export interface HttpDebugOutput {
  write(str: string): unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface HttpConnectOptions {
  host: string;
  port: number;
  localAddress?: string | null;
  localPort?: number | null;
}

/**
 * An address `Socket.tcp` or `UNIXSocket.new` connects to; `timeout` is in
 * seconds and raises the `Errno::ETIMEDOUT` of `Addrinfo#connect_internal`
 * (`vendor/ruby/v3.3.11/ext/socket/lib/socket.rb:57-61`).
 *
 * @noRailsEquivalent PERMANENT
 */
export interface HttpConnectSocketOptions {
  host?: string;
  port?: number;
  path?: string;
  localAddress?: string | null;
  localPort?: number | null;
  noDelay?: boolean;
  timeout?: number | null;
}

/** @noRailsEquivalent PERMANENT */
export interface HttpSslOptions {
  sslHostAddress: string | null;
  verifyPeer: boolean;
  verifyHostname: boolean;
  options?: number;
  ca?: string[] | null;
  defaultPaths?: boolean;
  cert?: string;
  key?: string;
  ciphers?: string;
  verifyPeerCb?: ((chain: Uint8Array[], hostError: string | null) => void) | null;
  verifyIdentity?: (der: Uint8Array, hostname: string) => boolean;
  minVersion?: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3";
  maxVersion?: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3";
  session?: Uint8Array | null;
  sessionNewCb?: (session: Uint8Array) => void;
  peerCertCb?: (der: Uint8Array | null) => void;
}

export interface HttpAdapter {
  createServer(handler?: (req: HttpRequest, res: HttpResponse) => void): HttpServer;
  connect?(options: HttpConnectOptions): Promise<HttpClientSocket>;
  connectSocket?(options: HttpConnectSocketOptions): Promise<HttpSocket>;
  startTls?(socket: HttpSocket, options: HttpSslOptions): { io: HttpSocket; secure: Promise<void> };
  getaddress?(host: string): Promise<string>;
  getaddrinfo?(host: string): Promise<string[]>;
  readonly rootCertificates?: readonly string[] | undefined;
}

const registry = new Map<string, HttpAdapter>();
let currentAdapterName: string | null = null;
let resolved: HttpAdapter | null = null;

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function registerHttpAdapter(name: string, adapter: HttpAdapter): void {
  registry.set(name, adapter);
  if (name === currentAdapterName) resolved = null;
}

let nodeAttempted = false;

/** @noRailsEquivalent PERMANENT */
interface NodeProcess {
  versions?: { node?: string };
}

function nodeProcess(): NodeProcess | undefined {
  return (globalThis as { process?: NodeProcess }).process;
}

type NodePeerCertificate = { raw?: Uint8Array; issuerCertificate?: NodePeerCertificate | null };

type NodeSocket = {
  once(event: string, listener: (error?: Error) => void): unknown;
  on(event: string, listener: { listener(arg?: unknown): void }["listener"]): unknown;
  removeListener(event: string, listener: { listener(arg?: unknown): void }["listener"]): unknown;
  write(chunk: Uint8Array): boolean;
  destroy(): unknown;
  readonly destroyed: boolean;
  readonly errored?: Error | null | undefined;
  readonly remoteAddress?: string | undefined;
  readonly remotePort?: number | undefined;
  readonly remoteFamily?: string | undefined;
  getProtocol?(): string | null;
  getCipher?(): { name: string };
  getPeerCertificate?(detailed?: boolean): NodePeerCertificate | null;
  isSessionReused?(): boolean;
  readonly authorizationError?: string | null;
};

type NodeHttp = {
  createServer: (handler?: (req: HttpRequest, res: HttpResponse) => void) => HttpServer;
};

type NodeNet = {
  connect(options: Record<string, unknown>): NodeSocket;
  rootCertificates?: readonly string[];
  getCACertificates?(type: "default"): string[];
  checkServerIdentity(hostname: string, cert: unknown): Error | undefined;
};

function _rootCertificates(tls: NodeNet): readonly string[] {
  return tls.getCACertificates?.("default") ?? tls.rootCertificates ?? [];
}

type NodeDns = {
  promises: {
    lookup(host: string): Promise<{ address: string }>;
    lookup(host: string, options: { all: true }): Promise<{ address: string }[]>;
  };
};

function _nodeWait(
  sock: NodeSocket,
  events: string[],
  ready: () => boolean,
  timeout: number | null,
): Promise<boolean> {
  if (ready()) return Promise.resolve(true);
  return Thread.blockingRegion((resume) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const forget = () => {
      clearTimeout(timer);
      for (const e of events) sock.removeListener(e, wake);
    };
    const done = (v: boolean) => {
      forget();
      resume(v);
    };
    const wake = () => done(true);
    for (const e of events) sock.on(e, wake);
    const expire = () => (timer = setTimeout(() => done(ready()), 0));
    if (timeout != null) timer = setTimeout(expire, timeout * 1000);
    return forget;
  });
}

/** @noRailsEquivalent PERMANENT */
class _NodeClientSocket implements HttpClientSocket {
  private readonly rbuf: Uint8Array[] = [];
  private eof = false;
  private error: Error | null = null;
  private writable = true;
  private ssl = false;
  private closed = false;
  private readonly onData = (chunk: Uint8Array) => void this.rbuf.push(chunk);
  private readonly onEnd = () => void (this.eof = true);
  private readonly onError = (e: Error) => void (this.error = e);
  private readonly onDrain = () => void (this.writable = true);

  constructor(
    private io: NodeSocket,
    private readonly tls: NodeNet,
  ) {
    this.error = io.errored ?? null;
    this.bind("on");
  }

  private bind(on: "on" | "removeListener"): void {
    this.io[on]("data", this.onData);
    this.io[on]("end", this.onEnd);
    this.io[on]("error", this.onError);
    this.io[on]("drain", this.onDrain);
  }

  readNonblock(): Uint8Array | "wait_readable" | "wait_writable" | null {
    if (this.error !== null) throw this.error;
    if (this.rbuf.length > 0) return this.rbuf.shift()!;
    return this.eof ? null : "wait_readable";
  }

  waitReadable(timeout: number | null): Promise<boolean> {
    const ready = () => this.rbuf.length > 0 || this.eof || this.error !== null;
    return _nodeWait(this.io, ["data", "end", "error", "close"], ready, timeout);
  }

  writeNonblock(str: Uint8Array): boolean {
    if (this.error !== null) throw this.error;
    return (this.writable = this.io.write(str));
  }

  waitWritable(timeout: number | null): Promise<boolean> {
    return _nodeWait(this.io, ["drain", "error", "close"], () => this.writable, timeout);
  }

  async startSsl(options: HttpSslOptions): Promise<void> {
    if (this.error !== null) throw this.error;
    this.bind("removeListener");
    const started = _nodeStartTls(this.tls, this.io, options);
    this.io = started.io;
    this.ssl = true;
    this.bind("on");
    await started.secure;
  }

  close(): void {
    this.closed = true;
    this.io.destroy();
  }

  isClosed(): boolean {
    return this.closed;
  }

  isEof(): boolean {
    return this.eof && this.rbuf.length === 0;
  }

  peeraddr(): [string, number, string, string] {
    if (this.io.destroyed) throw new IOError("closed stream");
    const addr = this.io.remoteAddress!;
    const family = this.io.remoteFamily === "IPv6" ? "AF_INET6" : "AF_INET";
    return [family, this.io.remotePort!, addr, addr];
  }

  inspect(): string {
    const name = this.ssl ? "OpenSSL::SSL::SSLSocket" : "TCPSocket";
    return `#<${name}${this.io.destroyed ? ":(closed)" : ""}>`;
  }

  get sslVersion(): string | null {
    return this.io.getProtocol?.() ?? null;
  }

  get cipher(): string[] | null {
    return this.io.getCipher !== undefined ? [this.io.getCipher().name] : null;
  }
}

/**
 * @nativeForm none
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _verifyPeerChain(io: unknown, options: HttpSslOptions): void {
  const socket = io as Required<Pick<NodeSocket, "getPeerCertificate">> & NodeSocket;
  if (options.verifyPeerCb == null || socket.isSessionReused?.()) return;
  const chain: Uint8Array[] = [];
  const seen = new Set<unknown>();
  let cert = socket.getPeerCertificate(true);
  while (cert?.raw != null && !seen.has(cert)) {
    seen.add(cert);
    chain.push(new Uint8Array(cert.raw));
    cert = cert.issuerCertificate ?? null;
  }
  options.verifyPeerCb(chain, socket.authorizationError ?? null);
}

/**
 * The host's check, replaced by {@link HttpSslOptions.verifyIdentity} where the
 * caller has one: Node reads no Common Name for an IP address, which
 * `OpenSSL::SSL.verify_certificate_identity` does
 * (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:297-304`).
 *
 * @nativeForm none
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _checkServerIdentity(
  tls: Pick<NodeNet, "checkServerIdentity">,
  options: HttpSslOptions,
  hostname: string,
  cert: unknown,
): Error | undefined {
  const { raw } = cert as NodePeerCertificate;
  if (options.verifyIdentity === undefined || raw == null) {
    return tls.checkServerIdentity(hostname, cert);
  }
  if (options.verifyIdentity(raw, hostname)) return undefined;
  return Object.assign(new Error("hostname mismatch"), { code: "HOSTNAME_MISMATCH" });
}

function _nodeStartTls(
  tls: NodeNet,
  socket: unknown,
  options: HttpSslOptions,
): { io: NodeSocket; secure: Promise<void> } {
  const { sslHostAddress } = options;
  const isIp = sslHostAddress !== null && /:|^\d+(\.\d+){3}$/.test(sslHostAddress);
  const io = tls.connect({
    socket,
    ...(sslHostAddress !== null && !isIp && { servername: sslHostAddress }),
    rejectUnauthorized: options.verifyPeer && options.verifyPeerCb == null,
    checkServerIdentity: (_host: string, cert: unknown) =>
      !options.verifyHostname || options.verifyPeerCb != null || sslHostAddress === null
        ? undefined
        : _checkServerIdentity(tls, options, sslHostAddress, cert),
    ...(options.cert !== undefined && { cert: options.cert, key: options.key }),
    ...(options.ciphers !== undefined && { ciphers: options.ciphers }),
    ...(options.ca != null && {
      ca: options.defaultPaths ? [..._rootCertificates(tls), ...options.ca] : options.ca,
    }),
    ...(options.minVersion !== undefined && { minVersion: options.minVersion }),
    ...(options.maxVersion !== undefined && { maxVersion: options.maxVersion }),
    ...(options.session != null && { session: options.session }),
  });
  let verified = false;
  if (options.sessionNewCb) {
    io.on("session", (session?: Uint8Array) => {
      if (verified) options.sessionNewCb!(session!);
    });
  }
  const secure = Thread.blockingRegion<{ raised: unknown } | null>((resume) => {
    const forget = () => {
      io.removeListener("error", onError);
      io.removeListener("secureConnect", onSecure);
    };
    const onError = (raised?: unknown) => {
      forget();
      resume({ raised });
    };
    const onSecure = () => {
      forget();
      try {
        _verifyPeerChain(io, options);
      } catch (raised) {
        io.destroy();
        resume({ raised });
        return;
      }
      verified = true;
      if (options.peerCertCb) {
        const cert = io.getPeerCertificate!();
        options.peerCertCb(cert?.raw != null ? new Uint8Array(cert.raw) : null);
      }
      resume(null);
    };
    io.on("error", onError);
    io.on("secureConnect", onSecure);
    return () => {
      forget();
      io.on("error", () => {});
    };
  }).then((failure) => {
    if (failure !== null) throw failure.raised;
  });
  return { io, secure };
}

async function _nodeConnectSocket(
  net: Pick<NodeNet, "connect">,
  options: HttpConnectSocketOptions,
): Promise<NodeSocket> {
  const connected = await Thread.blockingRegion<NodeSocket | { raised: unknown }>((resume) => {
    const io = net.connect({
      ...(options.path != null
        ? { path: options.path }
        : { host: options.host, port: options.port, noDelay: options.noDelay ?? false }),
      ...(options.localAddress != null && { localAddress: options.localAddress }),
      ...(options.localPort != null && { localPort: options.localPort }),
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (options.timeout != null) {
      const expired = () => {
        io.destroy();
        resume({
          raised: Object.assign(new Error("Connection timed out - user specified timeout"), {
            code: "ETIMEDOUT",
          }),
        });
      };
      const expire = () => (timer = setTimeout(expired, 0));
      timer = setTimeout(expire, options.timeout * 1000);
    }
    const onError = (raised?: unknown): void => {
      clearTimeout(timer);
      const { code } = (io.errored ?? {}) as { code?: unknown };
      resume(code === "ECONNRESET" ? io : { raised });
    };
    io.on("error", onError);
    io.once("connect", () => {
      clearTimeout(timer);
      io.removeListener("error", onError);
      resume(io);
    });
    return () => {
      clearTimeout(timer);
      io.destroy();
    };
  });
  if ("raised" in connected) throw connected.raised;
  return connected;
}

async function _nodeConnect(
  net: Pick<NodeNet, "connect">,
  tls: NodeNet,
  options: HttpConnectOptions,
): Promise<HttpClientSocket> {
  return new _NodeClientSocket(await _nodeConnectSocket(net, { ...options, noDelay: true }), tls);
}

function tryAutoRegisterNode(): boolean {
  if (registry.has("node")) return true;
  if (nodeAttempted) return false;
  nodeAttempted = true;
  try {
    const proc = nodeProcess();
    if (proc === undefined || !proc.versions?.node) {
      return false;
    }
    const req = syncBuiltinLoader();
    if (!req) return false;
    const http = req("node:http") as NodeHttp;
    const net = req("node:net") as Pick<NodeNet, "connect">;
    const tls = req("node:tls") as NodeNet;
    const dns = req("node:dns") as NodeDns;
    registry.set("node", {
      createServer: (handler) => http.createServer(handler),
      connect: (options) => _nodeConnect(net, tls, options),
      connectSocket: (options) =>
        _nodeConnectSocket(net, options) as Promise<unknown> as Promise<HttpSocket>,
      startTls: (socket, options) => {
        const { io, secure } = _nodeStartTls(tls, socket, options);
        return { io: io as unknown as HttpSocket, secure };
      },
      getaddress: async (host) => (await dns.promises.lookup(host)).address,
      getaddrinfo: async (host) =>
        (await dns.promises.lookup(host, { all: true })).map((ai) => ai.address),
      get rootCertificates() {
        return _rootCertificates(tls);
      },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export async function getHttpAsync(): Promise<HttpAdapter> {
  if (resolved) return resolved;
  const name = currentAdapterName;
  if (name) {
    const reg = registry.get(name);
    if (!reg) throw new Error(`HTTP adapter "${name}" is not registered.`);
    resolved = reg;
    return reg;
  }
  if (tryAutoRegisterNode()) {
    resolved = registry.get("node")!;
    return resolved;
  }
  throw new Error(
    "No HTTP adapter configured. Under ESM, import '@blazetrails/activesupport/node' from your entry point; otherwise set ActiveSupport.httpAdapter or register a custom adapter.",
  );
}

/** @noRailsEquivalent PERMANENT */
export const httpAdapterConfig = {
  /** @noRailsEquivalent PERMANENT */
  get adapter(): string | null {
    return currentAdapterName;
  },
  /** @noRailsEquivalent PERMANENT */
  set adapter(name: string | null) {
    currentAdapterName = name;
    resolved = null;
  },
};
