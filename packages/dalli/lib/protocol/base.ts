import memjs from "memjs";
import type { CacheResultHash } from "../cache-result.js";
import {
  DalliError,
  MarshalError,
  NOT_FOUND,
  NetworkError,
  NotPermittedMultiOpError,
  QUIET,
  RetryableNetworkError,
  ServerError,
  UnmarshalError,
  ValueOverMaxSize,
  Dalli,
} from "../dalli.js";
import {
  ConnectionManager,
  nextOpaque,
  type MemjsResponse,
  type ResponseHandler,
} from "./connection-manager.js";
import { ServerConfigParser } from "./server-config-parser.js";
import { StringMarshaller } from "./string-marshaller.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { bindOwner, type Monitor } from "@blazetrails/ruby-compat/monitor";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { isPlainHash, rbInspect, rbObjClassname, rtest } from "@blazetrails/ruby-compat/object";
import { ServersArgNormalizer } from "../servers-arg-normalizer.js";
import { TtlSanitizer } from "./ttl-sanitizer.js";
import { ValueMarshaller } from "./value-marshaller.js";
import type {
  DeleteOptions,
  MetadataOptions,
  ReadOptions,
  RequestOptions,
  RoutingOptions,
  WriteOptions,
} from "./value-serializer.js";
import type { ClientOptions } from "../client.js";

type Bytes = Uint8Array;

const GET = 0x00;
const SET = 0x01;
const ADD = 0x02;
const REPLACE = 0x03;
const DELETE = 0x04;
const INCREMENT = 0x05;
const DECREMENT = 0x06;
const FLUSH = 0x08;
const NOOP = 0x0a;
const VERSION = 0x0b;
const GETKQ = 0x0d;
const APPEND = 0x0e;
const PREPEND = 0x0f;
const STAT = 0x10;
const SETQ = 0x11;
const DELETEQ = 0x14;
const TOUCH = 0x1c;
const GAT = 0x1d;

const QUIET_OPCODES: Record<number, number> = {
  [SET]: SETQ,
  [ADD]: 0x12,
  [REPLACE]: 0x13,
  [DELETE]: DELETEQ,
  [INCREMENT]: 0x15,
  [DECREMENT]: 0x16,
  [FLUSH]: 0x18,
  [APPEND]: 0x19,
  [PREPEND]: 0x1a,
};

const SUCCESS = 0x00;
const KEY_NOT_FOUND = 0x01;
const KEY_EXISTS = 0x02;
const VALUE_TOO_LARGE = 0x03;
const ITEM_NOT_STORED = 0x05;

const VIVIFIED = 0x40000000;

// eslint-disable-next-line no-control-regex
const ROUTING_TOKEN_FORBIDDEN = /[\x00-\x20\x7F]/;

/** @noRailsEquivalent PERMANENT */
function frame(
  opcode: number,
  key: string,
  extras: Buffer | string,
  value: Bytes | string,
  cas: number | bigint | null = null,
  ttl: number | null = null,
  flags: {
    stale?: true;
    ttl?: number;
    dropValue?: true;
    pToken?: unknown;
    lToken?: unknown;
  } = {},
): [Buffer, number] {
  if (flags.ttl != null && !flags.stale) {
    throw new ArgumentError("ttl requires stale: true");
  }
  if (flags.pToken != null || flags.lToken != null) {
    for (const [name, value] of Object.entries({ p_token: flags.pToken, l_token: flags.lToken })) {
      if (value == null || value === "") continue;
      if (typeof value !== "string") {
        throw new ArgumentError(`${name} must be a String, got ${rbObjClassname(value)}`);
      }
      if (ROUTING_TOKEN_FORBIDDEN.test(value)) {
        throw new ArgumentError(`${name} must not contain whitespace or control characters`);
      }
    }
  }
  if (flags.stale || flags.dropValue) {
    const option = flags.stale ? "invalidate" : "drop_value";
    throw new NotImplementedError(`${option} needs memcached's meta protocol`);
  }
  if (ttl !== null) {
    const expiration = ttl < 0 ? TtlSanitizer.MAX_ACCEPTABLE_EXPIRATION_INTERVAL + 1 : ttl;
    (extras as Buffer).writeInt32BE(expiration, extras.length - 4);
  }
  const seq = nextOpaque();
  const request = memjs.Utils.makeRequestBuffer(
    opcode,
    key,
    extras,
    typeof value === "string" ? value : Buffer.from(value.buffer, value.byteOffset, value.length),
    seq,
  );
  if (cas) request.writeBigUInt64BE(BigInt(cas), 16);
  return [request, seq];
}

function integer(value: bigint): number | bigint {
  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value;
}

/** @noRailsEquivalent PERMANENT */
function bytes(buf: Buffer): Bytes {
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
}

/** @noRailsEquivalent PERMANENT */
function casOf(response: MemjsResponse): number | bigint {
  return integer(response.header.cas.readBigUInt64BE(0));
}

export class Base {
  static readonly RESEND_SAFE_OPS = Object.freeze([
    "get",
    "gat",
    "touch",
    "cas",
    "version",
    "stats",
    "resetStats",
    "noop",
    "flush",
    "readMultiReq",
    "readMultiWithMetadataReq",
    "pipelinedGet",
    "pipelinedGetInterleaved",
    "writeMultiReq",
    "pipelinedSet",
    "deleteMultiReq",
    "pipelinedDelete",
    "finishPipelinedDelete",
  ]);

  static readonly ALLOWED_QUIET_OPS = Object.freeze([
    "add",
    "replace",
    "set",
    "delete",
    "incr",
    "decr",
    "append",
    "prepend",
    "flush",
    "noop",
  ]);

  weight: number;
  options: ClientOptions;
  /** @internal */
  private _rawMode: boolean;
  /** @internal */
  private _valueMarshaller: ValueMarshaller | StringMarshaller;
  /** @internal */
  private _connectionManager: ConnectionManager;
  /** @internal */
  private _version: string | null = null;

  constructor(attribs: string, clientOptions: ClientOptions = {}) {
    const [hostname, port, socketType, weight, userCreds] = ServerConfigParser.parse(attribs);
    this.weight = weight;
    this.warnUriCredentials(userCreds);
    this.options = clientOptions;
    this._rawMode = !!clientOptions.raw;
    this._valueMarshaller = this._rawMode
      ? new StringMarshaller(this.options)
      : new ValueMarshaller(this.options);
    this._connectionManager = new ConnectionManager(hostname, port, socketType, this.options);
  }

  serializer(): ReturnType<(ValueMarshaller | StringMarshaller)["serializer"]> {
    return this._valueMarshaller.serializer();
  }

  compressor(): ReturnType<(ValueMarshaller | StringMarshaller)["compressor"]> {
    return this._valueMarshaller.compressor();
  }

  compressionMinSize(): number | null {
    return this._valueMarshaller.compressionMinSize();
  }

  isCompressByDefault(): boolean {
    return this._valueMarshaller.isCompressByDefault();
  }

  get name(): string {
    return this._connectionManager.name;
  }

  get hostname(): string {
    return this._connectionManager.hostname;
  }

  get port(): number | null {
    return this._connectionManager.port;
  }

  get socketType(): string {
    return this._connectionManager.socketType;
  }

  get socketTimeout(): number {
    return this._connectionManager.socketTimeout;
  }

  async close(): Promise<void> {
    this._connectionManager.close();
  }

  upBang(): void {
    this._connectionManager.upBang();
  }

  downBang(error: Error | null = null): never {
    this._connectionManager.downBang(error);
  }

  isReconnectDownServer(): boolean {
    return this._connectionManager.isReconnectDownServer();
  }

  raiseDownError(): never {
    this._connectionManager.raiseDownError();
  }

  isQuietResponsesPending(): boolean {
    return this._connectionManager.isQuietResponsesPending();
  }

  isConnected(): boolean {
    return this._connectionManager.isConnected();
  }

  isRawMode(): boolean {
    return this._rawMode;
  }

  isRawRequest(options: ReadOptions | null | undefined): boolean {
    return this.isRawMode() || (options != null && typeof options === "object" && !!options.raw);
  }

  async request(opkey: string, ...args: unknown[]): Promise<unknown> {
    this._connectionManager.checkDeadlineBang();
    await this.verifyState(opkey);

    let requestCompleted = false;
    try {
      await this.drainPendingQuietResponses(opkey);
      this._connectionManager.startRequestBang();
      const response = await (
        this as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>
      )[opkey](...args);
      this.finishRequest(opkey);
      requestCompleted = true;
      return response;
    } catch (e) {
      if (e instanceof RetryableNetworkError) {
        this.raiseUnlessResendSafeBang(e, opkey, args);
        throw e;
      }
      if (
        e instanceof MarshalError ||
        e instanceof UnmarshalError ||
        e instanceof ValueOverMaxSize ||
        e instanceof NotImplementedError
      ) {
        if (e instanceof MarshalError) this.logMarshalErr(args[0], e);
        this._connectionManager.abortRequestBang();
        requestCompleted = true;
        throw e;
      }
      if (e instanceof DalliError) throw e;
      if (e instanceof Error) {
        this.logUnexpectedErr(e);
        await this.close();
      }
      throw e;
    } finally {
      if (!requestCompleted) await this.close();
    }
  }

  /** @missingRailsArgs debug — PERMANENT */
  async isAlive(): Promise<boolean> {
    for (;;) {
      try {
        return await this.ensureConnectedBang();
      } catch (e) {
        if (e instanceof RetryableNetworkError) {
          Dalli.logger().debug(rbInspect(e));
          Dalli.logger().debug(
            `retrying connection attempt to ${this.name} because of network error`,
          );
          continue;
        }
        if (e instanceof NetworkError) return false;
        throw e;
      }
    }
  }

  lockBang(): Promise<void> | void {}

  unlockBang(): void {}

  isQuiet(): boolean | null {
    return Thread.current().get(QUIET) as boolean | null;
  }

  isMulti(): boolean | null {
    return this.isQuiet();
  }

  /** @internal */
  private warnUriCredentials(userCreds: {
    username?: string | null;
    password?: string | null;
  }): void {
    if (userCreds.username == null && userCreds.password == null) return;

    Dalli.logger().warn(ServersArgNormalizer.URI_CREDENTIAL_WARNING);
  }

  /** @internal */
  private raiseUnlessResendSafeBang(
    err: RetryableNetworkError,
    opkey: string,
    args: unknown[],
  ): void {
    if (!err.isRequestSent()) return;
    if (this.isResendSafe(opkey, args)) return;

    throw new NetworkError(
      `${this.name}: ${opkey} failed after it was sent, so it may have been applied; ` +
        `not retrying it. ${err.message}`,
    );
  }

  /** @internal */
  private isResendSafe(opkey: string, args: unknown[]): boolean {
    switch (opkey) {
      case "set":
      case "replace":
        return this.isNoCas(args[3]);
      case "delete":
        return this.isNoCas(args[1]);
      case "metaGet": {
        const options = args[1] as RequestOptions;
        return !(options != null && (rtest(options.vivifyTtl) || rtest(options.recacheTtl)));
      }
      default:
        return Base.RESEND_SAFE_OPS.includes(opkey);
    }
  }

  /** @internal */
  private isNoCas(cas: unknown): boolean {
    return cas == null || Number(cas) === 0;
  }

  /** @internal */
  private finishRequest(opkey: string): void {
    switch (opkey) {
      case "pipelinedSet":
      case "pipelinedDelete":
        this._connectionManager.finishUnansweredRequestBang();
        break;
      default:
        if (this.isQuiet() && opkey !== "noop") {
          this._connectionManager.markQuietResponsesPendingBang();
          this._connectionManager.finishUnansweredRequestBang();
        } else {
          this._connectionManager.finishRequestBang();
        }
    }
  }

  /** @internal */
  private async drainPendingQuietResponses(opkey: string): Promise<void> {
    if (!(this._connectionManager.isQuietResponsesPending() && opkey !== "noop" && !this.isQuiet()))
      return;

    await this.noop();
  }

  /** @internal */
  private verifyAllowedQuietBang(opkey: string): void {
    if (Base.ALLOWED_QUIET_OPS.includes(opkey)) return;

    throw new NotPermittedMultiOpError(`The operation ${opkey} is not allowed in a quiet block.`);
  }

  /** @internal */
  private async verifyState(opkey: string): Promise<void> {
    this._connectionManager.confirmReadyBang();
    if (this.isQuiet()) this.verifyAllowedQuietBang(opkey);

    if (!(await this.ensureConnectedBang())) this.raiseDownError();
  }

  /** @internal */
  private async ensureConnectedBang(): Promise<boolean> {
    if (this.isConnected()) return true;
    if (!this.isReconnectDownServer()) return false;

    await this.connect();
    return this.isConnected();
  }

  /** @internal */
  private isCacheNils(opts: ReadOptions | null | undefined): boolean {
    if (!isPlainHash(opts)) return false;

    return opts.cacheNils != null && opts.cacheNils !== false;
  }

  /** @internal */
  private routingTokenKwargs(opts: RoutingOptions | null | undefined): {
    pToken?: unknown;
    lToken?: unknown;
  } {
    if (!this.isRoutingTokens(opts)) return {};

    return { pToken: opts!.pToken, lToken: opts!.lToken };
  }

  /** @internal */
  private isRoutingTokens(opts: RoutingOptions | null | undefined): boolean {
    return isPlainHash(opts) && (rtest(opts.pToken) || rtest(opts.lToken));
  }

  /** @internal */
  private tombstoneKwargs(opts: DeleteOptions | null | undefined): {
    stale?: true;
    ttl?: number;
    dropValue?: true;
  } {
    if (!isPlainHash(opts)) return {};

    const kwargs: ReturnType<Base["tombstoneKwargs"]> = {};
    if (rtest(opts.invalidate)) kwargs.stale = true;
    if (rtest(opts.tombstoneTtl)) kwargs.ttl = TtlSanitizer.sanitize(opts.tombstoneTtl);
    if (rtest(opts.dropValue)) kwargs.dropValue = true;
    return kwargs;
  }

  /** @internal */
  private async connect(): Promise<void> {
    await this._connectionManager.withinConnectDeadline(async () => {
      await this._connectionManager.establishConnection();
      this._version = await this.version();
    });
    this.upBang();
  }

  /** @internal */
  private logMarshalErr(key: unknown, err: Error): void {
    if (key instanceof Map) key = [...key.keys()].join("', '");
    Dalli.logger().error(`Marshalling error for key '${String(key)}': ${err.message}`);
    Dalli.logger().error(
      "You are trying to cache a Ruby object which cannot be serialized to memcached.",
    );
  }

  /** @internal */
  private logUnexpectedErr(err: Error): void {
    Dalli.logger().error(
      `Unexpected exception during Dalli request: ${err.constructor.name}: ${err.message}`,
    );
    Dalli.logger().error(err.stack ?? "");
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private write(frameAndOpaque: [Buffer, number], handler: ResponseHandler | null): Promise<void> {
    return this._connectionManager.write(frameAndOpaque, handler);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private async perform(_key: string, frameAndOpaque: [Buffer, number]): Promise<MemjsResponse> {
    let response: MemjsResponse | null = null;
    await this.write(frameAndOpaque, (r) => {
      response = r;
    });
    return response!;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  async performUnlessQuiet(
    key: string,
    frameAndOpaque: [Buffer, number],
  ): Promise<MemjsResponse | null> {
    if (!this.isQuiet()) return await this.perform(key, frameAndOpaque);

    const [request] = frameAndOpaque;
    request[1] = QUIET_OPCODES[request[1]];
    await this.write(frameAndOpaque, null);
    return null;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private raiseUnexpected(response: MemjsResponse): never {
    const message = response.val.toString() || `status ${response.header.status}`;
    if (response.header.status === VALUE_TOO_LARGE) throw new ValueOverMaxSize(message);
    throw new ServerError(message);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private retrieve(response: MemjsResponse, raw: boolean): unknown {
    const bitflags = raw ? 0 : response.extras.length >= 4 ? response.extras.readUInt32BE(0) : 0;
    if ((bitflags & VIVIFIED) !== 0 && response.val.length === 0) return "";
    return this._valueMarshaller.retrieve(bytes(response.val), bitflags);
  }

  /** @noRailsEquivalent PERMANENT */
  async get(key: string, options: ReadOptions | null = null): Promise<unknown> {
    const request = frame(GET, key, "", "", null, null, this.routingTokenKwargs(options));
    const response = await this.perform(key, request);
    switch (response.header.status) {
      case SUCCESS:
        return this.retrieve(response, this.isRawRequest(options));
      case KEY_NOT_FOUND:
        return this.isCacheNils(options) ? NOT_FOUND : null;
      default:
        this.raiseUnexpected(response);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async gat(key: string, ttl: unknown, options: ReadOptions | null = null): Promise<unknown> {
    ttl = TtlSanitizer.sanitize(ttl);
    const kwargs = this.routingTokenKwargs(options);
    const request = frame(GAT, key, Buffer.alloc(4), "", null, ttl as number, kwargs);
    const response = await this.perform(key, request);
    switch (response.header.status) {
      case SUCCESS:
        return this.retrieve(response, this.isRawRequest(options));
      case KEY_NOT_FOUND:
        return this.isCacheNils(options) ? NOT_FOUND : null;
      default:
        this.raiseUnexpected(response);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async touch(key: string, ttl: unknown): Promise<true | null> {
    const request = frame(TOUCH, key, Buffer.alloc(4), "", null, TtlSanitizer.sanitize(ttl));
    const response = await this.perform(key, request);
    if (response.header.status === SUCCESS) return true;
    if (response.header.status === KEY_NOT_FOUND) return null;
    this.raiseUnexpected(response);
  }

  /** @noRailsEquivalent PERMANENT */
  async cas(key: string, options: ReadOptions | null = null): Promise<[unknown, number | bigint]> {
    const request = frame(GET, key, "", "", null, null, this.routingTokenKwargs(options));
    const response = await this.perform(key, request);
    if (response.header.status === KEY_NOT_FOUND) return [null, 0];
    if (response.header.status !== SUCCESS) this.raiseUnexpected(response);

    return [this.retrieve(response, this.isRawRequest(options)), casOf(response)];
  }

  /** @noRailsEquivalent PERMANENT */
  async metaGet(key: string, options: MetadataOptions = {}): Promise<CacheResultHash> {
    const vivify = rtest(options.vivifyTtl);
    const kwargs = this.routingTokenKwargs(options);
    let response = await this.perform(key, frame(GET, key, "", "", null, null, kwargs));
    let wonRecache = false;
    while (vivify && !wonRecache && response.header.status === KEY_NOT_FOUND) {
      const extras = Buffer.alloc(8);
      extras.writeUInt32BE(VIVIFIED, 0);
      const ttl = TtlSanitizer.sanitize(options.vivifyTtl);
      response = await this.perform(key, frame(ADD, key, extras, "", null, ttl, kwargs));
      wonRecache = response.header.status === SUCCESS;
      if (wonRecache) response = { ...response, extras };
      else if (response.header.status === KEY_EXISTS) {
        response = await this.perform(key, frame(GET, key, "", "", null, null, kwargs));
      }
    }
    const miss = response.header.status === KEY_NOT_FOUND;
    if (!miss && response.header.status !== SUCCESS) this.raiseUnexpected(response);

    const { extras, val } = response;
    const stub =
      val.length === 0 && extras.length >= 4 && (extras.readUInt32BE(0) & VIVIFIED) !== 0;
    const result: CacheResultHash = {
      value: null,
      cas: miss ? 0 : casOf(response),
      wonRecache,
      stale: false,
      lostRecache: stub && !wonRecache,
      miss,
    };
    if (rtest(options.returnHitStatus)) result.hitBefore = null;
    if (rtest(options.returnLastAccess)) result.lastAccess = null;
    if (rtest(options.returnTtlRemaining)) result.ttlRemaining = null;
    if (!miss) result.value = this.retrieve(response, this.isRawRequest(options));
    else if (this.isCacheNils(options)) result.value = NOT_FOUND;
    return result;
  }

  /** @noRailsEquivalent PERMANENT */
  async set(
    key: string,
    value: unknown,
    ttl: unknown,
    cas: number | bigint | null,
    options: WriteOptions | null | undefined,
  ): Promise<number | bigint | false | null> {
    return await this.writeStorageReq(SET, key, value, ttl, cas, options);
  }

  /** @noRailsEquivalent PERMANENT */
  async add(
    key: string,
    value: unknown,
    ttl: unknown,
    options: WriteOptions | null | undefined,
  ): Promise<number | bigint | false | null> {
    return await this.writeStorageReq(ADD, key, value, ttl, null, options);
  }

  /** @noRailsEquivalent PERMANENT */
  async replace(
    key: string,
    value: unknown,
    ttl: unknown,
    cas: number | bigint | null,
    options: WriteOptions | null | undefined,
  ): Promise<number | bigint | false | null> {
    return await this.writeStorageReq(REPLACE, key, value, ttl, cas, options);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  storageFrame(
    opcode: number,
    key: string,
    rawValue: unknown,
    ttl: unknown,
    cas: number | bigint | null,
    options: WriteOptions | null | undefined,
  ): [Buffer, number] {
    const [value, bitflags] = this._valueMarshaller.store(key, rawValue, options);
    const extras = Buffer.alloc(8);
    extras.writeUInt32BE(bitflags, 0);
    const expiration = ttl == null ? 0 : TtlSanitizer.sanitize(ttl);
    return frame(opcode, key, extras, value, cas, expiration, this.routingTokenKwargs(options));
  }

  /** @noRailsEquivalent PERMANENT */
  async writeStorageReq(
    mode: number,
    key: string,
    rawValue: unknown,
    ttl: unknown = null,
    cas: number | bigint | null = null,
    options: WriteOptions | null = {},
  ): Promise<number | bigint | false | null> {
    const request = this.storageFrame(mode, key, rawValue, ttl, cas, options);
    const response = await this.performUnlessQuiet(key, request);
    if (response === null) return null;
    switch (response.header.status) {
      case SUCCESS:
        return casOf(response);
      case KEY_NOT_FOUND:
      case KEY_EXISTS:
      case ITEM_NOT_STORED:
        return false;
      default:
        this.raiseUnexpected(response);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async append(
    key: string,
    value: string | Bytes,
    options?: RoutingOptions | null,
  ): Promise<boolean | null> {
    return await this.writeAppendPrependReq(APPEND, key, value, options);
  }

  /** @noRailsEquivalent PERMANENT */
  async prepend(
    key: string,
    value: string | Bytes,
    options?: RoutingOptions | null,
  ): Promise<boolean | null> {
    return await this.writeAppendPrependReq(PREPEND, key, value, options);
  }

  /** @noRailsEquivalent PERMANENT */
  async writeAppendPrependReq(
    mode: number,
    key: string,
    value: string | Bytes,
    options: RoutingOptions | null = null,
  ): Promise<boolean | null> {
    const request = frame(mode, key, "", value, null, null, this.routingTokenKwargs(options));
    const response = await this.performUnlessQuiet(key, request);
    if (response === null) return null;
    switch (response.header.status) {
      case SUCCESS:
        return true;
      case KEY_NOT_FOUND:
      case ITEM_NOT_STORED:
        return false;
      default:
        this.raiseUnexpected(response);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async delete(
    key: string,
    cas: number | bigint | null,
    options: DeleteOptions | null = null,
  ): Promise<boolean | null> {
    const request = frame(DELETE, key, "", "", cas, null, {
      ...this.tombstoneKwargs(options),
      ...this.routingTokenKwargs(options),
    });
    const response = await this.performUnlessQuiet(key, request);
    if (response === null) return null;
    switch (response.header.status) {
      case SUCCESS:
        return true;
      case KEY_NOT_FOUND:
      case KEY_EXISTS:
        return false;
      default:
        this.raiseUnexpected(response);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async decr(
    key: string,
    count: number | bigint,
    ttl: unknown,
    initial: number | bigint | null,
    options: RoutingOptions | null = null,
  ): Promise<number | bigint | null> {
    return await this.decrIncr(false, key, count, ttl, initial, options);
  }

  /** @noRailsEquivalent PERMANENT */
  async incr(
    key: string,
    count: number | bigint,
    ttl: unknown,
    initial: number | bigint | null,
    options: RoutingOptions | null = null,
  ): Promise<number | bigint | null> {
    return await this.decrIncr(true, key, count, ttl, initial, options);
  }

  /** @noRailsEquivalent PERMANENT */
  async decrIncr(
    incr: boolean,
    key: string,
    delta: number | bigint,
    ttl: unknown,
    initial: number | bigint | null,
    options: RoutingOptions | null = null,
  ): Promise<number | bigint | null> {
    const extras = Buffer.alloc(20);
    extras.writeBigUInt64BE(BigInt(delta), 0);
    extras.writeBigUInt64BE(BigInt(initial ?? 0), 8);
    if (initial == null) extras.writeUInt32BE(0xffffffff, 16);
    const expiration = initial == null ? null : TtlSanitizer.sanitize(ttl);
    const opcode = incr ? INCREMENT : DECREMENT;
    const request = frame(
      opcode,
      key,
      extras,
      "",
      null,
      expiration,
      this.routingTokenKwargs(options),
    );
    const response = await this.performUnlessQuiet(key, request);
    if (response === null) return null;
    switch (response.header.status) {
      case SUCCESS:
        return integer(response.val.readBigUInt64BE(0));
      case KEY_NOT_FOUND:
        return null;
      default:
        this.raiseUnexpected(response);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async flush(delay = 0): Promise<true | null> {
    const extras = Buffer.alloc(4);
    extras.writeUInt32BE(delay);
    const response = await this.performUnlessQuiet("", frame(FLUSH, "", extras, ""));
    if (response === null) return null;
    const { status } = response.header;
    if (status !== SUCCESS) throw new ServerError(`flush failed: status ${status}`);
    return true;
  }

  /** @noRailsEquivalent PERMANENT */
  async stats(info: string | null = null): Promise<Record<string, string>> {
    const values: Record<string, string> = {};
    await this.write(
      frame(STAT, info ?? "", "", ""),
      Object.assign(
        (response: MemjsResponse) => {
          if (response.header.totalBodyLength === 0) return;
          values[response.key.toString()] = response.val.toString();
        },
        { quiet: true },
      ),
    );
    return values;
  }

  /** @noRailsEquivalent PERMANENT */
  async resetStats(): Promise<true> {
    await this.stats("reset");
    return true;
  }

  /** @noRailsEquivalent PERMANENT */
  async version(): Promise<string> {
    let version = "";
    await this.write(frame(VERSION, "", "", ""), (response) => {
      if (response.header.status !== SUCCESS) this.raiseUnexpected(response);
      version = response.val.toString();
    });
    return version;
  }

  /** @noRailsEquivalent PERMANENT */
  async readMultiReq(
    keys: string[],
    options: ReadOptions | null = null,
  ): Promise<Map<string, unknown>> {
    const results = new Map<string, unknown>();
    await this.pipelinedGet(keys, options, (key, value) => results.set(key, value));
    return results;
  }

  /** @noRailsEquivalent PERMANENT */
  async readMultiWithMetadataReq(
    keys: string[],
    options: ReadOptions | null = null,
  ): Promise<Map<string, CacheResultHash>> {
    const hash = new Map<string, CacheResultHash>();
    await this.pipelinedGet(keys, options, (key, value, cas) =>
      hash.set(key, { value, cas, stale: false, miss: false }),
    );
    return hash;
  }

  /** @noRailsEquivalent PERMANENT */
  async pipelinedSet(
    key: string,
    value: unknown,
    ttl: unknown,
    options: WriteOptions | null | undefined,
  ): Promise<void> {
    await this.write(this.storageFrame(SETQ, key, value, ttl, null, options), null);
  }

  /** @noRailsEquivalent PERMANENT */
  async writeMultiReq(
    pairs: Map<string, unknown>,
    ttl: unknown,
    reqOptions: WriteOptions | null | undefined,
  ): Promise<void> {
    let valueError: MarshalError | ValueOverMaxSize | null = null;
    const entries: [Buffer, number][] = [];
    for (const [key, rawValue] of pairs) {
      try {
        entries.push(this.storageFrame(SETQ, key, rawValue, ttl, null, reqOptions));
      } catch (e) {
        if (!(e instanceof MarshalError || e instanceof ValueOverMaxSize)) throw e;
        valueError ??= e;
      }
    }

    if (entries.length > 0) await this.noop(entries);
    if (valueError !== null) throw valueError;
  }

  /** @noRailsEquivalent PERMANENT */
  async pipelinedDelete(
    key: string,
    reqOptions: DeleteOptions | null = null,
  ): Promise<{ answered: boolean }> {
    const kwargs = {
      ...this.tombstoneKwargs(reqOptions),
      ...this.routingTokenKwargs(reqOptions),
    };
    const [request, seq] = frame(DELETEQ, key, "", "", null, null, kwargs);
    const sent = { answered: false };
    this._connectionManager.sock!.onResponse(
      seq,
      Object.assign(() => (sent.answered = true), { quiet: true }),
    );
    await this.write([request, seq], null);
    return sent;
  }

  /** @noRailsEquivalent PERMANENT */
  async finishPipelinedDelete(sent: { answered: boolean }[]): Promise<number> {
    await this.noop();
    return sent.length - sent.filter(({ answered }) => answered).length;
  }

  /** @noRailsEquivalent PERMANENT */
  async deleteMultiReq(keys: string[], reqOptions: DeleteOptions | null = null): Promise<number> {
    const kwargs = {
      ...this.tombstoneKwargs(reqOptions),
      ...this.routingTokenKwargs(reqOptions),
    };
    if (kwargs.ttl != null && !kwargs.stale) {
      throw new ArgumentError("tombstone_ttl requires invalidate: true");
    }
    let nonDeletions = 0;
    const requests = keys.map((key) => frame(DELETEQ, key, "", "", null, null, kwargs));
    await this.noop(requests, () => (nonDeletions += 1));
    return keys.length - nonDeletions;
  }

  /** @noRailsEquivalent PERMANENT */
  async noop(
    requests: [Buffer, number][] = [],
    onReply: (response: MemjsResponse) => void = () => {},
    onClosed?: () => never,
  ): Promise<void> {
    const sock = this._connectionManager.sock!;
    const quiet = Object.assign((r: MemjsResponse) => onReply(r), { quiet: true });
    for (const [, seq] of requests) sock.onResponse(seq, quiet);
    const [noop, noopSeq] = frame(NOOP, "", "", "");
    const buffer = Buffer.concat([...requests.map(([request]) => request), noop]);
    const handler = Object.assign(() => {}, { onClosed });
    await this.write([buffer, noopSeq], handler);
    this._connectionManager.clearQuietResponsesPendingBang();
    for (const seq of Object.keys(sock.responseCallbacks)) {
      if (Number(seq) < noopSeq) delete sock.responseCallbacks[Number(seq)];
    }
  }

  /** @internal */
  async pipelinedGet(
    keys: string[],
    options: ReadOptions | null | undefined,
    block: (key: string, value: unknown, cas: number | bigint, yielded: () => void) => unknown,
    stopped?: AbortSignal,
    locks?: (<T>(block: () => T) => T)[],
    drain?: (drained: () => void) => unknown,
  ): Promise<void> {
    const { _lock } = this as { _lock?: Monitor };
    if (_lock) locks?.push(bindOwner.call(_lock));
    if (stopped?.aborted) this.raisePipelineClosed();
    const { sock } = this._connectionManager;
    const yielded = () => {
      if (this._connectionManager.sock !== sock) this.raisePipelineClosed();
    };
    const abort = () => this._connectionManager.close();
    stopped?.addEventListener("abort", abort);
    let error: unknown = null;
    const raw = this.isRawRequest(options);
    const kwargs = this.routingTokenKwargs(options);
    try {
      await this.noop(
        keys.map((key) => frame(GETKQ, key, "", "", null, null, kwargs)),
        (response) => {
          if (response.header.status !== SUCCESS) return;
          try {
            const value = this.retrieve(response, raw);
            block(response.key.toString(), value, casOf(response), yielded);
          } catch (e) {
            error ??= e;
          }
        },
        () => this.raisePipelineClosed(),
      );
      if (this._connectionManager.sock === sock) this._connectionManager.restoreTimeout();
      if (drain) {
        await new Promise<void>((resolve) => {
          stopped?.addEventListener("abort", () => resolve());
          drain(resolve);
        });
        yielded();
      }
    } finally {
      stopped?.removeEventListener("abort", abort);
    }
    if (error !== null) throw error;
  }

  /** @internal */
  private raisePipelineClosed(): never {
    throw new DalliError(
      `The connection to ${this.name} closed while a get_multi was reading its replies ` +
        "(a request made from inside the get_multi block?)",
    );
  }
}

Dalli.Protocol.Base = Base;
