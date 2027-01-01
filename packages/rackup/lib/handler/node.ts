import { hashAref, keys } from "@blazetrails/ruby-compat/hash";
import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { getHttpAsync } from "@blazetrails/ruby-compat/http-adapter";
import { STDERR } from "@blazetrails/ruby-compat/io";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { rbForkPayload, rbForkedPipe } from "@blazetrails/ruby-compat/kernel-fork";
import { rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import {
  ARGV,
  exec,
  exit,
  stderr,
  stdout,
  rbExecArgv,
  rbProgname,
  trap,
} from "@blazetrails/ruby-compat/process-adapter";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";
import { Socket, TCPSocket } from "@blazetrails/ruby-compat/socket";
import { b } from "@blazetrails/ruby-compat/string/b";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Thread, rbFSleep } from "@blazetrails/ruby-compat/thread";
import type {
  HttpRequest,
  HttpResponse,
  HttpServer,
  HttpSocket,
} from "@blazetrails/ruby-compat/http-adapter";
import {
  HTTPS,
  PATH_INFO,
  QUERY_STRING,
  RACK_ERRORS,
  RACK_HIJACK,
  RACK_INPUT,
  RACK_IS_HIJACK,
  RACK_URL_SCHEME,
  REQUEST_METHOD,
  REQUEST_PATH,
  SCRIPT_NAME,
  SERVER_NAME,
  SERVER_PORT,
  SERVER_PROTOCOL,
  SET_COOKIE,
  STATUS_WITH_NO_ENTITY_BODY,
  HTTP_STATUS_CODES,
  RELEASE,
} from "@blazetrails/rack";
import type { RackApp, RackEnv, RackMiddleware, RackResponse } from "@blazetrails/rack";
import { Handler } from "../handler.js";
import { Cluster } from "../cluster.js";
import { DEFAULTS, DSL } from "../dsl.js";
import { Events, type Launcher, LogWriter, PluginLoader, Plugins } from "../plugin.js";

/** @noRailsEquivalent PERMANENT */
export interface Options {
  /** @noRailsEquivalent PERMANENT */
  Port?: number;
  /** @noRailsEquivalent PERMANENT */
  Host?: string;
  /** @noRailsEquivalent PERMANENT */
  persistentTimeout?: number;
  /** @noRailsEquivalent PERMANENT */
  config?: string;
  /** @noRailsEquivalent PERMANENT */
  configFiles?: string | string[];
  /** @noRailsEquivalent PERMANENT */
  environment?: string;
  /** @noRailsEquivalent PERMANENT */
  pid?: string | null;
  /** @noRailsEquivalent PERMANENT */
  restartCmd?: string;
}

/** @noRailsEquivalent PERMANENT */
const unhijacked = new Set<HttpSocket>();

/** @noRailsEquivalent PERMANENT */
const hijackedSockets = new WeakSet<HttpSocket>();

/** @noRailsEquivalent PERMANENT */
let halting = false;

/** @noRailsEquivalent PERMANENT */
let stopping: Promise<unknown> | null = null;

/** @noRailsEquivalent PERMANENT */
const listeners = new WeakMap<HttpServer, HttpServer[]>();

/** @perf 7us — PERMANENT */
class _ThreadPool {
  /** @noRailsEquivalent PERMANENT */
  spawned = 0;
  /** @noRailsEquivalent PERMANENT */
  waiting = 0;
  /** @noRailsEquivalent PERMANENT */
  min: number;
  /** @noRailsEquivalent PERMANENT */
  max: number;
  /** @noRailsEquivalent PERMANENT */
  checkIn: (() => void) | null = null;
  readonly #todo = new Queue<() => Promise<void>>();
  readonly #name: string;
  readonly #processors: Thread<Promise<void>>[] = [];

  /** @noRailsEquivalent PERMANENT */
  constructor(name: string, options: { minThreads: number; maxThreads: number }) {
    this.#name = name;
    this.min = options.minThreads;
    this.max = options.maxThreads;
    for (let i = 0; i < this.min; i++) this.#spawnThread();
  }

  /** @inventedArm for — PERMANENT */
  #spawnThread(): void {
    this.spawned += 1;
    const processor = new Thread(
      this,
      this.spawned,
      async (_pool: _ThreadPool, spawned: number) => {
        Thread.current().name = `${this.#name} tp ${String(spawned).padStart(3, "0")}`;
        const todo = this.#todo;
        while (true) {
          this.waiting += 1;
          let work: (() => Promise<void>) | null;
          try {
            work = await todo.pop();
          } finally {
            this.waiting -= 1;
          }
          if (work == null) return;
          try {
            await work();
          } finally {
            const thread = Thread.current();
            for (const key of thread.keys()) thread.set(key, null);
          }
          try {
            this.checkIn?.();
          } catch (error) {
            stderr.write(
              `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
            );
          }
        }
      },
    );
    this.#processors.push(processor);
  }

  push(work: () => Promise<void>): this {
    this.#todo.push(work);
    if (this.waiting < this.#todo.length && this.spawned < this.max) this.#spawnThread();
    return this;
  }
}

/** @noRailsEquivalent PERMANENT */
export class Node {
  /** @noRailsEquivalent PERMANENT */
  static server: HttpServer | null = null;

  /** @noRailsEquivalent PERMANENT */
  readonly app: RackApp | RackMiddleware;

  /** @noRailsEquivalent PERMANENT */
  readonly threadPool = new _ThreadPool("trails", { minThreads: 0, maxThreads: 5 });

  /** @noRailsEquivalent PERMANENT */
  constructor(app: RackApp | RackMiddleware) {
    this.app = app;
  }

  /** @perf 7us — PERMANENT */
  private _process(work: () => Promise<void>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.threadPool.push(() => work().then(resolve, reject));
    });
  }

  /** @noRailsEquivalent PERMANENT */
  static async run(
    app: RackApp | RackMiddleware,
    options: Options = {},
    block: ((server: HttpServer) => unknown) | null = null,
  ): Promise<void> {
    const server = await Node.start(app, options);
    const closed = new Promise<void>((resolve) => server.on("close", resolve));
    await block?.(server);
    await closed;
    await stopping;
  }

  /** @noRailsEquivalent PERMANENT */
  static async start(app: RackApp | RackMiddleware, options: Options = {}): Promise<HttpServer> {
    let persistentTimeout = options.persistentTimeout;
    let launcher: Launcher | null = null;
    const connections = new Set<HttpSocket>();
    const halt = (): Promise<void> => {
      halting = true;
      for (const socket of connections) if (hijackedSockets.has(socket)) socket.destroy();
      return Node.shutdown();
    };
    if (Cluster.workerIndex() === null) {
      const configFiles = await DSL.configFiles(options);
      const dsl = new DSL();
      for (const f of configFiles) await dsl.loadFrom(f);
      if ((dsl.options.workers ?? 0) > 0) {
        const { config, Port, Host, pid } = options;
        exec(
          {
            RACKUP_CLUSTER: JSON.stringify({
              configFiles,
              pid,
              rackup: { config, Port, Host, persistentTimeout },
            }),
          },
          RbConfig.ruby(),
          ...rbExecArgv(),
          new URL("./node/cluster-master.js", import.meta.url).pathname,
        );
      }
      persistentTimeout ??= dsl.options.persistentTimeout;

      const events = new Events();
      launcher = {
        options: dsl.options,
        events,
        logWriter: new LogWriter(),
        restart: async () => {
          await events.fireBeforeRestart();
          stopping = halt().then(() => {
            const argv = options.restartCmd?.split(/\s+/) ?? [
              RbConfig.ruby(),
              ...rbExecArgv(),
              rbProgname(),
              ...ARGV,
            ];
            exec(...(argv as [string, ...string[]]));
          });
          await stopping;
        },
      };
      const plugins = new PluginLoader();
      for (const name of dsl.options.plugins ?? []) await plugins.create(name);
      await plugins.fireStarts(launcher);
    }
    const handler = new Node(app);
    const http = await getHttpAsync();
    const server = http.createServer((req, res) => {
      handler.service(req, res).catch((error: unknown) => {
        stderr.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
        if (res.writableEnded) return;
        if (res.headersSent) {
          res.socket?.destroy();
          return;
        }
        res.writeHead(500, { "content-length": "0" });
        res.end();
      });
    });
    server.keepAliveTimeout = (persistentTimeout ?? DEFAULTS.persistentTimeout) * 1000;
    server.headersTimeout = server.keepAliveTimeout + 1000;
    server.on("connection", (socket) => {
      connections.add(socket);
      socket.on("close", () => {
        connections.delete(socket);
      });
    });
    server.on("upgrade", (req, socket, head) => {
      handler.upgrade(req, socket, head).catch((error: unknown) => {
        stderr.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
        socket.destroy();
      });
    });
    Node.server = server;
    halting = false;
    stopping = null;
    const stop = (): void => {
      stopping = halt()
        .then(() => launcher?.events.fireAfterStopped())
        .then(
          () => exit(),
          (error: unknown) => {
            stderr.write(
              `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
            );
            exit(false);
          },
        );
    };
    const isPlugged = launcher?.options.plugins != null;
    if (isPlugged || Cluster.workerIndex() !== null) trap("TERM", stop);
    if (isPlugged) trap("INT", stop);
    const host = options.Host ?? "localhost";
    const [address0 = host, ...addresses] =
      host === "localhost"
        ? new Set(
            Socket.ipAddressList()
              .filter((addrinfo) => addrinfo.isIpv6Loopback() || addrinfo.isIpv4Loopback())
              .map((addrinfo) => addrinfo.ipAddress),
          )
        : [host];
    const ios: HttpServer[] = [];
    const closeAll = (error: unknown): never => {
      for (const io of ios) io.close();
      throw error;
    };
    let tcpPort = options.Port ?? 8080;
    for (const ipAddress of addresses) {
      const io = http.createServer();
      io.removeAllListeners("connection");
      io.on("connection", (socket) => server.emit("connection", socket));
      ios.push(io);
      await new Promise<void>((resolve, reject) => {
        io.once("error", reject);
        io.listen(tcpPort, ipAddress, resolve);
      }).catch(closeAll);
      tcpPort = (io.address() as { port: number }).port;
    }
    listeners.set(server, ios);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(tcpPort, address0, () => {
        server.off("error", reject);
        const address = server.address();
        const port = typeof address === "object" && address !== null ? address.port : options.Port;
        stdout.write(`* Listening on http://${host}:${port}\n`);
        const { workerCheckInterval } = (rbForkPayload() ?? {}) as { workerCheckInterval?: number };
        if (workerCheckInterval != null) {
          const [, io] = rbForkedPipe(0);
          let last = Process.clockGettime(Process.CLOCK_MONOTONIC);
          const ping = (): boolean => {
            last = Process.clockGettime(Process.CLOCK_MONOTONIC);
            try {
              io.write(`p${Process.pid}\n`);
            } catch (error) {
              if (error instanceof IOError) {
                handler.threadPool.checkIn = null;
                return false;
              }
              throw error;
            }
            return true;
          };
          handler.threadPool.checkIn = () => {
            if (Process.clockGettime(Process.CLOCK_MONOTONIC) - last >= workerCheckInterval) ping();
          };
          new Thread(async () => {
            while (ping()) await rbFSleep(workerCheckInterval);
          });
        }
        resolve();
      });
    }).catch(closeAll);
    if (launcher !== null) {
      Plugins.fireBackground();
      await launcher.events.fireAfterBooted();
    }
    return server;
  }

  /** @noRailsEquivalent PERMANENT */
  static async shutdown(): Promise<void> {
    const server = Node.server;
    if (!server) return;
    Node.server = null;
    for (const socket of unhijacked) socket.destroy();
    unhijacked.clear();
    await Promise.all(
      [server, ...(listeners.get(server) ?? [])].map(
        (io) =>
          new Promise<void>((resolve, reject) => {
            io.close((error) => (error ? reject(error) : resolve()));
          }),
      ),
    );
  }

  /** @noRailsEquivalent PERMANENT */
  service(req: HttpRequest, res: HttpResponse): Promise<void> {
    return this._process(async (): Promise<void> => {
      const input = await readBody(req);
      if (input === null) return;
      const env = await this.requestEnv(req, new StringIO(input));
      const socket = res.socket;
      let hijacked = false;
      let io: TCPSocket | undefined;
      const release = (): TCPSocket => {
        hijacked = true;
        hijackedSockets.add(socket!);
        if (halting) socket!.destroy();
        return (io ??= new TCPSocket(socket!));
      };
      env[RACK_IS_HIJACK] = socket != null;
      if (env[RACK_IS_HIJACK]) env[RACK_HIJACK] = release;

      let closing: Promise<void> | null = null;
      try {
        const [status, headers, body] = await (rbProcCall(this.app, env) as Promise<RackResponse>);
        try {
          if (hijacked) return;
          const partial = hashAref(headers, RACK_HIJACK);
          if (env[RACK_IS_HIJACK] && typeof partial === "function") {
            const head = responseHead(status, sentHeaders(headers));
            const stream = release();
            stream.write(head);
            await partial(stream);
            return;
          }
          const buffered = _arrayBody(env, status, headers, body);
          const ary = buffered instanceof Promise ? await buffered : buffered;
          if (ary !== null) {
            const sent = sentHeaders(headers);
            sent["content-length"] = String(
              ary.reduce((n, chunk) => n + Buffer.byteLength(chunk), 0),
            );
            res.writeHead(status, sent);
            res.end(ary.length === 1 ? ary[0] : Buffer.concat(ary.map((c) => Buffer.from(c))));
            return;
          }
          res.writeHead(status, sentHeaders(headers));
          let wake: (() => void) | null = null;
          const onClose = (): void => {
            closing ??= closeBody(body);
            wake?.();
          };
          const onDrain = (): void => wake?.();
          res.on("close", onClose);
          res.on("drain", onDrain);
          if (res.destroyed) onClose();
          try {
            for await (const chunk of body) {
              if (hijacked) return;
              if (closing) break;
              const str = rbObjAsString(chunk);
              if (res.write(typeof str !== "string" || str.isWellFormed() ? str : b(str)) === false)
                await new Promise<void>((resolve) => (wake = resolve));
              wake = null;
            }
          } finally {
            res.removeListener("close", onClose);
            res.removeListener("drain", onDrain);
          }
          if (closing) return await closing;
          res.end();
        } finally {
          await (closing ?? closeBody(body));
        }
      } catch (error) {
        if (!hijacked) throw error;
        stderr.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
      }
    });
  }

  /** @noRailsEquivalent PERMANENT */
  upgrade(req: HttpRequest, socket: HttpSocket, head: Uint8Array): Promise<void> {
    return this._process(async (): Promise<void> => {
      let hijacked = false;
      let started = false;
      let io: TCPSocket | undefined;
      const discard = (): void => {
        socket.destroy();
      };
      const release = (): void => {
        hijacked = true;
        hijackedSockets.add(socket);
        if (halting) socket.destroy();
        unhijacked.delete(socket);
        socket.removeListener("error", discard);
        io ??= new TCPSocket(socket);
      };
      socket.on("error", discard);
      unhijacked.add(socket);
      socket.on("close", () => {
        unhijacked.delete(socket);
      });

      try {
        const length = Number(header(req, "content-length") ?? 0);
        let input: string | Uint8Array = "";
        if (!(length > 0)) {
          if (head.length > 0) socket.unshift(head);
        } else {
          if (length > MAX_BODY_SIZE) throw new Error("Request body too large");
          const parsed: Uint8Array[] = [];
          await new Promise<void>((resolve, reject) => {
            const onData = (chunk: Uint8Array): void => {
              parsed.push(chunk);
            };
            req.on("data", onData);
            req.once("end", () => {
              req.removeListener("data", onData);
              resolve();
            });
            req.once("error", (error) => {
              req.removeListener("data", onData);
              reject(error);
            });
          });
          const buffered = Buffer.concat([...parsed, head]);
          const bodyBytes = new Uint8Array(length);
          let n = Math.min(length, buffered.length);
          bodyBytes.set(buffered.subarray(0, n));
          if (buffered.length > n) socket.unshift(buffered.subarray(n));
          if (n < length) {
            await new Promise<void>((resolve, reject) => {
              const onEnd = (): void => {
                socket.removeListener("data", onData);
                socket.removeListener("end", onEnd);
                socket.removeListener("close", onEnd);
                reject(new EOFError("end of file reached"));
              };
              const onData = (chunk: Uint8Array): void => {
                const take = Math.min(length - n, chunk.length);
                bodyBytes.set(chunk.subarray(0, take), n);
                n += take;
                if (n < length) return;
                socket.pause();
                socket.removeListener("data", onData);
                socket.removeListener("end", onEnd);
                socket.removeListener("close", onEnd);
                if (take < chunk.length) socket.unshift(chunk.subarray(take));
                resolve();
              };
              socket.on("data", onData);
              socket.on("end", onEnd);
              socket.on("close", onEnd);
              socket.resume();
            });
          }
          input = bodyBytes;
        }
        const env = await this.requestEnv(req, new StringIO(input));
        env[RACK_IS_HIJACK] = true;
        env[RACK_HIJACK] = (): TCPSocket => {
          release();
          return io!;
        };

        const [status, headers, body] = await (rbProcCall(this.app, env) as Promise<RackResponse>);
        try {
          if (hijacked) return;
          const partial = hashAref(headers, RACK_HIJACK);
          if (typeof partial === "function") {
            const head = responseHead(status, sentHeaders(headers));
            started = true;
            socket.write(head);
            release();
            await (partial as (stream: TCPSocket) => unknown)(io!);
            return;
          }
          const head = responseHead(status, sentHeaders(headers));
          started = true;
          socket.write(head);
          for await (const chunk of body) {
            if (hijacked) return;
            const str = rbObjAsString(chunk);
            socket.write(typeof str !== "string" || str.isWellFormed() ? str : b(str));
          }
          socket.end();
        } finally {
          await closeBody(body);
        }
      } catch (error) {
        stderr.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
        if (hijacked) return;
        if (socket.writableEnded) return;
        if (started) socket.destroy();
        else socket.end(responseHead(500, { "content-length": "0" }));
      }
    });
  }

  /** @internal */
  private async requestEnv(
    req: HttpRequest,
    input: StringIO<string | Uint8Array>,
  ): Promise<RackEnv> {
    const env = await this.metaVars(req);
    for (const key of Object.keys(env)) {
      if (env[key] == null) delete env[key];
    }

    env[RACK_INPUT] = input;
    env[RACK_ERRORS] = STDERR;
    env[RACK_URL_SCHEME] = ["yes", "on", "1"].includes(env[HTTPS] as string) ? "https" : "http";

    env[QUERY_STRING] ??= "";
    if (req.url === "*") {
      env[PATH_INFO] = "*";
      env[REQUEST_PATH] = "*";
    } else {
      if (env[PATH_INFO] !== "") {
        const scriptNameLength = (env[SCRIPT_NAME] as string).length;
        env[PATH_INFO] = new URL(env["REQUEST_URI"] as string).pathname.slice(scriptNameLength);
      }
      env[REQUEST_PATH] ??= `${env[SCRIPT_NAME] as string}${env[PATH_INFO] as string}`;
    }
    return env;
  }

  /** @noRailsEquivalent PERMANENT */
  async metaVars(req: HttpRequest): Promise<RackEnv> {
    const scheme = req.socket.encrypted === true ? "https" : "http";
    const url = parseUri(req.url ?? "/", scheme, header(req, "host") ?? "localhost");
    const meta: RackEnv = {};

    const cl = header(req, "content-length");
    const ct = header(req, "content-type");
    if (cl !== undefined && parseInt(cl, 10) > 0) meta["CONTENT_LENGTH"] = cl;
    if (ct !== undefined) meta["CONTENT_TYPE"] = ct;
    meta["GATEWAY_INTERFACE"] = "CGI/1.1";
    meta[PATH_INFO] = url.pathname;
    meta[QUERY_STRING] = url.search.slice(1);
    meta["REMOTE_ADDR"] = req.socket.remoteAddress ?? "";
    meta["REMOTE_HOST"] = req.socket.remoteAddress ?? "";
    meta["REMOTE_USER"] = undefined;
    meta[REQUEST_METHOD] = (req.method ?? "GET").toUpperCase();
    meta["REQUEST_URI"] = url.href;
    meta[SCRIPT_NAME] = "";
    meta[SERVER_NAME] = url.hostname;
    meta[SERVER_PORT] = url.port === "" ? (scheme === "https" ? "443" : "80") : url.port;
    meta[SERVER_PROTOCOL] = `HTTP/${req.httpVersion ?? "1.1"}`;
    meta["SERVER_SOFTWARE"] = `trails/${RELEASE}`;
    if (scheme === "https") meta[HTTPS] = "on";

    for (const [key, rawValue] of Object.entries(req.headers)) {
      if (/^content-type$/i.test(key)) continue;
      if (/^content-length$/i.test(key)) continue;
      if (rawValue === undefined) continue;
      const name = `HTTP_${key.replace(/-/g, "_").toUpperCase()}`;
      meta[name] = Array.isArray(rawValue) ? rawValue.join(", ") : rawValue;
    }

    return meta;
  }
}

/** @perf 20% — PERMANENT */
function _arrayBody(
  env: RackEnv,
  status: number,
  headers: RackResponse[1],
  body: unknown,
): (string | Uint8Array)[] | null | Promise<(string | Uint8Array)[] | null> {
  if (
    env[REQUEST_METHOD] === "HEAD" ||
    status === 205 ||
    Object.hasOwn(STATUS_WITH_NO_ENTITY_BODY, status)
  ) {
    return null;
  }
  for (const key of keys(headers)) {
    const name = key.toLowerCase();
    if (name === "content-length" || name === "transfer-encoding") return null;
  }
  const toAry = (body as { toAry?: () => unknown } | null)?.toAry;
  const ary = Array.isArray(body) ? body : typeof toAry === "function" ? toAry.call(body) : null;
  return ary instanceof Promise ? ary.then(_chunks) : _chunks(ary);
}

/** @perf 20% — PERMANENT */
function _chunks(ary: unknown): (string | Uint8Array)[] | null {
  if (!Array.isArray(ary)) return null;
  for (const chunk of ary) {
    if (typeof chunk !== "string" && !(chunk instanceof Uint8Array)) return null;
  }
  return ary.map((str) => (typeof str !== "string" || str.isWellFormed() ? str : b(str)));
}

function sentHeaders(headers: RackResponse[1]): Record<string, string | string[]> {
  const sent: Record<string, string | string[]> = {};
  const latin1 = (v: unknown) =>
    v instanceof Uint8Array ? String.fromCharCode(...v) : (v as string);
  const setCookie = hashAref(headers, SET_COOKIE) as string | string[] | null;
  if (setCookie && typeof setCookie !== "function") {
    sent[SET_COOKIE] = (Array.isArray(setCookie) ? setCookie : [setCookie]).map(latin1);
  }

  for (const key of keys(headers)) {
    const value = hashAref(headers, key);
    if (key.startsWith("rack.")) continue;
    if (key === SET_COOKIE) continue;
    if (typeof value === "function") continue;
    if (value == null) continue;
    sent[key] = Array.isArray(value) ? value.map(latin1).join(", ") : latin1(value);
  }
  return sent;
}

async function closeBody(body: RackResponse[2]): Promise<void> {
  const { close, return: finish } = body as {
    close?: () => unknown;
    return?: () => Promise<unknown>;
  };
  if (close) await close.call(body);
  else if (finish) await finish.call(body);
}

function responseHead(status: number, headers: Record<string, string | string[]>): Uint8Array {
  const lines = [`HTTP/1.1 ${status} ${HTTP_STATUS_CODES[status] ?? ""}`.trimEnd()];
  let connection = false;
  for (const [key, value] of Object.entries(headers)) {
    if (!/^[\^_`a-zA-Z\-0-9!#$%&'*+.|~]+$/.test(key)) {
      throw new TypeError(`Header name must be a valid HTTP token ["${key}"]`);
    }
    if (key.toLowerCase() === "connection") connection = true;
    for (const each of Array.isArray(value) ? value : [value]) {
      if (/[^\t\x20-\x7e\x80-\xff]/.test(each)) {
        throw new TypeError(`Invalid character in header content ["${key}"]`);
      }
      lines.push(`${key}: ${each}`);
    }
  }
  if (!connection) lines.push("connection: close");
  return Uint8Array.from(`${lines.join("\r\n")}\r\n\r\n`, (c) => c.charCodeAt(0));
}

function parseUri(str: string, scheme: string, host: string): URL {
  return new URL(str.replace(/^\/+/, "/"), `${scheme}://${host}`);
}

function header(req: HttpRequest, name: string): string | undefined {
  const value = req.headers[name];
  if (value === undefined) return undefined;
  return Array.isArray(value) ? value.join(", ") : value;
}

/** @noRailsEquivalent PERMANENT */
const MAX_BODY_SIZE = 10 * 1024 * 1024;

function readBody(req: HttpRequest): Promise<Uint8Array | null> {
  return new Promise((resolve, reject) => {
    if (req.destroyed && !req.readableEnded) {
      resolve(null);
      return;
    }
    const chunks: Uint8Array[] = [];
    let totalLength = 0;
    req.on("data", (chunk) => {
      totalLength += chunk.length;
      if (totalLength > MAX_BODY_SIZE) {
        req.destroy();
        reject(new Error("Request body too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const body = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.length;
      }
      resolve(body);
    });
    req.on("error", (error) => {
      if (req.destroyed && !req.readableEnded) resolve(null);
      else reject(error);
    });
    req.on("close", () => {
      if (!req.readableEnded) resolve(null);
    });
  });
}

Handler.Node = Node;
Handler.register("node", Node);
