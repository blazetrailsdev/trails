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
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { b } from "@blazetrails/ruby-compat/string/b";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Thread, rbFSleep, vmLeave } from "@blazetrails/ruby-compat/thread";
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
  Threads?: string;
  /** @noRailsEquivalent PERMANENT */
  minThreads?: number;
  /** @noRailsEquivalent PERMANENT */
  maxThreads?: number;
  /** @noRailsEquivalent PERMANENT */
  firstDataTimeout?: number;
  /** @noRailsEquivalent PERMANENT */
  forceShutdownAfter?: number;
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
const unhijacked = new Map<HttpSocket, Thread | null>();

/** @noRailsEquivalent PERMANENT */
const hijackedSockets = new WeakMap<HttpSocket, Thread | null>();

/** @noRailsEquivalent PERMANENT */
const handlers = new WeakMap<HttpServer, Node>();

/** @noRailsEquivalent PERMANENT */
let halting = false;

/** @noRailsEquivalent PERMANENT */
let stopping: Promise<unknown> | null = null;

/** @noRailsEquivalent PERMANENT */
const listeners = new WeakMap<HttpServer, HttpServer[]>();

/** @noRailsEquivalent PERMANENT */
class _ForceShutdown extends RuntimeError {}

/** @noRailsEquivalent PERMANENT */
const SHUTDOWN_GRACE_TIME = 5;

/** @noRailsEquivalent PERMANENT */
class _Automaton {
  readonly #pool: _ThreadPool;
  readonly #timeout: number;
  readonly #threadName: string;
  readonly #message: "trim" | "reap";
  #running = false;
  #thread: Thread<Promise<void>> | null = null;

  /** @noRailsEquivalent PERMANENT */
  constructor(pool: _ThreadPool, timeout: number, threadName: string, message: "trim" | "reap") {
    this.#pool = pool;
    this.#timeout = timeout;
    this.#threadName = threadName;
    this.#message = message;
  }

  /** @noRailsEquivalent PERMANENT */
  startBang(): void {
    this.#running = true;
    this.#thread = new Thread(async () => {
      Thread.current().holdsProcess = false;
      Thread.current().name = this.#threadName;
      while (this.#running) {
        this.#pool[this.#message]();
        await rbFSleep(this.#timeout);
      }
    });
  }

  /** @noRailsEquivalent PERMANENT */
  stop(): void {
    this.#running = false;
    this.#thread!.wakeup();
  }
}

/** @perf 7us — PERMANENT */
class _ThreadPool {
  /** @noRailsEquivalent PERMANENT */
  spawned = 0;
  /** @noRailsEquivalent PERMANENT */
  waiting = 0;
  /** @noRailsEquivalent PERMANENT */
  trimRequested = 0;
  /** @noRailsEquivalent PERMANENT */
  min: number;
  /** @noRailsEquivalent PERMANENT */
  max: number;
  /** @noRailsEquivalent PERMANENT */
  checkIn: (() => void) | null = null;
  readonly #todo = new Queue<(() => Promise<void>) | null>();
  readonly #name: string;
  #processors: Thread<Promise<void>>[] = [];
  #autoTrim: _Automaton | null = null;
  #reaper: _Automaton | null = null;
  #shutdown = false;
  #forceShutdown = false;
  #backlogMax = 0;
  readonly #shutdownGraceTime: number;

  /** @noRailsEquivalent PERMANENT */
  constructor(
    name: string,
    options: { minThreads: number; maxThreads: number; poolShutdownGraceTime?: number },
  ) {
    this.#name = name;
    this.#shutdownGraceTime = options.poolShutdownGraceTime ?? SHUTDOWN_GRACE_TIME;
    this.min = options.minThreads;
    this.max = options.maxThreads;
    for (let i = 0; i < this.min; i++) this.#spawnThread();
  }

  /** @noRailsEquivalent PERMANENT */
  stats(): Record<string, number> {
    const temp = this.#backlogMax;
    this.#backlogMax = 0;
    return {
      backlog: this.#todo.length,
      running: this.spawned,
      poolCapacity: this.poolCapacity,
      busyThreads: this.spawned - this.waiting + this.#todo.length,
      ioThreads: 0,
      backlogMax: temp,
    };
  }

  /** @noRailsEquivalent PERMANENT */
  get poolCapacity(): number {
    return Math.max(this.waiting + (this.max - this.spawned), 0);
  }

  /** @inventedArm for — PERMANENT */
  #spawnThread(): void {
    this.spawned += 1;
    new Thread(this, this.spawned, async (_pool: _ThreadPool, spawned: number) => {
      Thread.current().name = `${this.#name} tp ${String(spawned).padStart(3, "0")}`;
      const processor = Thread.current() as Thread<Promise<void>>;
      this.#processors.push(processor);
      const todo = this.#todo;
      while (true) {
        let work: (() => Promise<void>) | null = null;
        while (work == null) {
          if (!todo.isEmpty()) {
            work = todo.pop(true);
            continue;
          }
          if (this.trimRequested > 0) {
            this.trimRequested -= 1;
            this.spawned -= 1;
            this.#processors = this.#processors.filter((t) => t !== processor);
            return;
          }
          this.waiting += 1;
          try {
            work = await todo.pop();
          } finally {
            this.waiting -= 1;
          }
        }
        try {
          await work();
        } finally {
          const thread = Thread.current();
          for (const key of thread.keys()) thread.set(key, null);
        }
        if (!processor.isAlive()) {
          this.reap();
          return;
        }
        try {
          this.checkIn?.();
        } catch (error) {
          stderr.write(
            `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
          );
        }
      }
    });
  }

  push(work: () => Promise<void>): this {
    if (this.#shutdown) throw new RuntimeError("Unable to add work while shutting down");
    this.#todo.push(work);
    const t = this.#todo.length;
    if (t > this.#backlogMax) this.#backlogMax = t;
    if (this.waiting < this.#todo.length && this.spawned < this.max) this.#spawnThread();
    return this;
  }

  /** @noRailsEquivalent PERMANENT */
  spawnThreadIfNeeded(): void {
    if (this.waiting < this.#todo.length && this.spawned < this.max) this.#spawnThread();
  }

  /** @noRailsEquivalent PERMANENT */
  trim(force = false): void {
    const free = this.waiting - this.#todo.length;
    if ((force || free > 0) && this.spawned - this.trimRequested > this.min) {
      this.trimRequested += 1;
      if (this.waiting > 0) this.#todo.push(null);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  reap(): void {
    const deadProcessors = this.#processors.filter((t) => !t.isAlive());
    this.#processors = this.#processors.filter((t) => t.isAlive());
    this.spawned -= deadProcessors.length;
    deadProcessors.forEach(() => this.spawnThreadIfNeeded());
  }

  /** @noRailsEquivalent PERMANENT */
  autoTrimBang(timeout: number = DEFAULTS.autoTrimTime): void {
    this.#autoTrim = new _Automaton(this, timeout, `${this.#name} tp trim`, "trim");
    this.#autoTrim.startBang();
  }

  /** @noRailsEquivalent PERMANENT */
  autoReapBang(timeout: number = DEFAULTS.reapingTime): void {
    this.#reaper = new _Automaton(this, timeout, `${this.#name} tp reap`, "reap");
    this.#reaper.startBang();
  }

  /** @noRailsEquivalent PERMANENT */
  async withForceShutdown<T>(block: () => T | Promise<T>): Promise<T> {
    const t = Thread.current();
    if (this.#forceShutdown) throw new _ForceShutdown();
    t.set("withForceShutdown", true);
    try {
      return await block();
    } finally {
      t.set("withForceShutdown", null);
      if (this.#forceShutdown) await vmLeave(() => {});
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async shutdown(timeout: number): Promise<void> {
    this.#shutdown = true;
    this.trimRequested = this.spawned;
    this.#todo.close();
    this.#autoTrim?.stop();
    this.#reaper?.stop();
    const join = async (innerTimeout: number | null): Promise<void> => {
      const start = Process.clockGettime(Process.CLOCK_MONOTONIC);
      while (this.#processors.length > 0) {
        const elapsed = Process.clockGettime(Process.CLOCK_MONOTONIC) - start;
        const remaining = innerTimeout === null ? null : innerTimeout - elapsed;
        if (remaining !== null && remaining <= 0) return;
        if ((await this.#processors[0].join(remaining)) === null) return;
        this.reap();
      }
    };
    if (timeout === -1) {
      await join(null);
    } else {
      await join(timeout);
      this.#forceShutdown = true;
      for (const t of this.#processors) {
        if (t.get("withForceShutdown") === true) t.raise(_ForceShutdown);
      }
      await join(this.#shutdownGraceTime);
      for (const t of this.#processors) t.kill();
      await join(1);
    }
    this.spawned = 0;
    this.#processors = [];
  }
}

/** @noRailsEquivalent PERMANENT */
export class Node {
  /** @noRailsEquivalent PERMANENT */
  static server: HttpServer | null = null;

  /** @noRailsEquivalent PERMANENT */
  readonly app: RackApp | RackMiddleware;

  /** @noRailsEquivalent PERMANENT */
  readonly threadPool: _ThreadPool;

  /** @noRailsEquivalent PERMANENT */
  readonly firstDataTimeout: number;

  readonly #forceShutdownAfter: number;
  readonly #outstanding = new Map<HttpSocket, number>();

  #requestsCount = 0;

  /** @noRailsEquivalent PERMANENT */
  constructor(
    app: RackApp | RackMiddleware,
    options: {
      minThreads?: number;
      maxThreads?: number;
      firstDataTimeout?: number;
      forceShutdownAfter?: number;
      poolShutdownGraceTime?: number;
    } = {},
  ) {
    this.app = app;
    this.firstDataTimeout = options.firstDataTimeout ?? DEFAULTS.firstDataTimeout;
    this.#forceShutdownAfter = options.forceShutdownAfter ?? DEFAULTS.forceShutdownAfter;
    this.threadPool = new _ThreadPool("trails", {
      minThreads: options.minThreads ?? DEFAULTS.minThreads,
      maxThreads: options.maxThreads ?? DEFAULTS.maxThreads,
      poolShutdownGraceTime: options.poolShutdownGraceTime,
    });
  }

  /** @noRailsEquivalent PERMANENT */
  stats(): Record<string, number> {
    return {
      ...this.threadPool.stats(),
      maxThreads: this.threadPool.max,
      requestsCount: this.#requestsCount,
    };
  }

  /** @perf 7us — PERMANENT */
  private _process(socket: HttpSocket | null, work: () => Promise<void>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.threadPool.push(() => {
        const thread = Thread.current();
        return work()
          .then(resolve, (error) => (thread.isAlive() ? reject(error) : resolve()))
          .finally(() => {
            if (socket === null) return;
            if (hijackedSockets.has(socket)) hijackedSockets.set(socket, null);
            if (unhijacked.has(socket)) unhijacked.set(socket, null);
          });
      });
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
    await Node.#stopped;
    await stopping;
  }

  /** @noRailsEquivalent PERMANENT */
  static async start(app: RackApp | RackMiddleware, options: Options = {}): Promise<HttpServer> {
    let { persistentTimeout, minThreads, maxThreads, firstDataTimeout, forceShutdownAfter } =
      options;
    let launcher: Launcher | null = null;
    const halt = (): Promise<void> => {
      halting = true;
      for (const socket of handler.#outstanding.keys()) {
        if (!hijackedSockets.has(socket)) continue;
        socket.destroy();
        hijackedSockets.get(socket)?.kill();
      }
      return Node.shutdown();
    };
    if (Cluster.workerIndex() === null) {
      const configFiles = await DSL.configFiles(options);
      const dsl = new DSL();
      for (const f of configFiles) await dsl.loadFrom(f);
      if (options.Threads != null) {
        const [min, max] = stringSplit(options.Threads, ":", 2);
        dsl.threads(min, max ?? null);
        ({ minThreads, maxThreads } = dsl.options);
      }
      if ((dsl.options.workers ?? 0) > 0) {
        const { config, Port, Host, pid } = options;
        exec(
          {
            RACKUP_CLUSTER: JSON.stringify({
              configFiles,
              pid,
              rackup: {
                config,
                Port,
                Host,
                persistentTimeout,
                minThreads,
                maxThreads,
                firstDataTimeout,
                forceShutdownAfter,
              },
            }),
          },
          RbConfig.ruby(),
          ...rbExecArgv(),
          new URL("./node/cluster-master.js", import.meta.url).pathname,
        );
      }
      persistentTimeout ??= dsl.options.persistentTimeout;
      minThreads ??= dsl.options.minThreads;
      maxThreads ??= dsl.options.maxThreads;
      firstDataTimeout ??= dsl.options.firstDataTimeout;
      forceShutdownAfter ??= dsl.options.forceShutdownAfter;

      const events = new Events();
      launcher = {
        options: dsl.options,
        events,
        logWriter: new LogWriter(),
        restart: async () => {
          await events.fireBeforeRestart();
          await (stopping = halt());
          const argv = options.restartCmd?.split(/\s+/) ?? [
            RbConfig.ruby(),
            ...rbExecArgv(),
            rbProgname(),
            ...ARGV,
          ];
          exec(...(argv as [string, ...string[]]));
        },
      };
      const plugins = new PluginLoader();
      for (const name of dsl.options.plugins ?? []) await plugins.create(name);
      await plugins.fireStarts(launcher);
    }
    const handler = new Node(app, {
      minThreads,
      maxThreads,
      firstDataTimeout,
      forceShutdownAfter,
    });
    const outstanding = handler.#outstanding;
    const http = await getHttpAsync();
    const server = http.createServer((req, res) => {
      const socket = req.socket as HttpSocket;
      outstanding.set(socket, (outstanding.get(socket) ?? 0) + 1);
      socket.setTimeout?.(0);
      res.on("close", () => {
        const count = outstanding.get(socket)! - 1;
        if (!socket.destroyed) outstanding.set(socket, count);
        if (count === 0 && !server.listening) socket.destroySoon();
      });
      handler.service(req, res).catch((error: unknown) => {
        stderr.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
        if (res.writableEnded) return;
        if (res.headersSent) {
          res.socket?.destroy();
          return;
        }
        const isForced = error instanceof _ForceShutdown;
        if (isForced) stdout.write("Detected force shutdown of a thread\n");
        res.writeHead(isForced ? 503 : 500, { "content-length": "0" });
        res.end();
      });
    });
    server.keepAliveTimeout = (persistentTimeout ?? DEFAULTS.persistentTimeout) * 1000;
    server.headersTimeout = server.keepAliveTimeout + 1000;
    server.on("connection", (socket) => {
      outstanding.set(socket, 0);
      socket.setTimeout?.(Math.max(handler.firstDataTimeout * 1000, 1));
      socket.on("close", () => {
        outstanding.delete(socket);
      });
    });
    server.on("upgrade", (req, socket, head) => {
      const tcp = req.socket as HttpSocket;
      outstanding.set(tcp, 1);
      tcp.setTimeout?.(0);
      handler.upgrade(req, socket, head).catch((error: unknown) => {
        stderr.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
        socket.destroy();
      });
    });
    Node.server = server;
    handlers.set(server, handler);
    halting = false;
    stopping = null;
    let isStopping = false;
    const stop = (): void => {
      if (isStopping) return;
      isStopping = true;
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
        handler.threadPool.autoReapBang();
        if (handler.threadPool.min !== handler.threadPool.max) handler.threadPool.autoTrimBang();
        for (const io of [server, ...ios]) {
          const { address, port } = io.address() as { address: string; port: number };
          const addr = address.includes(":") ? `[${address}]` : address;
          stdout.write(`* Listening on http://${addr}:${port}\n`);
        }
        const { workerCheckInterval } = (rbForkPayload() ?? {}) as { workerCheckInterval?: number };
        if (workerCheckInterval != null) {
          const [, io] = rbForkedPipe(0);
          let last = Process.clockGettime(Process.CLOCK_MONOTONIC);
          const ping = (): boolean => {
            last = Process.clockGettime(Process.CLOCK_MONOTONIC);
            try {
              const hsh = Object.entries(handler.stats());
              io.write(`p${Process.pid}{ ${hsh.map(([k, v]) => `"${k}":${v}`).join(", ")} }\n`);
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
  static validOptions(): Record<string, string> {
    return {
      "Host=HOST": "Hostname to listen on (default: localhost)",
      "Port=PORT": "Port to listen on (default: 8080)",
      "Threads=MIN:MAX": `min:max threads to use (default ${DEFAULTS.minThreads}:${DEFAULTS.maxThreads})`,
    };
  }

  /** @noRailsEquivalent PERMANENT */
  static async shutdown(): Promise<void> {
    const server = Node.server;
    if (!server) return Node.#stopped;
    Node.server = null;
    return (Node.#stopped = (async () => {
      for (const [socket, thread] of unhijacked) {
        socket.destroy();
        thread?.kill();
      }
      unhijacked.clear();
      const handler = handlers.get(server)!;
      handler.threadPool.reap();
      const start = Process.clockGettime(Process.CLOCK_MONOTONIC);
      const closing = [server, ...(listeners.get(server) ?? [])].map(async (io) => {
        await new Promise<void>((resolve, reject) => {
          io.close((error) => (error ? reject(error) : resolve()));
        });
      });
      const closed = new Thread(async () => void (await Promise.all(closing)));
      await Thread.pass();
      for (const [socket, count] of handler.#outstanding) {
        if (count > 0) continue;
        if (socket.bytesRead === 0) socket.destroy();
        else socket.setTimeout?.(Math.max(handler.firstDataTimeout * 1000, 1));
      }
      let timeout = handler.#forceShutdownAfter;
      await closed.join(timeout === -1 ? null : timeout);
      if (timeout !== -1) {
        timeout -= Process.clockGettime(Process.CLOCK_MONOTONIC) - start;
        timeout = Math.max(timeout, 0);
      }
      await new Thread(async () => handler.threadPool.shutdown(timeout)).value();
      for (const socket of handler.#outstanding.keys()) socket.destroySoon();
      await closed.join(1);
      for (const socket of handler.#outstanding.keys()) socket.destroy();
      await closed.value();
    })());
  }

  static #stopped: Promise<void> = Promise.resolve();

  /** @noRailsEquivalent PERMANENT */
  service(req: HttpRequest, res: HttpResponse): Promise<void> {
    return this._process(res.socket ?? null, async (): Promise<void> => {
      const input = await readBody(req, res, this);
      if (input === null) return;
      this.#requestsCount += 1;
      const env = await this.requestEnv(req, new StringIO(input));
      const socket = res.socket;
      const thread = Thread.current();
      let hijacked = false;
      let io: TCPSocket | undefined;
      const release = (): TCPSocket => {
        hijacked = true;
        hijackedSockets.set(socket!, thread);
        if (halting) {
          socket!.destroy();
          thread.kill();
          this.threadPool.reap();
        }
        return (io ??= new TCPSocket(socket!));
      };
      env[RACK_IS_HIJACK] = socket != null;
      if (env[RACK_IS_HIJACK]) env[RACK_HIJACK] = release;

      let closing: Promise<void> | null = null;
      try {
        const [status, headers, body] = await this.threadPool.withForceShutdown(
          () => rbProcCall(this.app, env) as Promise<RackResponse>,
        );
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
        if (!hijacked || !thread.isAlive()) throw error;
        stderr.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
      }
    });
  }

  /** @noRailsEquivalent PERMANENT */
  upgrade(req: HttpRequest, socket: HttpSocket, head: Uint8Array): Promise<void> {
    const tcp = req.socket as HttpSocket;
    const discard = (): void => {
      socket.destroy();
    };
    const onTimeout = (): void => {
      if (tcp.writableEnded) return;
      socket.write(responseHead(408, { "content-length": "0" }));
      tcp.destroySoon();
    };
    socket.on("error", discard);
    return this._process(tcp, async (): Promise<void> => {
      if (socket.destroyed) return;
      let hijacked = false;
      let finished = false;
      let started = false;
      const thread = Thread.current();
      let io: TCPSocket | undefined;
      const release = (): void => {
        hijacked = true;
        hijackedSockets.set(tcp, thread);
        unhijacked.delete(tcp);
        if (halting) {
          socket.destroy();
          thread.kill();
          this.threadPool.reap();
        }
        socket.removeListener("error", discard);
        io ??= new TCPSocket(socket);
      };
      unhijacked.set(tcp, thread);
      tcp.on("close", () => {
        unhijacked.delete(tcp);
      });

      try {
        const length = Number(header(req, "content-length") ?? 0);
        let input: string | Uint8Array = "";
        if (!(length > 0)) {
          if (head.length > 0) socket.unshift(head);
        } else {
          if (length > MAX_BODY_SIZE) throw new Error("Request body too large");
          req.setTimeout?.(Math.max(this.firstDataTimeout * 1000, 1), onTimeout);
          tcp.setTimeout?.(Math.max(this.firstDataTimeout * 1000, 1), onTimeout);
          const parsed: Uint8Array[] = [];
          await new Promise<void>((resolve, reject) => {
            const onData = (chunk: Uint8Array): void => {
              parsed.push(chunk);
            };
            const onClose = (): void => {
              req.removeListener("data", onData);
              reject(new EOFError("end of file reached"));
            };
            req.on("data", onData);
            socket.on("close", onClose);
            req.once("end", () => {
              req.removeListener("data", onData);
              socket.removeListener("close", onClose);
              resolve();
            });
            req.once("error", (error) => {
              req.removeListener("data", onData);
              socket.removeListener("close", onClose);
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
          tcp.setTimeout?.(0, onTimeout);
          input = bodyBytes;
        }
        finished = true;
        this.#requestsCount += 1;
        const env = await this.requestEnv(req, new StringIO(input));
        env[RACK_IS_HIJACK] = true;
        env[RACK_HIJACK] = (): TCPSocket => {
          release();
          return io!;
        };

        const [status, headers, body] = await this.threadPool.withForceShutdown(
          () => rbProcCall(this.app, env) as Promise<RackResponse>,
        );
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
          tcp.destroySoon();
        } finally {
          await closeBody(body);
        }
      } catch (error) {
        if (!thread.isAlive()) return;
        if (!finished && error instanceof EOFError) return void tcp.destroySoon();
        stderr.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
        if (hijacked) return;
        if (socket.writableEnded) return;
        if (started) return void socket.destroy();
        const isForced = error instanceof _ForceShutdown;
        if (isForced) stdout.write("Detected force shutdown of a thread\n");
        socket.write(responseHead(isForced ? 503 : 500, { "content-length": "0" }));
        tcp.destroySoon();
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

async function readBody(
  req: HttpRequest,
  res: HttpResponse,
  { firstDataTimeout, threadPool }: Node,
): Promise<Uint8Array | null> {
  const finish = (): Promise<Uint8Array | null> =>
    new Promise((resolve, reject) => {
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
  if (req.headers["content-length"] == null && req.headers["transfer-encoding"] == null) {
    return finish();
  }
  const timeout = (): void => {
    if (res.headersSent) return;
    res.writeHead(408, { "content-length": "0", connection: "close" });
    res.end();
  };
  let disarm = (): void => {};
  try {
    const { body } = await threadPool.withForceShutdown(() =>
      Thread.blockingRegion<{ body: Promise<Uint8Array | null> | null }>((wake) => {
        let timer: ReturnType<typeof setTimeout>;
        const arm = (): void => {
          clearTimeout(timer);
          const isQueued = res.socket === null;
          timer = setTimeout(() => {
            if (isQueued) return arm();
            timeout();
            wake({ body: null });
          }, firstDataTimeout * 1000);
        };
        disarm = () => {
          clearTimeout(timer);
          req.removeListener("data", arm);
        };
        arm();
        req.on("data", arm);
        const body = finish();
        const finished = (): void => wake({ body });
        body.then(finished, finished);
        return () => {};
      }),
    );
    return await body;
  } catch (error) {
    if (!(error instanceof _ForceShutdown)) throw error;
    timeout();
    return null;
  } finally {
    disarm();
  }
}

Handler.Node = Node;
Handler.register("node", Node);
