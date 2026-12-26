import { Errno, SystemCallError } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import {
  include,
  type Included,
  rbCallSuper,
  rbClassNewInstance,
} from "@blazetrails/ruby-compat/include";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Socket, SocketError, UNIXSocket } from "@blazetrails/ruby-compat/socket";
import { b } from "@blazetrails/ruby-compat/string/b";
import type { Command } from "./command-builder.js";
import { ConnectionMixin, type ConnectionMixinHost } from "./connection-mixin.js";
import {
  CannotConnectError,
  type ClientConfig,
  type ConnectionTimeouts,
  Error,
  RedisClient,
  type Timeout,
} from "./redis-client.js";
import { BufferedIO } from "./ruby-connection/buffered-io.js";
import { type CommandBuffer, RESP3 } from "./ruby-connection/resp3.js";

type SSLContext = InstanceType<typeof OpenSSL.SSL.SSLContext>;
type SSLSocket = InstanceType<typeof OpenSSL.SSL.SSLSocket<Socket | UNIXSocket>>;

const KEEP_ALIVE_INTERVAL = 15;
const KEEP_ALIVE_TTL = 120;
const KEEP_ALIVE_PROBES = KEEP_ALIVE_TTL / KEEP_ALIVE_INTERVAL - 1;

const _isIOFailure = (error: unknown): error is globalThis.Error =>
  error instanceof SystemCallError ||
  error instanceof IOError ||
  error instanceof OpenSSL.SSL.SSLError;

export class RubyConnection {
  static readonly BufferedIO = BufferedIO;

  /** @missingRailsArgs read — PERMANENT */
  static sslContext(sslParams: Record<string, unknown>): SSLContext {
    const params = { ...sslParams };

    let cert = params.cert;
    if (typeof cert === "string") {
      if (File.isExist(cert)) cert = File.read(cert, { encoding: "ASCII-8BIT" });
      params.cert = new OpenSSL.X509.Certificate(cert as string | Uint8Array);
    }

    let key = params.key;
    if (typeof key === "string") {
      if (File.isExist(key)) key = File.read(key, { encoding: "ASCII-8BIT" });
      params.key = OpenSSL.PKey.read(key as string | Uint8Array);
    }

    const context = new OpenSSL.SSL.SSLContext();
    context.setParams(params);
    return context;
  }

  /** @inlinedFrom RedisClient::ConnectionMixin#initialize redis-client/v0.32.0/lib/redis_client/connection_mixin.rb:8-13 */
  static async new<T extends RubyConnection>(
    this: { prototype: T },
    config: ClientConfig,
    kwargs: ConnectionTimeouts,
  ): Promise<T> {
    const connection = rbClassNewInstance(this, config, kwargs);
    await connection.connect(kwargs.deadline ?? null);
    return connection;
  }

  /** @internal */
  _pendingReads: number;
  /** @internal */
  _retryAttempt: number | null;
  /** @internal */
  _config: ClientConfig;
  /** @internal */
  _serverKey: readonly unknown[] | null;
  /** @internal */
  private _connectTimeout: Timeout;
  /** @internal */
  private _readTimeout: Timeout;
  /** @internal */
  private _writeTimeout: Timeout;
  /** @internal */
  private _io: BufferedIO | null = null;

  protected constructor(
    config: ClientConfig,
    { connectTimeout, readTimeout, writeTimeout }: ConnectionTimeouts,
  ) {
    this._pendingReads = 0;
    this._retryAttempt = null;
    this._config = config;
    this._serverKey = null;
    this._connectTimeout = connectTimeout;
    this._readTimeout = readTimeout;
    this._writeTimeout = writeTimeout;
  }

  isConnected(): boolean {
    return !this._io!.isClosed();
  }

  close(): null {
    this._io!.close();
    return rbCallSuper(this, RubyConnection.prototype.close) as null;
  }

  set readTimeout(timeout: Timeout) {
    this._readTimeout = timeout;
    if (this._io) this._io.readTimeout = timeout;
  }

  set writeTimeout(timeout: Timeout) {
    this._writeTimeout = timeout;
    if (this._io) this._io.writeTimeout = timeout;
  }

  async write(command: Command, deadline: number | null = null): Promise<number> {
    const buffer = RESP3.dump(command);
    try {
      return await this._io!.write(_join(buffer), deadline);
    } catch (error) {
      if (_isIOFailure(error)) {
        const connectionError = this.connectionError(error.message);
        connectionError.cause = error;
        throw connectionError;
      } else if (error instanceof Error) {
        error._setConfig(this.config);
        error._setRetryAttempt(this._retryAttempt);
      }
      throw error;
    }
  }

  async writeMulti(commands: Command[], deadline: number | null = null): Promise<number> {
    let buffer: CommandBuffer | null = null;
    for (const command of commands) {
      buffer = RESP3.dump(command, buffer);
    }
    try {
      return await this._io!.write(_join(buffer!), deadline);
    } catch (error) {
      if (!_isIOFailure(error)) throw error;
      const connectionError = this.connectionError(error.message);
      connectionError.cause = error;
      throw connectionError;
    }
  }

  async read(timeout: Timeout = null, deadline: number | null = null): Promise<unknown> {
    try {
      if (timeout === null) {
        return await RESP3.load(this._io!, deadline);
      } else {
        return await this._io!.withTimeout(timeout, () => RESP3.load(this._io!, deadline));
      }
    } catch (error) {
      if (error instanceof RESP3.Error) {
        const protocolError = this.protocolError(error.message);
        protocolError.cause = error;
        throw protocolError;
      } else if (_isIOFailure(error)) {
        const connectionError = this.connectionError(error.message);
        connectionError.cause = error;
        throw connectionError;
      } else if (error instanceof Error) {
        error._setConfig(this.config);
        error._setRetryAttempt(this._retryAttempt);
      }
      throw error;
    }
  }

  async measureRoundTripDelay(): Promise<number> {
    const start = RedisClient.nowMs();
    await this.call(["PING"], this._readTimeout);
    return RedisClient.nowMs() - start;
  }

  /**
   * @internal
   * @missingRailsArgs new — PERMANENT
   * @inventedArm loop — PERMANENT
   * @inventedArm loop — PERMANENT
   */
  async connect(deadline: number | null = null): Promise<true> {
    let socket: Socket | UNIXSocket | SSLSocket | null = null;
    let connected = false;
    try {
      do {
        this._serverKey = await this._config.serverKey;
      } while (!this._config.isResolved());
      if (this._config.path != null) {
        socket = await UNIXSocket.new(this._config.path);
      } else {
        const timeout = this.deadlineTimeout(this._connectTimeout, deadline);
        const connectTimeout = timeout === false ? null : timeout;
        let sock: Socket;
        try {
          sock = await Socket.tcp(this._config.host!, this._config.port!, null, null, {
            connectTimeout,
            resolvTimeout: connectTimeout,
          });
        } catch (timeoutError) {
          if (timeoutError instanceof Errno.ETIMEDOUT) {
            if (deadline !== null) this.checkDeadlineBang(deadline);
            timeoutError.message = `${timeoutError.message}: ${rbObjAsString(rbDbl2num(connectTimeout as number))}s`;
          }
          throw timeoutError;
        }
        socket = sock;
        sock.setsockopt(Socket.IPPROTO_TCP, Socket.TCP_NODELAY, 1);
        this.enableSocketKeepAlive(sock);
      }

      if (this._config.ssl) {
        socket = new OpenSSL.SSL.SSLSocket(socket, this._config.sslContext() as SSLContext);
        while (!this._config.isResolved()) await this._config.serverKey;
        socket.hostname = this._config.host;
        for (;;) {
          const status = await socket.connectNonblock({ exception: false });
          if (status === "wait_readable") {
            const timeout = this.deadlineTimeout(this._connectTimeout, deadline);
            if (!(await socket.toIo().waitReadable(timeout === false ? null : timeout))) {
              this.sslConnectTimedOutBang(deadline);
            }
          } else if (status === "wait_writable") {
            const timeout = this.deadlineTimeout(this._connectTimeout, deadline);
            if (!(await socket.toIo().waitWritable(timeout === false ? null : timeout))) {
              this.sslConnectTimedOutBang(deadline);
            }
          } else if (status === socket) {
            break;
          } else {
            throw new RuntimeError(`Unexpected \`connect_nonblock\` return: ${rbInspect(status)}`);
          }
        }
      }

      this._io = new BufferedIO(socket, {
        readTimeout: this._readTimeout,
        writeTimeout: this._writeTimeout,
      });
      connected = true;
      return true;
    } catch (error) {
      if (!(_isIOFailure(error) || error instanceof SocketError)) throw error;
      if (deadline !== null) this.checkDeadlineBang(deadline);
      const connectError = new CannotConnectError(error.message, { cause: error });
      connectError.stack = error.stack;
      throw connectError;
    } finally {
      if (!connected) socket?.toIo().close();
    }
  }

  /** @internal */
  private sslConnectTimedOutBang(deadline: number | null): never {
    if (deadline !== null) this.checkDeadlineBang(deadline);
    throw CannotConnectError.withConfig("", this.config);
  }

  /** @internal */
  private enableSocketKeepAlive(socket: Socket): void {
    socket.setsockopt(Socket.SOL_SOCKET, Socket.SO_KEEPALIVE, true);
    socket.setsockopt(Socket.SOL_TCP, Socket.TCP_KEEPIDLE, KEEP_ALIVE_TTL);
    socket.setsockopt(Socket.SOL_TCP, Socket.TCP_KEEPINTVL, KEEP_ALIVE_INTERVAL);
    socket.setsockopt(Socket.SOL_TCP, Socket.TCP_KEEPCNT, KEEP_ALIVE_PROBES);
  }
}

export interface RubyConnection
  extends Omit<Included<typeof ConnectionMixin>, "close">, Pick<ConnectionMixinHost, "config"> {
  retryAttempt: number | null;
}

include(RubyConnection, ConnectionMixin);

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _join(buffer: CommandBuffer): string | Uint8Array {
  return buffer.length === 1 ? buffer[0] : Buffer.concat(buffer.map((chunk) => b(chunk)));
}

RedisClient.RubyConnection = RubyConnection;
