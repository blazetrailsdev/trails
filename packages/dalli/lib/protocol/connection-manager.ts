import type { Socket } from "node:net";
import memjs from "memjs";
import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Process } from "@blazetrails/ruby-compat/process";
import { Thread, rbFSleep } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { Dalli, DeadlineExceededError, NetworkError, RetryableNetworkError } from "../dalli.js";
import type { Deadline } from "../deadline.js";
import type { SocketType } from "./server-config-parser.js";
import type { ClientOptions } from "../client.js";

export interface MemjsResponse {
  header: { opcode: number; opaque: number; status: number; totalBodyLength: number; cas: Buffer };
  key: Buffer;
  val: Buffer;
  extras: Buffer;
}

export type ResponseHandler = ((response: MemjsResponse) => void) & {
  quiet?: boolean;
  onClosed?: () => never;
};

export interface MemjsServer {
  responseCallbacks: Record<number, unknown>;
  responseBuffer: Buffer;
  respond(response: MemjsResponse): void;
  responseHandler(data: Buffer): void;
  errorCallbacks: Record<number, unknown>;
  onResponse(seq: number, func: ResponseHandler): void;
  onError(seq: number, func: (error: Error) => void): void;
  sock(sasl: boolean, go: (socket: Socket) => void): void;
  error(err: Error): void;
  write(request: Buffer): void;
  close(): void;
}

let seq = 0;

const closed = new WeakSet<MemjsServer>();
const sockets = new WeakMap<MemjsServer, Socket>();

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function nextOpaque(): number {
  seq = (seq + 1) % 0xffffffff;
  return seq;
}

type ConnectionOptions = ClientOptions & { deadlineKey?: string };

export class ConnectionManager {
  static readonly DEFAULTS = {
    downRetryDelay: 30,
    socketTimeout: 1,
    socketMaxFailures: 2,
    socketFailureDelay: 0.1,
    keepalive: true,
    enforceReadTimeout: false,
  };

  static readonly MAX_LINE_BYTES = 8 * 1024;

  static readonly IDLE_CHECK_MS = 1000;

  static readonly WRITE_BUFFER_FLUSH_BYTES = 64 * 1024;

  hostname: string;
  port: number | null;
  socketType: SocketType;
  options: ConnectionOptions;
  sock: MemjsServer | null = null;
  /** @internal */
  private _requestSent = false;
  private _requestInProgress = false;
  /** @internal */
  private _quietResponsesPending = false;
  /** @internal */
  private _lastUsedAt = 0;
  /** @internal */
  private _failCount = 0;
  /** @internal */
  private _deadlineKey: string | undefined;
  /** @internal */
  private _deadline: Deadline | null = null;
  /** @internal */
  private _requestTimeout: number | null = null;
  /** @internal */
  private _requestTimer: ReturnType<typeof setTimeout> | undefined;
  /** @internal */
  private _replyTimer: ReturnType<typeof setTimeout> | undefined;
  /** @internal */
  private _connecting: MemjsServer | null = null;
  /** @internal */
  private _downAt: number | null = null;
  /** @internal */
  private _lastDownAt: number | null = null;
  /** @internal */
  private _msg: string | null = null;
  /** @internal */
  private _error: string | null = null;

  constructor(
    hostname: string,
    port: number | null,
    socketType: SocketType,
    clientOptions: ConnectionOptions,
  ) {
    this.hostname = hostname;
    this.port = port;
    this.socketType = socketType;
    this.options = { ...ConnectionManager.DEFAULTS, ...clientOptions };
    this._deadlineKey = this.options.deadlineKey;
  }

  get name(): string {
    if (this.socketType === "unix") return this.hostname;

    return `${this.hostname}:${this.port}`;
  }

  async establishConnection(): Promise<void> {
    Dalli.logger().debug(`Dalli::Server#connect ${this.name}`);

    try {
      this.sock = await this.memcachedSocket();
      this._lastUsedAt = Process.clockGettime(Process.CLOCK_MONOTONIC, ":millisecond");
      this._requestInProgress = false;
      this._quietResponsesPending = false;
    } catch (e) {
      if (e instanceof NotImplementedError) throw e;
      await this.errorOnRequestBang(e as Error);
    }
  }

  isReconnectDownServer(): boolean {
    if (this._lastDownAt === null) return true;

    const timeToNextReconnect =
      this._lastDownAt + (this.options.downRetryDelay as number) * 1000 - Date.now();
    if (!(timeToNextReconnect > 0)) return true;

    Dalli.logger().debug(
      `down_retry_delay not reached for ${this.name} (${(timeToNextReconnect / 1000).toFixed(3)} seconds left)`,
    );
    return false;
  }

  upBang(): void {
    this.logUpDetected();
    this.resetDownInfo();
  }

  downBang(error: Error | null = null): never {
    this.close();
    this.logDownDetected();
    this._failCount = 0;

    this._error = error?.constructor.name ?? null;
    this._msg ??= error?.message ?? null;
    this.raiseDownError();
  }

  raiseDownError(): never {
    throw new NetworkError(`${this.name} is down: ${this._error} ${this._msg}`);
  }

  get socketTimeout(): number {
    return this.options.socketTimeout as number;
  }

  confirmReadyBang(): void {
    if (this.isRequestInProgress()) this.close();
    if (this.sock === null || this._quietResponsesPending) return;

    const now = Process.clockGettime(Process.CLOCK_MONOTONIC, ":millisecond");
    const idle = now - this._lastUsedAt;
    this._lastUsedAt = now;
    if (idle >= ConnectionManager.IDLE_CHECK_MS) this.closeIfClosedByPeerBang();
  }

  closeIfClosedByPeerBang(): void {
    if (!closed.has(this.sock!)) return;

    Dalli.logger().debug(`${this.name} closed the connection while it was idle; reconnecting`);
    this.close();
  }

  close(): void {
    if (!this.sock) return;

    try {
      this.closeSocket();
    } catch {
      this.sock = null;
      this._quietResponsesPending = false;
      this.abortRequestBang();
      return;
    }
    this.sock = null;
    this._quietResponsesPending = false;
    this.abortRequestBang();
  }

  closeSocket(): void {
    this.sock!.close();
    sockets.get(this.sock!)?.destroy();
  }

  isConnected(): boolean {
    return this.sock !== null;
  }

  isQuietResponsesPending(): boolean {
    return this._quietResponsesPending;
  }

  markQuietResponsesPendingBang(): void {
    this._quietResponsesPending = true;
  }

  clearQuietResponsesPendingBang(): void {
    this._quietResponsesPending = false;
  }

  isRequestInProgress(): boolean {
    return this._requestInProgress;
  }

  startRequestBang(): void {
    if (this._requestInProgress) {
      throw new Error("[Dalli] Request already in progress. This may be a bug in Dalli.");
    }

    this._requestInProgress = true;
    this._requestSent = false;
    if (this._deadline) this.limitToDeadline();
  }

  checkDeadlineBang(): void {
    if (this._deadlineKey === undefined) return;

    this._deadline = Thread.current().get(this._deadlineKey) as Deadline | null;
    this._deadline?.clamp(Infinity);
  }

  async withinConnectDeadline(block: () => Promise<void>): Promise<void> {
    const deadline =
      this._deadlineKey !== undefined &&
      (Thread.current().get(this._deadlineKey) as Deadline | null);
    if (!deadline) return await block();

    const timeout = this.options.connectTimeout ?? this.socketTimeout ?? Infinity;
    const limit = deadline.clamp(timeout);
    if (limit === timeout) return await block();

    this._requestTimeout = limit;
    this._requestTimer = setTimeout(() => {
      (this.sock ?? this._connecting)?.error(new Timeout.Error("execution expired"));
    }, limit * 1000);
    try {
      await block();
    } catch (e) {
      if (this._requestTimeout === null || !this.isTimeoutError(e as Error)) throw e;

      this.deadlineExceededBang(e as Error);
    } finally {
      this.restoreTimeout();
    }
  }

  finishRequestBang(): void {
    if (!this._requestInProgress) {
      throw new Error("[Dalli] No request in progress. This may be a bug in Dalli.");
    }

    this._requestInProgress = false;
    this._requestSent = false;
    if (this._requestTimeout !== null) this.restoreTimeout();
    this._failCount = 0;
  }

  finishUnansweredRequestBang(): void {
    if (!this._requestInProgress) {
      throw new Error("[Dalli] No request in progress. This may be a bug in Dalli.");
    }

    this._requestInProgress = false;
    this._requestSent = false;
    if (this._requestTimeout !== null) this.restoreTimeout();
  }

  abortRequestBang(): void {
    this._requestInProgress = false;
    this._requestSent = false;
    if (this._requestTimeout !== null) this.restoreTimeout();
  }

  async write([request, opaque]: [Buffer, number], handler: ResponseHandler | null): Promise<void> {
    const sock = this.sock!;
    if (closed.has(sock)) {
      await this.errorOnRequestBang(new EOFError("end of file reached"));
    }
    if (handler === null) {
      if (this._requestInProgress) this._requestSent = true;
      const socket = sockets.get(sock)!;
      if (socket.writableCorked === 0) {
        socket.cork();
        setImmediate(() => socket.uncork());
      }
      socket.write(request);
      if (socket.writableLength >= ConnectionManager.WRITE_BUFFER_FLUSH_BYTES) socket.uncork();
      return;
    }
    const timeout = Math.min((this.socketTimeout ?? Infinity) * 1000, 2 ** 31 - 1);
    const timer = setTimeout(() => {
      sock.error(new Timeout.Error(`IO timeout reading from ${this.name}`));
    }, timeout);
    this._replyTimer = timer;
    try {
      const failure = await Thread.blockingRegion<{ raised: unknown } | null>((wake) => {
        let sent = false;
        let reply: { raised: unknown } | null | undefined;
        const replied = (result: { raised: unknown } | null) => {
          reply = result;
          if (sent) wake(reply);
        };
        sock.onResponse(
          opaque,
          Object.assign(
            (response: MemjsResponse) => {
              try {
                handler(response);
                if (!handler.quiet || response.header.totalBodyLength === 0) replied(null);
              } catch (e) {
                replied({ raised: e });
              }
            },
            { quiet: handler.quiet },
          ),
        );
        sock.onError(opaque, (error) => wake({ raised: new SocketError(error) }));
        if (this._requestInProgress) this._requestSent = true;
        const send = (from: number) => {
          const to = from + ConnectionManager.WRITE_BUFFER_FLUSH_BYTES;
          if (to >= request.length) {
            sent = true;
            sockets.get(sock)!.write(request.subarray(from));
            if (reply !== undefined) wake(reply);
            return;
          }
          sockets.get(sock)!.write(request.subarray(from, to), (error) => {
            if (error) return wake({ raised: new SocketError(error) });
            timer.refresh();
            send(to);
          });
        };
        send(0);
        return () => {};
      });
      if (failure) throw failure.raised;
    } catch (error) {
      if (!(error instanceof SocketError)) throw error;
      const e = error.cause as Error;
      if (this.sock !== sock) handler.onClosed?.();
      await this.errorOnRequestBang(e);
    } finally {
      clearTimeout(timer);
      if (this._replyTimer === timer) this._replyTimer = undefined;
    }
  }

  get maxAllowedFailures(): number {
    return (this.options.socketMaxFailures as number | undefined) ?? 2;
  }

  /** @missingRailsArgs down! — PERMANENT */
  async errorOnRequestBang(errOrString: Error): Promise<never> {
    if (this._requestTimeout !== null && this.isTimeoutError(errOrString)) {
      this.deadlineExceededBang(errOrString);
    }
    this.logWarnMessage(errOrString);

    this._failCount += 1;
    if (this._failCount >= this.maxAllowedFailures) this.downBang(errOrString);
    return await this.reconnectBang("Socket operation failed, retrying...");
  }

  async reconnectBang(message: string): Promise<never> {
    const requestSent = this._requestSent;
    this.close();
    const delay = this.options.socketFailureDelay as number | null | undefined;
    if (delay) await rbFSleep(delay);
    throw new RetryableNetworkError(message, { requestSent });
  }

  resetDownInfo(): void {
    this._downAt = null;
    this._lastDownAt = null;
    this._msg = null;
    this._error = null;
  }

  memcachedSocket(): Promise<MemjsServer> {
    if (this.socketType === "unix") {
      return Promise.reject(new NotImplementedError(`${this.name}: memjs connects over TCP only`));
    }
    if (this.options.sslContext != null && this.options.sslContext !== false) {
      return Promise.reject(new NotImplementedError(`${this.name}: memjs does not support TLS`));
    }

    const server = new memjs.Server(this.hostname, this.port!, undefined, undefined, {
      timeout: this.socketTimeout,
      conntimeout: this.options.connectTimeout ?? this.socketTimeout,
      keepAlive: this.options.keepalive,
    }) as MemjsServer;
    this._connecting = server;
    const respond = server.respond.bind(server);
    server.respond = (response) => {
      if (response.header.opaque in server.responseCallbacks) this._replyTimer?.refresh();
      respond(response);
    };
    const responseHandler = server.responseHandler.bind(server);
    server.responseHandler = (data) => {
      responseHandler(data);
      const { responseBuffer: partial, responseCallbacks } = server;
      if (partial.length >= 24 && partial.readUInt32BE(12) in responseCallbacks) {
        this._replyTimer?.refresh();
      }
    };
    const opaque = nextOpaque();
    return new Promise((resolve, reject) => {
      server.onError(opaque, reject);
      server.sock(false, (socket: Socket) => {
        delete server.errorCallbacks[opaque];
        socket.setNoDelay(true);
        sockets.set(server, socket);
        socket.once("close", () => {
          closed.add(server);
          server.error(new EOFError("end of file reached"));
        });
        resolve(server);
      });
    });
  }

  logWarnMessage(errOrString: Error | string): void {
    const detail =
      typeof errOrString === "string"
        ? errOrString
        : `${errOrString.constructor.name}: ${errOrString.message}`;
    Dalli.logger().warn(`${this.name} failed (count: ${this._failCount}) ${detail}`);
  }

  logDownDetected(): void {
    this._lastDownAt = Date.now();

    if (this._downAt !== null) {
      const time = (Date.now() - this._downAt) / 1000;
      Dalli.logger().debug(`${this.name} is still down (for ${time.toFixed(3)} seconds now)`);
    } else {
      this._downAt = this._lastDownAt;
      Dalli.logger().warn(`${this.name} is down`);
    }
  }

  logUpDetected(): void {
    if (this._downAt === null) return;

    const time = (Date.now() - this._downAt) / 1000;
    Dalli.logger().warn(`${this.name} is back (downtime was ${time.toFixed(3)} seconds)`);
  }

  /** @internal */
  private limitToDeadline(): void {
    const timeout = this.socketTimeout ?? Infinity;
    const limit = this._deadline!.clamp(timeout);
    if (limit === timeout) return;

    this._requestTimeout = limit;
    this._requestTimer = setTimeout(() => {
      this.sock?.error(new Timeout.Error(`IO timeout waiting for ${this.name}`));
    }, limit * 1000);
  }

  /** @internal */
  restoreTimeout(): void {
    clearTimeout(this._requestTimer);
    this._requestTimeout = null;
  }

  /** @internal */
  private isTimeoutError(errOrString: Error): boolean {
    return errOrString instanceof Timeout.Error;
  }

  /** @internal */
  private deadlineExceededBang(err: Error): never {
    Dalli.logger().debug(`${this.name}: deadline exceeded (${err.constructor.name})`);
    this.close();
    this._requestTimeout = null;
    throw new DeadlineExceededError(`Deadline exceeded waiting for ${this.name}`);
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
class SocketError extends Error {
  constructor(cause: Error) {
    super(cause.message, { cause });
  }
}

Dalli.Protocol.ConnectionManager = ConnectionManager;
