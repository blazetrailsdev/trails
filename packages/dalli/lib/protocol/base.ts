import memjs from "memjs";
import {
  DalliError,
  NetworkError,
  NOT_FOUND,
  RetryableNetworkError,
  RingError,
  ServerError,
  ValueOverMaxSize,
  Dalli,
} from "../dalli.js";
import { TtlSanitizer } from "./ttl-sanitizer.js";
import { ValueMarshaller } from "./value-marshaller.js";
import type { RequestOptions } from "./value-serializer.js";

type Bytes = Uint8Array;

export interface MemjsResponse {
  header: { opcode: number; opaque: number; status: number; totalBodyLength: number; cas: Buffer };
  key: Buffer;
  val: Buffer;
  extras: Buffer;
}
type ResponseHandler = ((response: MemjsResponse) => void) & { quiet?: boolean };

export interface MemjsServer {
  host: string;
  port: number;
  wakeupAt?: number;
  responseCallbacks: Record<number, unknown>;
  errorCallbacks: Record<number, unknown>;
  onResponse(seq: number, func: ResponseHandler): void;
  onError(seq: number, func: (error: Error) => void): void;
  write(request: Buffer): void;
  close(): void;
}

export interface MemjsClient {
  servers: MemjsServer[];
  options: Record<string, unknown>;
  seq: number;
  server(key: string): MemjsServer | null;
  incrSeq(): void;
  perform(
    key: string,
    request: Buffer,
    seq: number,
    callback: (err: Error | null, response: MemjsResponse | null) => void,
  ): void;
}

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
const STAT = 0x10;
const TOUCH = 0x1c;

const SUCCESS = 0x00;
const KEY_NOT_FOUND = 0x01;
const KEY_EXISTS = 0x02;
const VALUE_TOO_LARGE = 0x03;
const ITEM_NOT_STORED = 0x05;

function frame(
  client: MemjsClient,
  opcode: number,
  key: string,
  extras: Buffer | string,
  value: Bytes | string,
  cas: number | null = null,
): [Buffer, number] {
  client.incrSeq();
  const seq = client.seq;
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

function bytes(buf: Buffer): Bytes {
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
}

function casOf(response: MemjsResponse): number {
  return Number(response.header.cas.readBigUInt64BE(0));
}

export class Base {
  readonly server: MemjsServer;
  /** @internal */
  private _client: MemjsClient;
  /** @internal */
  private _valueMarshaller: ValueMarshaller;
  /** @internal */
  private _options: { [key: string]: unknown };
  /** @internal */
  private _failCount = 0;

  constructor(client: MemjsClient, server: MemjsServer, options: { [key: string]: unknown } = {}) {
    this._client = client;
    this.server = server;
    this._options = options;
    this._valueMarshaller = new ValueMarshaller(options);
  }

  get hostname(): string {
    return this.server.host;
  }

  get port(): number {
    return this.server.port;
  }

  get name(): string {
    return `${this.hostname}:${this.port}`;
  }

  async request(opkey: string, ...args: unknown[]): Promise<unknown> {
    this.verifyState(opkey);

    try {
      const response = await (
        this as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>
      )[opkey](...args);
      this._failCount = 0;
      return response;
    } catch (e) {
      if (e instanceof DalliError) throw e;
      if (!(e instanceof Error)) throw e;
      throw this.errorOnRequest(e);
    }
  }

  /** @internal */
  private verifyState(_opkey: string): void {
    if (!this.isAlive()) throw new NetworkError(`${this.name} is down`);
  }

  /** @internal */
  private errorOnRequest(error: Error): NetworkError {
    this._failCount += 1;
    const maxAllowedFailures = (this._options.socketMaxFailures as number | undefined) ?? 2;
    if (this._failCount < maxAllowedFailures) {
      return new RetryableNetworkError(`${this.name} failed: ${error.message}`);
    }

    this._failCount = 0;
    const downRetryDelay = (this._options.downRetryDelay as number | undefined) ?? 30;
    this.server.wakeupAt = Date.now() + downRetryDelay * 1000;
    return new NetworkError(`${this.name} is down: ${error.message}`, { cause: error });
  }

  isAlive(): boolean {
    return !(this.server.wakeupAt != null && this.server.wakeupAt > Date.now());
  }

  close(): void {
    this.server.close();
  }

  isRawMode(): boolean {
    return !!this._options.raw;
  }

  /** @internal */
  private perform(key: string, [request, seq]: [Buffer, number]): Promise<MemjsResponse> {
    return new Promise((resolve, reject) => {
      this._client.perform(key, request, seq, (err, response) => {
        if (err) {
          reject(
            err.message === "No servers available" ? new RingError("No server available") : err,
          );
        } else {
          resolve(response!);
        }
      });
    });
  }

  /** @internal */
  private write([request, seq]: [Buffer, number], handler: ResponseHandler): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.onResponse(
        seq,
        Object.assign(
          (response: MemjsResponse) => {
            try {
              handler(response);
              if (!handler.quiet || response.header.totalBodyLength === 0) resolve();
            } catch (e) {
              reject(e);
            }
          },
          { quiet: handler.quiet },
        ),
      );
      this.server.onError(seq, (error) =>
        setTimeout(() => reject(error), 1000 * (Number(this._client.options.retry_delay) || 0)),
      );
      this.server.write(request);
    });
  }

  /** @internal */
  private raiseUnexpected(response: MemjsResponse): never {
    const message = response.val.toString() || `status ${response.header.status}`;
    if (response.header.status === VALUE_TOO_LARGE) throw new ValueOverMaxSize(message);
    throw new ServerError(message);
  }

  /** @internal */
  private retrieve(response: MemjsResponse, raw: boolean): unknown {
    const bitflags = raw ? 0 : response.extras.length >= 4 ? response.extras.readUInt32BE(0) : 0;
    return this._valueMarshaller.retrieve(bytes(response.val), bitflags);
  }

  async get(key: string, options: RequestOptions = null): Promise<unknown> {
    const response = await this.perform(key, frame(this._client, GET, key, "", ""));
    switch (response.header.status) {
      case SUCCESS:
        return this.retrieve(response, this.isRawMode() || !!options?.raw);
      case KEY_NOT_FOUND:
        return options?.cacheNils ? NOT_FOUND : null;
      default:
        this.raiseUnexpected(response);
    }
  }

  async touch(key: string, ttl: unknown): Promise<true | null> {
    const extras = Buffer.alloc(4);
    extras.writeInt32BE(TtlSanitizer.sanitize(ttl));
    const response = await this.perform(key, frame(this._client, TOUCH, key, extras, ""));
    if (response.header.status === SUCCESS) return true;
    if (response.header.status === KEY_NOT_FOUND) return null;
    this.raiseUnexpected(response);
  }

  async cas(key: string, options: RequestOptions = null): Promise<[unknown, number]> {
    const response = await this.perform(key, frame(this._client, GET, key, "", ""));
    if (response.header.status === KEY_NOT_FOUND) return [null, 0];
    if (response.header.status !== SUCCESS) this.raiseUnexpected(response);

    return [this.retrieve(response, this.isRawMode() || !!options?.raw), casOf(response)];
  }

  async set(
    key: string,
    value: unknown,
    ttl: unknown,
    cas: number | null,
    options: RequestOptions,
  ): Promise<number | false> {
    return await this.writeStorageReq(SET, key, value, ttl, cas, options);
  }

  async add(
    key: string,
    value: unknown,
    ttl: unknown,
    options: RequestOptions,
  ): Promise<number | false> {
    return await this.writeStorageReq(ADD, key, value, ttl, null, options);
  }

  async replace(
    key: string,
    value: unknown,
    ttl: unknown,
    cas: number | null,
    options: RequestOptions,
  ): Promise<number | false> {
    return await this.writeStorageReq(REPLACE, key, value, ttl, cas, options);
  }

  async writeStorageReq(
    mode: number,
    key: string,
    rawValue: unknown,
    ttl: unknown = null,
    cas: number | null = null,
    options: RequestOptions = {},
  ): Promise<number | false> {
    const [value, bitflags] = this._valueMarshaller.store(
      key,
      rawValue,
      this.isRawMode() ? { ...options, raw: true } : options,
    );
    const extras = Buffer.alloc(8);
    extras.writeUInt32BE(bitflags, 0);
    extras.writeInt32BE(ttl == null ? 0 : TtlSanitizer.sanitize(ttl), 4);
    const response = await this.perform(key, frame(this._client, mode, key, extras, value, cas));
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

  async delete(key: string, cas: number | null, _options: RequestOptions = null): Promise<boolean> {
    const response = await this.perform(key, frame(this._client, DELETE, key, "", "", cas));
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

  async decr(
    key: string,
    count: number,
    ttl: unknown,
    initial: number | null,
    options: RequestOptions = null,
  ): Promise<number | null> {
    return await this.decrIncr(false, key, count, ttl, initial, options);
  }

  async incr(
    key: string,
    count: number,
    ttl: unknown,
    initial: number | null,
    options: RequestOptions = null,
  ): Promise<number | null> {
    return await this.decrIncr(true, key, count, ttl, initial, options);
  }

  async decrIncr(
    incr: boolean,
    key: string,
    delta: number,
    ttl: unknown,
    initial: number | null,
    _options: RequestOptions = null,
  ): Promise<number | null> {
    const extras = Buffer.alloc(20);
    extras.writeBigUInt64BE(BigInt(delta), 0);
    extras.writeBigUInt64BE(BigInt(initial ?? 0), 8);
    if (initial == null) extras.writeUInt32BE(0xffffffff, 16);
    else extras.writeInt32BE(TtlSanitizer.sanitize(ttl), 16);
    const response = await this.perform(
      key,
      frame(this._client, incr ? INCREMENT : DECREMENT, key, extras, ""),
    );
    switch (response.header.status) {
      case SUCCESS:
        return Number(response.val.readBigUInt64BE(0));
      case KEY_NOT_FOUND:
        return null;
      default:
        this.raiseUnexpected(response);
    }
  }

  async flush(delay = 0): Promise<true> {
    const extras = Buffer.alloc(4);
    extras.writeUInt32BE(delay);
    let status = SUCCESS;
    await this.write(frame(this._client, FLUSH, "", extras, ""), (response) => {
      status = response.header.status;
    });
    if (status !== SUCCESS) throw new ServerError(`flush failed: status ${status}`);
    return true;
  }

  async stats(info: string | null = null): Promise<Record<string, string>> {
    const values: Record<string, string> = {};
    await this.write(
      frame(this._client, STAT, info ?? "", "", ""),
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

  async resetStats(): Promise<true> {
    await this.stats("reset");
    return true;
  }

  async version(): Promise<string> {
    let version = "";
    await this.write(frame(this._client, VERSION, "", "", ""), (response) => {
      version = response.val.toString();
    });
    return version;
  }

  async readMultiReq(
    keys: string[],
    options: RequestOptions = null,
  ): Promise<Map<string, unknown>> {
    const results = new Map<string, unknown>();
    let error: unknown = null;
    const raw = this.isRawMode() || !!options?.raw;
    const seqs: number[] = [];
    const buffers: Buffer[] = [];
    for (const key of keys) {
      const [request, seq] = frame(this._client, GETKQ, key, "", "");
      seqs.push(seq);
      buffers.push(request);
      this.server.onResponse(seq, (response) => {
        if (response.header.status !== SUCCESS) return;
        try {
          results.set(response.key.toString(), this.retrieve(response, raw));
        } catch (e) {
          error ??= e;
        }
      });
    }
    const [noop, noopSeq] = frame(this._client, NOOP, "", "", "");
    try {
      await this.write([Buffer.concat([...buffers, noop]), noopSeq], () => undefined);
    } finally {
      for (const seq of seqs) {
        delete this.server.responseCallbacks[seq];
        delete this.server.errorCallbacks[seq];
      }
    }
    if (error !== null) throw error;
    return results;
  }
}

Dalli.Protocol.Base = Base;
