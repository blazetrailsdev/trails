import {
  getHttpAsync,
  type HttpClientSocket,
  type HttpSocket,
  type HttpSslOptions,
  type HttpServer,
} from "./http-adapter.js";
import { ArgumentError } from "./argument-error.js";
import { StandardError } from "./standard-error.js";
import { EOFError } from "./eof-error.js";
import { Errno, SystemCallError } from "./errno.js";
import { IO } from "./io.js";
import { IOError } from "./io-error.js";
import { rbInspect, rbObjAsString, rbObjClassname } from "./object.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { getOs } from "./os-adapter.js";
import { getProcessAdapter } from "./process-adapter.js";
import { IPAddr } from "./ipaddr.js";
import { b } from "./string/b.js";
import { Thread } from "./thread.js";
import { TypeError } from "./type-error.js";

const HIGH_WATER_MARK = 64 * 1024;

/**
 * Ruby's `BasicSocket` (`vendor/ruby/v3.3.11/ext/socket/basicsocket.c:746`), an
 * `IO` subclass, over the HTTP adapter's socket. A Node socket is read by its
 * `data` events, never by a blocking `read(2)`, so the bytes it delivers are
 * buffered as they arrive: {@link read} answers what has arrived, as
 * `read_nonblock` would, and {@link waitReadable} is the wait a blocking read
 * does in Ruby. Above a high-water mark of buffered bytes the socket is
 * paused, as a kernel's full receive buffer stops the peer, and resumed once
 * a read drains it below the mark.
 *
 * @noRailsEquivalent PERMANENT
 */
export class BasicSocket extends IO {
  private _socket: HttpSocket;
  private _rbuf: Uint8Array[] = [];
  private _rbufLength = 0;
  private _paused = false;
  private _eof = false;
  private _closed = false;
  private _readClosed = false;
  private _writeClosed = false;
  private _waiting: (() => void)[] = [];
  private _peerGone = false;
  private _hostError: Error | null = null;
  private _hostErrorRaised = false;
  private _writeWaiting: (() => void)[] = [];
  private _handshake: Promise<unknown> | null = null;
  private readonly _keepAlive: {
    enable: boolean;
    initialDelay?: number;
    interval?: number;
    count?: number;
  } = { enable: false };

  /** @noRailsEquivalent PERMANENT */
  constructor(socket: HttpSocket) {
    super(-1, null, "r+b");
    this.binmode();
    this._socket = socket;
    this._bind("on");
    socket.resume();
    if (socket.errored != null) {
      this._onError(socket.errored);
      this._onClose();
    }
  }

  private _bind(on: "on" | "removeListener"): void {
    const socket = this._socket;
    socket[on]("data", this._onData);
    socket[on]("end", this._onEnd);
    socket[on]("error", this._onError);
    socket[on]("close", this._onClose);
    socket[on]("drain", this._onDrain);
  }

  private readonly _onData = (chunk: Uint8Array): void => {
    if (!this._readClosed) {
      this._rbuf.push(chunk);
      this._rbufLength += chunk.length;
      if (this._rbufLength > HIGH_WATER_MARK && !this._paused) {
        this._paused = true;
        this._socket.pause();
      }
    }
    this._wake();
  };

  private readonly _onEnd = (): void => {
    this._eof = true;
    this._wake();
  };

  private readonly _onError = (error: Error): void => {
    this._hostError = error;
    this._eof = true;
    this._wake();
  };

  private readonly _onClose = (): void => {
    this._eof = true;
    this._wake();
    this._peerGone = true;
    this._wakeWriters();
  };

  private readonly _onDrain = (): void => this._wakeWriters();

  private _checkRead(): void {
    if (this._hostError === null || this._hostErrorRaised) return;
    if ((this._hostError as { code?: unknown }).code === "EPIPE") return;
    this._hostErrorRaised = true;
    this._rbuf = [];
    this._rbufLength = 0;
    throw this._hostError;
  }

  private _checkWrite(): void {
    if (this._hostError === null) return;
    if (this._hostErrorRaised) throw new Errno.EPIPE();
    this._hostErrorRaised = true;
    throw this._hostError;
  }

  /**
   * `IO#read` (`vendor/ruby/v3.3.11/io.c:3731` `io_read`) over the bytes
   * delivered so far. With no length it answers all of them, an empty
   * ASCII-8BIT String once the peer has finished; with one, at most that
   * many, and `nil` at end of file. A closed read side raises `IOError`
   * (`io.c:1029` `rb_io_check_char_readable`). The `str` buffer receives the
   * bytes as `IO#read` fills it: up to its own length, since a `Uint8Array`
   * cannot be resized, and zero-filled at end of file, where `io_read`
   * empties the String (`io.c:3800`). The return value holds exactly the
   * bytes read, so a short read leaves the buffer's tail as it was.
   *
   * @noRailsEquivalent PERMANENT
   */
  override read(): string | Uint8Array;
  override read(length: null, str?: Uint8Array | null): string | Uint8Array;
  override read(length: number, str?: Uint8Array | null): Uint8Array | null;
  override read(length: number | null, str?: Uint8Array | null): string | Uint8Array | null;
  override read(length?: number | null, str?: Uint8Array | null): string | Uint8Array | null {
    if (this._closed || this._readClosed) throw new IOError("closed stream");
    if (this._rbufLength === 0 && length !== 0) this._checkRead();
    if (length == null) length = this._rbufLength;
    else if (this._rbufLength === 0 && length > 0 && this._eof) {
      if (str) str.fill(0);
      return null;
    }
    const out = this._shift(length);
    if (str) str.set(out.subarray(0, str.length));
    return out;
  }

  /**
   * `IO#read` as Ruby's blocking `io_read` (`vendor/ruby/v3.3.11/io.c:3731`)
   * answers it: waits until `length` bytes have arrived, or end of file, then
   * reads them as {@link read} does, so fewer come back only at end of file.
   * With no length it waits for end of file. A Node socket cannot block a
   * read, so this is its awaited form, as `rbFLoad` is `Kernel#load`'s.
   *
   * @noRailsEquivalent PERMANENT
   */
  async readBlocking(
    length?: number | null,
    str?: Uint8Array | null,
  ): Promise<string | Uint8Array | null> {
    while (
      !this._eof &&
      !this._closed &&
      !this._readClosed &&
      (length == null || this._rbufLength < length)
    ) {
      await Thread.blockingRegion<void>((resume) => {
        this._waiting.push(resume);
        return () => {
          const at = this._waiting.indexOf(resume);
          if (at >= 0) this._waiting.splice(at, 1);
        };
      });
    }
    if (this._closed || this._readClosed) throw new IOError("closed stream");
    if (length == null || this._rbufLength < length) this._checkRead();
    return this.read(length ?? null, str);
  }

  /**
   * `IO#read_nonblock` (`vendor/ruby/v3.3.11/io.rb:62`, `io.c:3611`
   * `io_read_nonblock`): at most `len` of the bytes delivered so far. With
   * none buffered it raises `IO::EAGAINWaitReadable` ("read would block",
   * `io.c:3648`), or answers `:wait_readable` under `exception: false`
   * (`io.c:3647`); at end of file it raises `EOFError`, or answers `nil`
   * (`io.c:3656-3659`). `buf` is filled as {@link read} fills its `str`.
   *
   * @noRailsEquivalent PERMANENT
   */
  readNonblock(
    len: number,
    buf: Uint8Array | null = null,
    { exception = true }: { exception?: boolean } = {},
  ): Uint8Array | "wait_readable" | null {
    if (len < 0) throw new ArgumentError(`negative length ${len} given`);
    if (this._closed || this._readClosed) throw new IOError("closed stream");
    if (len === 0) return new Uint8Array(0);
    if (this._rbufLength === 0) {
      this._checkRead();
      if (!this._eof) {
        if (!exception) return "wait_readable";
        throw new IO.EAGAINWaitReadable("read would block");
      }
      if (buf) buf.fill(0);
      if (!exception) return null;
      throw new EOFError("end of file reached");
    }
    const out = this._shift(len);
    if (buf) buf.set(out.subarray(0, buf.length));
    return out;
  }

  /**
   * `IO#wait_readable` (`vendor/ruby/v3.3.11/io.c:15559` `io_wait_readable`):
   * resolves with the socket once a byte or end of file can be read, or with
   * `nil` once `timeout` seconds pass first. During a {@link startSsl} the
   * bytes on the wire are the handshake's, so the end of it is the wait's.
   * `Thread#raise` and `#kill` end the wait, as they do MRI's.
   *
   * @noRailsEquivalent PERMANENT
   */
  waitReadable(): Promise<this>;
  waitReadable(timeout: number | null): Promise<this | null>;
  async waitReadable(timeout: number | null = null): Promise<this | null> {
    if (this._closed || this._readClosed) throw new IOError("closed stream");
    if (timeout !== null && timeout < 0)
      throw new ArgumentError("time interval must not be negative");
    if (this._handshake === null && (this._rbuf.length > 0 || this._eof)) return this;
    const ready = await Thread.blockingRegion<boolean>((resume) => {
      const forget = (): void => {
        cancel?.();
        const at = this._waiting.indexOf(wake);
        if (at >= 0) this._waiting.splice(at, 1);
      };
      const wake = (): void => {
        forget();
        resume(true);
      };
      const cancel =
        timeout === null
          ? null
          : _expireAfter(timeout, () => {
              forget();
              resume(false);
            });
      if (this._handshake === null) this._waiting.push(wake);
      else void this._handshake.then(wake, wake);
      return forget;
    });
    if (this._closed) throw new IOError("closed stream");
    return ready ? this : null;
  }

  /**
   * `BasicSocket#setsockopt` (`vendor/ruby/v3.3.11/ext/socket/basicsocket.c:246`)
   * for the options a Node socket can set. Node sets the four keepalive options
   * together, so each call sends what has been set so far; any other option
   * raises.
   *
   * @noRailsEquivalent PERMANENT
   */
  setsockopt(level: string | number, optname: string | number, optval: unknown): number {
    const i = optval === true ? 1 : optval === false ? 0 : optval;
    if (typeof i !== "number") {
      throw new TypeError(`no implicit conversion of ${rbObjClassname(optval)} into String`);
    }
    if (this._closed) throw new IOError("closed stream");
    const socket = this._socket;
    if (_isOpt(level, optname, "IPPROTO_TCP", "TCP_NODELAY") && socket.setNoDelay) {
      socket.setNoDelay(i !== 0);
      return 0;
    }
    if (_isOpt(level, optname, "SOL_SOCKET", "SO_KEEPALIVE")) this._keepAlive.enable = i !== 0;
    else if (_isOpt(level, optname, "IPPROTO_TCP", "TCP_KEEPIDLE")) {
      this._keepAlive.initialDelay = i * 1000;
    } else if (_isOpt(level, optname, "IPPROTO_TCP", "TCP_KEEPINTVL")) {
      this._keepAlive.interval = i * 1000;
    } else if (_isOpt(level, optname, "IPPROTO_TCP", "TCP_KEEPCNT")) this._keepAlive.count = i;
    else throw new NotImplementedError(`setsockopt(${level}, ${optname}) is not implemented`);
    if (socket.setKeepAlive === undefined) {
      throw new NotImplementedError(`setsockopt(${level}, ${optname}) is not implemented`);
    }
    if (this._keepAlive.enable) socket.setKeepAlive({ ...this._keepAlive });
    else if (optname === "KEEPALIVE" || optname === Socket.SO_KEEPALIVE)
      socket.setKeepAlive({ enable: false });
    return 0;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  startSsl(options: HttpSslOptions): Promise<void> {
    const handshake = this._startTls(options);
    this._handshake = handshake;
    const done = (): void => void (this._handshake = null);
    handshake.then(done, done);
    return handshake;
  }

  private async _startTls(options: HttpSslOptions): Promise<void> {
    const adapter = await getHttpAsync();
    if (adapter.startTls === undefined) {
      throw new NotImplementedError("the HTTP adapter has no TLS");
    }
    this._checkWrite();
    this._bind("removeListener");
    const { io, secure } = adapter.startTls(this._socket, options);
    this._socket = io;
    this._bind("on");
    io.resume();
    await secure;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/ipsocket.c:205` */
  peeraddr(): [string, number, string, string] {
    const { remoteAddress, remotePort, remoteFamily } = this._socket;
    if (this._closed || remoteAddress === undefined) throw new IOError("closed stream");
    const family = remoteFamily === "IPv6" ? "AF_INET6" : "AF_INET";
    return [family, remotePort!, remoteAddress, remoteAddress];
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  get cipher(): string[] | null {
    return this._socket.getCipher !== undefined ? [this._socket.getCipher().name] : null;
  }

  /**
   * `IO#eof?` (`vendor/ruby/v3.3.11/io.c:2690`) over the bytes delivered so far.
   *
   * @noRailsEquivalent PERMANENT
   */
  isEof(): boolean {
    if (this._closed || this._readClosed) throw new IOError("closed stream");
    if (this._rbufLength === 0) this._checkRead();
    return this._eof && this._rbufLength === 0;
  }

  /**
   * `IO#write` (`vendor/ruby/v3.3.11/io.c:2263` `io_write_m`); a closed write
   * side raises `IOError` (`io.c:1009` `rb_io_check_writable`).
   *
   * @noRailsEquivalent PERMANENT
   */
  override write(string: string | Uint8Array): number {
    if (this._closed || this._writeClosed) throw new IOError("closed stream");
    const buffer = typeof string === "string" ? b(string) : string;
    if (buffer.length === 0) return 0;
    this._checkWrite();
    this._socket.write(buffer);
    return buffer.length;
  }

  /**
   * `IO#write_nonblock` (`vendor/ruby/v3.3.11/io.rb:120`, `io.c:3666`
   * `io_write_nonblock`). A `buf` that is not a String is sent `to_s` first
   * (`rb_obj_as_string`, `io.c:3671-3672`); then a non-boolean `exception`
   * raises `ArgumentError` (`rb_bool_expected`, `io.c:3673`, `object.c:3320-3335`), and an
   * empty `buf` answers 0 without regard to room, as a zero-length
   * `write(2)` does (`io.c:3682-3699`). The socket's write queue below its high-water mark
   * stands in for the kernel's send buffer: as many bytes as fit there are
   * written and their count answered, which is short when `buf` does not
   * fit (`io.rb:76-79`). With no room it raises `IO::EAGAINWaitWritable`
   * ("write would block", `io.c:3693`), or answers `:wait_writable` under
   * `exception: false` (`io.c:3690`). Once the peer has gone the write fails
   * whatever `exception` says (`io.c:3696`), with the host's own error when
   * the socket reported one — its `code` makes it `Errno::EPIPE` or
   * `Errno::ECONNRESET` to a `rescue` — and otherwise `Errno::EPIPE`, what
   * `write(2)` answers on a connection that has been closed.
   *
   * @noRailsEquivalent PERMANENT
   */
  writeNonblock(
    buf: unknown,
    { exception = true }: { exception?: boolean } = {},
  ): number | "wait_writable" {
    const str: string | Uint8Array = rbObjAsString(buf);
    if (exception !== true && exception !== false) {
      throw new ArgumentError(`expected true or false as exception: ${rbInspect(exception)}`);
    }
    if (this._closed || this._writeClosed) throw new IOError("closed stream");
    if (this._peerGone) {
      this._checkWrite();
      throw new Errno.EPIPE();
    }
    const bytes = typeof str === "string" ? b(str) : str;
    if (bytes.length === 0) return 0;
    const room = this._socket.writableHighWaterMark - this._socket.writableLength;
    if (room <= 0) {
      if (!exception) return "wait_writable";
      throw new IO.EAGAINWaitWritable("write would block");
    }
    const written = Math.min(room, bytes.length);
    this._socket.write(bytes.subarray(0, written));
    return written;
  }

  /**
   * `IO#wait_writable` (`vendor/ruby/v3.3.11/io.c:9766` `io_wait_writable`):
   * resolves with the socket once a write would not block — at once while
   * the write queue is below its high-water mark, otherwise when it drains
   * or the peer goes, as `select(2)` reports a reset socket writable — or
   * with `nil` once `timeout` seconds pass first (`io.c:9710-9716`). A
   * closed write side raises `IOError` (`rb_io_check_writable`, `io.c:9771`),
   * then a negative timeout `ArgumentError` (`rb_time_interval`,
   * `io.c:1445-1446`, `time.c:2852`), both before any wait; a socket closed
   * during the wait raises after it (`io.c:1451-1458`).
   *
   * @noRailsEquivalent PERMANENT
   */
  async waitWritable(timeout: number | null = null): Promise<this | null> {
    if (this._closed || this._writeClosed) throw new IOError("closed stream");
    if (timeout !== null && timeout < 0)
      throw new ArgumentError("time interval must not be negative");
    const full = this._socket.writableLength >= this._socket.writableHighWaterMark;
    if (full && !this._peerGone) {
      const ready = await Thread.blockingRegion<boolean>((resume) => {
        const forget = (): void => {
          cancel?.();
          const at = this._writeWaiting.indexOf(wake);
          if (at >= 0) this._writeWaiting.splice(at, 1);
        };
        const wake = (): void => {
          forget();
          resume(true);
        };
        const cancel =
          timeout === null
            ? null
            : _expireAfter(timeout, () => {
                forget();
                resume(false);
              });
        this._writeWaiting.push(wake);
        return forget;
      });
      if (this._closed) throw new IOError("closed stream");
      if (!ready) return null;
    }
    return this;
  }

  /** @noRailsEquivalent PERMANENT */
  override isClosed(): boolean {
    return this._closed;
  }

  /** @noRailsEquivalent PERMANENT */
  override close(): null {
    if (this._closed) return null;
    this._closed = true;
    this._socket.destroy();
    return null;
  }

  /**
   * `bsock_close_read` (`vendor/ruby/v3.3.11/ext/socket/basicsocket.c:122`):
   * `shutdown(SHUT_RD)`, and the whole socket once the write side is shut
   * too. Node has no read-side shutdown, so the buffered bytes are dropped
   * and no more are read.
   *
   * @noRailsEquivalent PERMANENT
   */
  closeRead(): null {
    if (this._closed) throw new IOError("closed stream");
    if (this._writeClosed) return this.close();
    this._readClosed = true;
    this._rbuf = [];
    this._rbufLength = 0;
    if (this._paused) {
      this._paused = false;
      this._socket.resume();
    }
    this._eof = true;
    this._wake();
    return null;
  }

  /**
   * `bsock_close_write` (`vendor/ruby/v3.3.11/ext/socket/basicsocket.c:152`):
   * `shutdown(SHUT_WR)`, a half-close the peer reads as end of file.
   *
   * @noRailsEquivalent PERMANENT
   */
  closeWrite(): null {
    if (this._closed) throw new IOError("closed stream");
    if (this._readClosed) return this.close();
    this._writeClosed = true;
    this._socket.end();
    return null;
  }

  private _shift(length: number): Uint8Array {
    const size = Math.min(length, this._rbufLength);
    const whole = this._rbuf[0]?.length === size ? this._rbuf.shift()! : null;
    const out = whole ? new Uint8Array(whole.buffer, whole.byteOffset, size) : new Uint8Array(size);
    let n = whole ? size : 0;
    while (n < size) {
      const chunk = this._rbuf[0];
      const take = Math.min(chunk.length, size - n);
      out.set(chunk.subarray(0, take), n);
      n += take;
      if (take === chunk.length) this._rbuf.shift();
      else this._rbuf[0] = chunk.subarray(take);
    }
    this._rbufLength -= n;
    if (this._paused && this._rbufLength <= HIGH_WATER_MARK) {
      this._paused = false;
      this._socket.resume();
    }
    return out;
  }

  private _wakeWriters(): void {
    for (const wake of this._writeWaiting.splice(0)) wake();
  }

  private _wake(): void {
    for (const wake of this._waiting.splice(0)) wake();
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _expireAfter(timeout: number, expired: () => void): () => void {
  const deadline = performance.now() + timeout * 1000;
  let timer: ReturnType<typeof setTimeout>;
  const arm = (): void => {
    const remaining = deadline - performance.now();
    if (remaining > 0) timer = setTimeout(arm, Math.ceil(remaining));
    else timer = setTimeout(expired, 0);
  };
  timer = setTimeout(arm, Math.ceil(timeout * 1000));
  return () => clearTimeout(timer);
}

/**
 * `rsock_level_arg` and `rsock_optname_arg` (`vendor/ruby/v3.3.11/ext/socket/constants.c:63`,
 * `:75`): an option named by its constant, or by its name with or without the
 * prefix.
 */
function _isOpt(
  level: string | number,
  optname: string | number,
  wantLevel: "IPPROTO_TCP" | "SOL_SOCKET",
  wantOptname: "TCP_NODELAY" | "SO_KEEPALIVE" | "TCP_KEEPIDLE" | "TCP_KEEPINTVL" | "TCP_KEEPCNT",
): boolean {
  const names = (name: string) => [
    Socket[name as "TCP_NODELAY"],
    name,
    name.replace(/^[A-Z]+_/, ""),
  ];
  return names(wantLevel).includes(level) && names(wantOptname).includes(optname);
}

/**
 * Ruby's `SocketError` (`vendor/ruby/v3.3.11/ext/socket/init.c:799`).
 *
 * @noRailsEquivalent PERMANENT — Ruby's socket extension, which Rails rescues
 * without defining.
 */
export class SocketError extends StandardError {}

SocketError.prototype.name = "SocketError";

/**
 * `Socket::ResolutionError` (`vendor/ruby/v3.3.11/ext/socket/init.c:803`), what a
 * failed `getaddrinfo` raises.
 *
 * @noRailsEquivalent PERMANENT
 */
class ResolutionError extends SocketError {}

ResolutionError.prototype.name = "Socket::ResolutionError";

/**
 * Ruby's `IPSocket` (`vendor/ruby/v3.3.11/ext/socket/ipsocket.c:393`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class IPSocket extends BasicSocket {
  /**
   * `IPSocket.getaddress` (`vendor/ruby/v3.3.11/ext/socket/ipsocket.c:372-381`),
   * over the HTTP adapter's resolver.
   *
   * @noRailsEquivalent PERMANENT
   */
  static async getaddress(host: string): Promise<string> {
    const adapter = await getHttpAsync();
    if (adapter.getaddress === undefined) {
      throw new NotImplementedError("the HTTP adapter has no resolver");
    }
    try {
      return await adapter.getaddress(host);
    } catch (e) {
      if (typeof (e as { code?: unknown }).code === "string") {
        throw new ResolutionError("getaddrinfo: Name or service not known");
      }
      throw e;
    }
  }
}

/**
 * Ruby's `TCPSocket` (`vendor/ruby/v3.3.11/ext/socket/tcpsocket.c:108`), the
 * `BasicSocket` a Ruby server hands a `rack.hijack` caller.
 *
 * @noRailsEquivalent PERMANENT
 */
export class TCPSocket extends IPSocket {
  /**
   * `TCPSocket.open` (`vendor/ruby/v3.3.11/ext/socket/tcpsocket.c:24-37`), whose
   * `rsock_init_inetsock` resolves the remote host and tries each address in
   * turn, as `Socket.tcp` does over `Addrinfo.getaddrinfo`
   * (`vendor/ruby/v3.3.11/ext/socket/lib/socket.rb:628-676`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static async open(
    remoteHost: string,
    remotePort: number | bigint | string,
    localHost: string | null = null,
    localPort: number | null = null,
  ): Promise<HttpClientSocket> {
    const adapter = await getHttpAsync();
    if (adapter.connect === undefined) {
      throw new NotImplementedError("the HTTP adapter has no client connect");
    }
    let lastError: Error | null = null;
    for (const ai of await Addrinfo.getaddrinfo(remoteHost, remotePort)) {
      try {
        return await adapter.connect({
          host: ai.ipAddress,
          port: ai.ipPort,
          localAddress: localHost,
          localPort,
        });
      } catch (e) {
        lastError = _rsockSysFail(e, remoteHost, remotePort);
      }
    }
    throw lastError!;
  }
}

/**
 * Ruby's `TCPServer` (`vendor/ruby/v3.3.11/ext/socket/tcpserver.c:133`): the
 * listening socket and its address. `accept` is not ported.
 *
 * @noRailsEquivalent PERMANENT
 */
export class TCPServer {
  private constructor(private readonly _server: HttpServer) {}

  /**
   * `TCPServer.new` (`vendor/ruby/v3.3.11/ext/socket/tcpserver.c:34`), whose
   * `bind(2)` a Node server reports later.
   *
   * @noRailsEquivalent PERMANENT
   */
  static async new(hostname: string, port: number): Promise<TCPServer> {
    const server = (await getHttpAsync()).createServer();
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, hostname, () => {
        server.off("error", reject);
        resolve();
      });
    });
    return new TCPServer(server);
  }

  /**
   * `ip_addr` (`vendor/ruby/v3.3.11/ext/socket/ipsocket.c:275`) without a
   * reverse lookup.
   *
   * @noRailsEquivalent PERMANENT
   */
  addr(): [addressFamily: string, port: number, hostname: string, numericAddress: string] {
    const { port, address } = this._server.address() as { port: number; address: string };
    return [address.includes(":") ? "AF_INET6" : "AF_INET", port, address, address];
  }

  /** @noRailsEquivalent PERMANENT */
  close(): null {
    this._server.close();
    return null;
  }
}

/**
 * Ruby's `UNIXSocket` (`vendor/ruby/v3.3.11/ext/socket/unixsocket.c:566`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class UNIXSocket extends BasicSocket {
  protected constructor(socket: HttpSocket) {
    super(socket);
  }

  /**
   * `UNIXSocket.new` (`vendor/ruby/v3.3.11/ext/socket/unixsocket.c:41-115`
   * `rsock_init_unixsock`), whose `connect(2)` a Node socket reports later.
   *
   * @noRailsEquivalent PERMANENT
   */
  static async new(path: string): Promise<UNIXSocket> {
    const adapter = await getHttpAsync();
    if (adapter.connectSocket === undefined) {
      throw new NotImplementedError("the HTTP adapter has no client connect");
    }
    const bytesize = new TextEncoder().encode(path).length;
    if (bytesize > 108) {
      throw new ArgumentError(
        `too long unix socket path (${bytesize}bytes given but 108bytes max)`,
      );
    }
    try {
      return new UNIXSocket(await adapter.connectSocket({ path }));
    } catch (e) {
      const errno = (Errno as Record<string, unknown>)[String((e as { code?: unknown }).code)];
      if (typeof errno !== "function") throw e;
      throw new (errno as new (mesg: string) => Error)(`connect(2) for ${path}`);
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/unixsocket.c:357` */
  override peeraddr(): never {
    throw new NotImplementedError("peeraddr() function is unimplemented on a UNIX socket");
  }
}

/**
 * `rsock_syserr_fail_host_port` (`vendor/ruby/v3.3.11/ext/socket/socket.c:24-36`)
 * and `rsock_raise_resolution_error` (`ext/socket/raddrinfo.c`), the Ruby
 * error `TCPSocket.open` raises for the host's own.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _rsockSysFail(e: unknown, host: string, port: number | bigint | string): Error {
  if (!(e instanceof Error)) throw e;
  const code = (e as { code?: unknown }).code;
  if (code === "ECONNREFUSED") {
    return new Errno.ECONNREFUSED(`connect(2) for "${host}" port ${port}`);
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "EAI_NONAME") {
    return new ResolutionError("getaddrinfo: Name or service not known");
  }
  return e;
}

/**
 * Ruby's `Addrinfo` (`vendor/ruby/v3.3.11/ext/socket/raddrinfo.c:2687`), the
 * resolved address `TCPSocket.open` connects to.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Addrinfo {
  constructor(
    /** @noRailsEquivalent PERMANENT */
    readonly ipAddress: string,
    /** @noRailsEquivalent PERMANENT */
    readonly ipPort: number,
  ) {}

  /**
   * `Addrinfo#ipv4_loopback?` (`vendor/ruby/v3.3.11/ext/socket/raddrinfo.c:2523-2530`).
   *
   * @noRailsEquivalent PERMANENT
   */
  isIpv4Loopback(): boolean {
    return /^127\.[\d.]+$/.test(this.ipAddress);
  }

  /**
   * `Addrinfo#ipv6_loopback?` (`vendor/ruby/v3.3.11/ext/socket/raddrinfo.c:2574-2579`).
   *
   * @noRailsEquivalent PERMANENT
   */
  isIpv6Loopback(): boolean {
    return this.ipAddress === "::1";
  }

  /**
   * `Addrinfo.getaddrinfo` (`vendor/ruby/v3.3.11/ext/socket/raddrinfo.c:2155-2162`),
   * over the HTTP adapter's resolver. A String `service` is a port number; a
   * service name has no `/etc/services` to resolve through. A test replaces it to resolve offline.
   *
   * @noRailsEquivalent PERMANENT
   */
  static async getaddrinfo(
    nodename: string,
    service: number | bigint | string,
  ): Promise<Addrinfo[]> {
    if (typeof service === "string") {
      if (!/^\d+$/.test(service)) {
        throw new ResolutionError("getaddrinfo: Servname not supported for ai_socktype");
      }
      service = Number(service);
    }
    if (typeof service === "bigint") {
      throw new TypeError("no implicit conversion of Integer into String");
    }
    const adapter = await getHttpAsync();
    if (adapter.getaddrinfo === undefined) {
      return [new Addrinfo(await IPSocket.getaddress(nodename), service)];
    }
    let addresses: string[];
    try {
      addresses = await adapter.getaddrinfo(nodename);
    } catch (e) {
      if (typeof (e as { code?: unknown }).code === "string") {
        throw new ResolutionError("getaddrinfo: Name or service not known");
      }
      throw e;
    }
    return addresses.map((address) => new Addrinfo(address, service));
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _inetAtonExact(text: string): string | null {
  const parts = text.split(".");
  if (parts.length < 1 || parts.length > 4) return null;
  const values: number[] = [];
  for (const part of parts) {
    let m: RegExpMatchArray | null;
    let v: number;
    if ((m = part.match(/^0[xX]([0-9A-Fa-f]*)$/))) v = m[1] === "" ? 0 : parseInt(m[1], 16);
    else if (/^0[0-7]*$/.test(part)) v = parseInt(part, 8);
    else if (/^[1-9][0-9]*$/.test(part)) v = parseInt(part, 10);
    else return null;
    if (!Number.isFinite(v) || v > 0xffffffff) return null;
    values.push(v);
  }
  const last = values.pop()!;
  if (values.some((v) => v > 255)) return null;
  if (last >= 2 ** (8 * (4 - values.length))) return null;
  let addr = last;
  values.forEach((v, i) => {
    addr += v * 2 ** (8 * (3 - i));
  });
  return [24, 16, 8, 0].map((shift) => Math.floor(addr / 2 ** shift) % 256).join(".");
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _inetPton6(text: string): string | null {
  if (!text.includes(":") || /[^0-9A-Fa-f:.%]/.test(text.replace(/%.*$/, ""))) return null;
  const [addr, zone] = text.split("%", 2);
  try {
    const ip = new IPAddr(addr);
    if (!ip.isIpv6()) return null;
    return zone === undefined ? ip.toString() : `${ip.toString()}%${zone}`;
  } catch {
    return null;
  }
}

/**
 * @noRailsEquivalent PERMANENT — Ruby core `Socket`
 * (`vendor/ruby/v3.3.11/ext/socket/socket.c:1983`).
 */
export class Socket extends BasicSocket {
  /** @noRailsEquivalent PERMANENT */
  static ResolutionError = ResolutionError;

  /** @noRailsEquivalent PERMANENT */
  static readonly AF_UNSPEC = 0;
  /** @noRailsEquivalent PERMANENT */
  static readonly AF_INET = 2;
  /** @noRailsEquivalent PERMANENT */
  static readonly AF_INET6 = 10;
  /** @noRailsEquivalent PERMANENT */
  static readonly SOCK_STREAM = 1;
  /** @noRailsEquivalent PERMANENT */
  static readonly AI_NUMERICHOST = 4;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/mkconstants.rb:502` */
  static readonly SOL_SOCKET = 1;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/mkconstants.rb:514` */
  static readonly IPPROTO_TCP = 6;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/mkconstants.rb:507` */
  static readonly SOL_TCP = 6;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/mkconstants.rb:618` */
  static readonly SO_KEEPALIVE = 9;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/mkconstants.rb:679` */
  static readonly TCP_NODELAY = 1;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/mkconstants.rb:687` */
  static readonly TCP_KEEPIDLE = 4;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/mkconstants.rb:688` */
  static readonly TCP_KEEPINTVL = 5;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/socket/mkconstants.rb:686` */
  static readonly TCP_KEEPCNT = 6;

  /**
   * `Socket.tcp` (`vendor/ruby/v3.3.11/ext/socket/lib/socket.rb:628-676`): each
   * resolved address in turn, `connectTimeout` seconds each, and the last
   * error once none connects. A resolution over `resolvTimeout` is
   * getaddrinfo(3)'s `EAI_AGAIN`.
   *
   * @noRailsEquivalent PERMANENT
   */
  static async tcp(
    host: string,
    port: number,
    localHost: string | null = null,
    localPort: number | null = null,
    {
      connectTimeout = null,
      resolvTimeout = null,
    }: { connectTimeout?: number | null; resolvTimeout?: number | null } = {},
  ): Promise<Socket> {
    const adapter = await getHttpAsync();
    if (adapter.connectSocket === undefined) {
      throw new NotImplementedError("the HTTP adapter has no client connect");
    }
    let lastError: Error | null = null;
    for (const ai of await _withResolvTimeout(Addrinfo.getaddrinfo(host, port), resolvTimeout)) {
      try {
        return new Socket(
          await adapter.connectSocket({
            host: ai.ipAddress,
            port: ai.ipPort,
            localAddress: localHost,
            localPort,
            timeout: connectTimeout,
          }),
        );
      } catch (e) {
        if (!(e instanceof SystemCallError)) throw e;
        const code = String((e as { code?: unknown }).code);
        const errno = (Errno as Record<string, unknown>)[code];
        const mesg =
          code === "ETIMEDOUT" && e.message.endsWith("user specified timeout")
            ? "user specified timeout"
            : `connect(2) for ${ai.ipAddress.includes(":") ? `[${ai.ipAddress}]` : ai.ipAddress}:${ai.ipPort}`;
        lastError =
          typeof errno === "function" ? new (errno as new (mesg: string) => Error)(mesg) : e;
      }
    }
    if (lastError) throw lastError;
    throw new SocketError("no appropriate local address");
  }

  /**
   * `Socket.getaddrinfo` (`vendor/ruby/v3.3.11/ext/socket/socket.c:1213`), the
   * `AI_NUMERICHOST` arm only: getaddrinfo(3) parses the host with glibc's
   * `__inet_aton_exact` and `inet_pton(AF_INET6)` and never queries DNS, so it
   * is answered synchronously here. Any other flag needs the resolver.
   *
   * @noRailsEquivalent PERMANENT
   */
  static getaddrinfo(
    host: string,
    service: number | string | null = null,
    family: number = Socket.AF_UNSPEC,
    socktype: number = 0,
    protocol: number = 0,
    flags: number = 0,
  ): [string, number, string, string, number, number, number][] {
    if ((flags & Socket.AI_NUMERICHOST) === 0) {
      throw new NotImplementedError("Socket.getaddrinfo needs AI_NUMERICHOST");
    }
    const port = service == null ? 0 : Number(service);
    const proto = protocol || (socktype === Socket.SOCK_STREAM ? 6 : 0);
    if (family !== Socket.AF_INET6) {
      const v4 = _inetAtonExact(host);
      if (v4 !== null) return [["AF_INET", port, v4, v4, Socket.AF_INET, socktype, proto]];
    }
    if (family !== Socket.AF_INET) {
      const v6 = _inetPton6(host);
      if (v6 !== null) return [["AF_INET6", port, v6, v6, Socket.AF_INET6, socktype, proto]];
    }
    throw new ResolutionError("getaddrinfo: Name or service not known");
  }

  /**
   * `Socket.ip_address_list` (`vendor/ruby/v3.3.11/ext/socket/socket.c:1553`),
   * over the OS adapter's interfaces.
   *
   * @noRailsEquivalent PERMANENT
   */
  static ipAddressList(): Addrinfo[] {
    const adapter = getOs();
    if (adapter.ipAddressList === undefined) {
      throw new NotImplementedError("ip_address_list() function is unimplemented on this machine");
    }
    return adapter.ipAddressList().map((address) => new Addrinfo(address, 0));
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Socket.gethostname`
   * (`vendor/ruby/v3.3.11/ext/socket/socket.c:847`).
   */
  static gethostname(): string {
    const adapter = getProcessAdapter();
    if (adapter.hostname == null) {
      throw new NotImplementedError("gethostname() function is unimplemented on this machine");
    }
    return adapter.hostname();
  }
}

async function _withResolvTimeout<T>(resolution: Promise<T>, timeout: number | null): Promise<T> {
  if (timeout === null) return await resolution;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new ResolutionError("getaddrinfo: Temporary failure in name resolution")),
      timeout * 1000,
    );
  });
  try {
    return await Promise.race([resolution, expired]);
  } finally {
    clearTimeout(timer);
  }
}
