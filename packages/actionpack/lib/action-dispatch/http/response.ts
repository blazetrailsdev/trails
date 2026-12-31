import { rbObjDup } from "@blazetrails/ruby-compat/include";
import type { Time } from "@blazetrails/date";
import { cattrAccessor, include, presence, runLoadHooks } from "@blazetrails/activesupport";
import { aryJoin, rbCheckArrayType } from "@blazetrails/ruby-compat/array";
import { toEnum } from "@blazetrails/ruby-compat/enumerator";
import { File } from "@blazetrails/ruby-compat/file";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { getAsyncContext } from "@blazetrails/ruby-compat/async-context-adapter";
import { IO } from "@blazetrails/ruby-compat/io";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import {
  basicObjRespondTo,
  rbObjAsString,
  rbFSend,
  rbObjRespondTo,
  rbProcCall,
} from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { Struct } from "@blazetrails/ruby-compat/struct";
import {
  deleteSetCookieHeaderBang,
  Headers,
  HTTP_STATUS_CODES,
  ResponseHelpers as RackResponseHelpers,
  setCookieHeader,
  statusCode,
  unescape,
} from "@blazetrails/rack";
import { UNPROCESSABLE_CONTENT } from "../constants.js";
import type { CookieExpires, SetCookieOptions } from "../middleware/cookies.js";
import type { Request } from "./request.js";
import { Mime, type MimeType } from "./mime-type.js";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import {
  type CacheControlHash,
  cacheControlHeaders as _cacheControlHeaders,
  cacheControlSegments as _cacheControlSegments,
  generateStrongEtag as _generateStrongEtag,
  generateWeakEtag as _generateWeakEtag,
  Response as CacheResponse,
  handleConditionalGetBang as _handleConditionalGetBang,
  isDate as _isDate,
  isEtag as _isEtag,
  isLastModified as _isLastModified,
  isStrongEtag as _isStrongEtag,
  mergeAndNormalizeCacheControlBang as _mergeAndNormalizeCacheControlBang,
  isWeakEtag as _isWeakEtag,
  prepareCacheControlBang as _prepareCacheControlBang,
  strongEtag as _strongEtag,
  weakEtag as _weakEtag,
} from "./cache.js";
import {
  filteredLocation as _filteredLocation,
  locationFilterMatch as _locationFilterMatch,
  locationFilters as _locationFilters,
  parameterFilteredLocation as _parameterFilteredLocation,
} from "./filter-redirect.js";

const CONTENT_TYPE = "Content-Type";
const SET_COOKIE = "set-cookie";
const NO_CONTENT_CODES = [100, 101, 102, 103, 204, 205, 304] as const;
const CONTENT_TYPE_PARSER =
  /^(?<mime_type>[^;\s]+\s*(?:;\s*(?:(?!charset)[^;\s])+)*)?(?:;\s*charset=(?<quote>"?)(?<charset>[^;\s]+)\k<quote>)?/;

/** @internal */
export class ContentTypeHeader extends Struct.new("mimeType", "charset") {
  declare mimeType: string | null;
  declare charset: string | null;
}
const NULL_CONTENT_TYPE_HEADER = new ContentTypeHeader(null, null);
type RubyArgs = unknown[] | [...unknown[], (...args: never[]) => unknown];
const BODY_METHODS = { toAry: true, each: true, call: true, toPath: true } as const;

/** @noRailsEquivalent PERMANENT */
async function* _eachChunks(
  each: (block: (chunk: unknown) => Promise<void>) => unknown,
): AsyncIterableIterator<unknown> {
  const yielded: Array<{ chunk: unknown; resume: () => void }> = [];
  let wake: (() => void) | null = null;
  let done = false;
  const eachChunk = Promise.resolve(
    each(
      (chunk) =>
        new Promise<void>((resume) => {
          yielded.push({ chunk, resume });
          wake?.();
        }),
    ),
  )
    .then(
      () => null,
      (error: unknown) => ({ error }),
    )
    .finally(() => {
      done = true;
      wake?.();
    });
  while (yielded.length > 0 || !done) {
    const next = yielded.shift();
    if (next) {
      yield next.chunk;
      next.resume();
    } else {
      await new Promise<void>((resolve) => (wake = resolve));
      wake = null;
    }
  }
  const failure = await eachChunk;
  if (failure) throw failure.error;
}

export class Buffer<Buf extends { push(obj: unknown): unknown } = Array<unknown>> {
  /** @internal */
  protected _response: Response | null;
  /** @internal */
  protected _buf: Buf;
  /** @internal */
  protected _closed = false;
  /** @internal */
  protected _strBody: string | null = null;
  /** @internal */
  protected _pendingBody: { each: Promise<unknown>; buf: () => string } | null = null;

  constructor(response: Response | null, buf: Buf) {
    this._response = response;
    this._buf = buf;
  }

  static BODY_METHODS = { toAry: true } as const;

  isRespondTo(method: string, includePrivate = false): boolean {
    if (Object.hasOwn(Buffer.BODY_METHODS, method)) {
      return rbObjRespondTo(this._buf, method);
    } else {
      return basicObjRespondTo(this, method);
    }
  }

  toAry(): unknown {
    if (this._strBody !== null) {
      return [this.body];
    } else {
      return (this._buf = rbCheckArrayType(this._buf) as unknown as Buf);
    }
  }

  get body(): string {
    if (this._strBody !== null) return this._strBody;
    if (this._pendingBody)
      throw new RuntimeError(
        "streaming ActionDispatch::Response body: await awaitBody before body",
      );
    let buf = "";
    const pending = this.each((chunk) => {
      const str = rbObjAsString(chunk) as string | Uint8Array;
      buf += str instanceof Uint8Array ? strNew(Array.from(str)) : str;
    });
    if (pending instanceof Promise) {
      this._pendingBody = { each: pending, buf: () => buf };
      throw new RuntimeError(
        "streaming ActionDispatch::Response body: await awaitBody before body",
      );
    }
    this._strBody = buf;
    return this._strBody;
  }

  /** @noRailsEquivalent PERMANENT */
  async awaitBody(): Promise<string> {
    if (this._strBody !== null) return this._strBody;
    if (this._pendingBody) {
      const { each, buf } = this._pendingBody;
      await each;
      return (this._strBody = buf());
    }
    let buf = "";
    for await (const chunk of this) {
      const str = rbObjAsString(chunk) as string | Uint8Array;
      buf += str instanceof Uint8Array ? strNew(Array.from(str)) : str;
    }
    this._strBody = buf;
    return this._strBody;
  }

  /** @inventedArm then — PERMANENT */
  write(string: string | Uint8Array): number | Promise<number> {
    if (this.isClosed) throw new IOError("closed stream");

    this._strBody = null;
    this._pendingBody = null;
    this._response!.commitBang();
    const pushed: unknown = this._buf.push(Object.isFrozen(string) ? string : rbObjDup(string));
    if (pushed instanceof Promise) return pushed.then(() => rbStrBytesize(string));
    return rbStrBytesize(string);
  }

  each(block?: (chunk: unknown) => unknown): unknown {
    if (this._strBody !== null) {
      if (!block) return toEnum(this, "each");

      return block(this._strBody);
    } else {
      return this.eachChunk(block);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async *[Symbol.asyncIterator](): AsyncIterableIterator<unknown> {
    if (this._strBody !== null) {
      yield this._strBody;
    } else {
      yield* _eachChunks((block) => this.eachChunk(block));
    }
  }

  abort(): void {}

  close(): void {
    this._response!.commitBang();
    this._closed = true;
  }

  get isClosed(): boolean {
    return this._closed;
  }

  /** @internal */
  protected eachChunk(block?: (chunk: unknown) => unknown): unknown {
    return rbFSend(this._buf, "each", block);
  }
}

export class RackBody {
  /** @internal */
  private _response: Response;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _reader: ReadableStreamDefaultReader<unknown> | null = null;

  constructor(response: Response) {
    this._response = response;
    for (const method of Object.keys(BODY_METHODS)) {
      if (!this.isRespondTo(method)) {
        Object.defineProperty(this, method, { value: undefined, configurable: true });
      }
    }
  }

  close(): unknown {
    /** @inventedArm if — PERMANENT */
    if (this._reader) return this._reader.cancel().then(() => this._response.abort());
    return this._response.abort();
  }

  get body(): Response["body"] {
    return this._response.body;
  }

  isRespondTo(method: string, includePrivate = false): boolean {
    if (Object.hasOwn(BODY_METHODS, method)) {
      return rbObjRespondTo(this._response.stream, method);
    } else {
      return basicObjRespondTo(this, method);
    }
  }

  toAry(): unknown {
    return (this._response.stream as { toAry(): unknown }).toAry();
  }

  each(...args: RubyArgs): unknown {
    return this._response.each(...(args as [((chunk: unknown) => unknown)?]));
  }

  call(...arguments_: RubyArgs): unknown {
    return rbProcCall(this._response.stream, ...arguments_);
  }

  toPath(): string {
    return (this._response.stream as { toPath(): string }).toPath();
  }

  /** @noRailsEquivalent PERMANENT */
  [Symbol.iterator](): Iterator<unknown> {
    const chunks: unknown[] = [];
    this.each((chunk: unknown) => chunks.push(chunk));
    return chunks[Symbol.iterator]();
  }

  /** @noRailsEquivalent PERMANENT */
  async *[Symbol.asyncIterator](): AsyncIterableIterator<string | Uint8Array> {
    const stream = this._response.stream as Partial<AsyncIterable<unknown>>;
    this._response.sendingBang();
    if (stream instanceof ReadableStream) {
      const reader = (this._reader = stream.getReader());
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          yield value as string | Uint8Array;
        }
      } finally {
        await reader.cancel();
      }
    } else if (typeof stream[Symbol.asyncIterator] === "function") {
      for await (const chunk of stream as AsyncIterable<unknown>)
        yield chunk as string | Uint8Array;
    } else {
      const each = stream as { each(block: (chunk: unknown) => unknown): unknown };
      for await (const chunk of _eachChunks((block) => each.each(block)))
        yield chunk as string | Uint8Array;
    }
    this._response.sentBang();
  }
}

export class FileBody {
  private readonly _toPath: string;

  constructor(path: string) {
    this._toPath = path;
  }

  toPath(): string {
    return this._toPath;
  }

  get body(): Uint8Array {
    return IO.binread(this.toPath());
  }

  each(block: (chunk: Uint8Array) => unknown): void {
    File.open(this.toPath(), "rb", (file) => {
      let chunk: Uint8Array | null;
      while ((chunk = file.read(16384)) !== null) block(chunk);
    });
  }
}

export class Response {
  static Headers = Headers;
  static Header = Headers;

  declare static defaultCharset: string | null;
  declare defaultCharset: string | null;
  declare static defaultHeaders: Record<string, string> | undefined;
  declare defaultHeaders: Record<string, string> | undefined;

  static {
    cattrAccessor.call(this, "defaultCharset", { default: "utf-8" });
    cattrAccessor.call(this, "defaultHeaders");
  }

  static rackStatusCode(status: number | string): number {
    if (UNPROCESSABLE_CONTENT === ":unprocessable_content") {
      if (status === ":unprocessable_entity") status = ":unprocessable_content";
    } else {
      if (status === ":unprocessable_content") status = ":unprocessable_entity";
    }
    return statusCode(status);
  }

  private _status!: number;
  private _headers: Headers;
  private _committed = false;
  private cv: Array<() => void> = [];
  private _sending = false;
  private _sent = false;
  stream!: Buffer<{ push(obj: unknown): unknown }> | FileBody | { toPath(): string };
  request: Request | null = null;

  protected constructor(
    status: number | string = 200,
    headers: Record<string, string> = {},
    body: unknown = [],
    block?: (response: Response) => void,
  ) {
    this._headers = new Headers();
    for (const [key, value] of Object.entries(headers)) {
      this._headers.set(key, value);
    }
  }

  static async new<T extends Response>(
    this: { prototype: T },
    status: number | string = 200,
    headers: Record<string, string> = {},
    body: unknown = [],
    block?: (response: T) => void,
  ): Promise<T> {
    const response = rbClassNewInstance(this, status, headers, body, block);
    await response.setBody(body);
    response.status = status;
    response.prepareCacheControlBang();

    if (block) block(response);
    return response;
  }

  get status(): number {
    return this._status;
  }
  set status(status: number | string) {
    this._status = Response.rackStatusCode(status);
  }

  get code(): string {
    return String(this._status);
  }

  get message(): string {
    return HTTP_STATUS_CODES[this._status];
  }

  get headers(): Headers {
    return this._headers;
  }

  getHeader(key: string): string | undefined {
    return this._headers.get(key);
  }

  setHeader(key: string, v: string | null): string | null {
    return hashAset(this._headers, key, v);
  }

  deleteHeader(key: string): string | undefined {
    return this._headers.delete(key);
  }

  get contentType(): string | null | undefined {
    return presence(this.getHeader(CONTENT_TYPE));
  }

  set contentType(value: string | MimeType | undefined) {
    let newHeaderInfo: ContentTypeHeader;
    if (value == null) {
      return;
    } else if (isSymbol(value)) {
      const mimeType = Mime.get(value.slice(1));
      if (!mimeType) throw new ArgumentError(`Unknown MIME type ${value.slice(1)}`);
      newHeaderInfo = new ContentTypeHeader(mimeType.toString());
    } else {
      newHeaderInfo = this.parseContentType(String(value));
    }

    const prevHeaderInfo = this.parsedContentTypeHeader();
    let charset: string | null | undefined = newHeaderInfo.charset || prevHeaderInfo.charset;
    if (!charset && !prevHeaderInfo.mimeType) {
      charset = (this.constructor as typeof Response).defaultCharset;
    }
    this.setContentType(newHeaderInfo.mimeType, charset);
  }

  get charset(): string | null | undefined {
    const headerInfo = this.parsedContentTypeHeader();
    return headerInfo.charset || (this.constructor as typeof Response).defaultCharset;
  }

  set charset(charset: string | false | null | undefined) {
    const contentType = this.parsedContentTypeHeader().mimeType;
    if (charset === false) {
      this.setContentType(contentType, undefined);
    } else {
      const defaultCharset = (this.constructor as typeof Response).defaultCharset;
      this.setContentType(contentType, charset || defaultCharset);
    }
  }

  set sendingFile(v: boolean) {
    if (v === true) this.charset = false;
  }

  get body(): string | Response["stream"] {
    if (rbObjRespondTo(this.stream, "toAry")) {
      return aryJoin(
        (this.stream as { toAry(): unknown[] })
          .toAry()
          .map((part) => (part instanceof Uint8Array ? strNew(Array.from(part)) : part)),
      );
    } else if (rbObjRespondTo(this.stream, "body")) {
      return (this.stream as { body: string }).body;
    } else {
      return this.stream;
    }
  }

  /** @inventedArm if — PERMANENT */
  setBody(body: unknown): void | Promise<void> {
    let stream: Response["stream"] | ReturnType<Response["buildBuffer"]>;
    if (typeof body === "string" || body instanceof Uint8Array) {
      stream = this.buildBuffer(this, [body]);
    } else if (rbObjRespondTo(body, "toPath")) {
      stream = body as { toPath(): string };
    } else if (rbObjRespondTo(body, "toAry")) {
      stream = this.buildBuffer(this, body);
    } else {
      stream = body as Response["stream"];
    }
    if (stream instanceof Promise) {
      return stream.then((stream) => {
        this.stream = stream;
      });
    }
    this.stream = stream;
  }

  get contentLength(): number | undefined {
    const cl = this.getHeader("content-length");
    if (!cl) return undefined;
    return parseInt(cl, 10);
  }

  write(string: string): unknown {
    return (this.stream as { write(string: string): unknown }).write(string);
  }

  close(): unknown {
    const stream = this.stream as { close?: () => unknown };
    if (typeof stream?.close === "function") return stream.close();
  }

  get committed(): boolean {
    return this._committed;
  }

  get location(): string | undefined {
    return this.getHeader("location");
  }

  set location(url: string) {
    this.setHeader("location", url);
  }

  filteredLocation(): string {
    return _filteredLocation.call(this);
  }

  /** @internal */
  setCookie(name: string, value: string | CookieOptions): void {
    const header = this.getHeader(SET_COOKIE);
    const cookie = setCookieHeader(name, value);
    this.setHeader(SET_COOKIE, header === undefined ? cookie : `${header}\n${cookie}`);
  }

  deleteCookie(name: string, options: Partial<CookieOptions> = {}): void {
    const header = deleteSetCookieHeaderBang(this.getHeader(SET_COOKIE) ?? null, name, options);
    this.setHeader(SET_COOKIE, Array.isArray(header) ? header.join("\n") : header);
  }

  get cookies(): Record<string, string | null> {
    const cookies: Record<string, string | null> = {};
    let header: string | string[] | undefined = this.getHeader(SET_COOKIE);
    if (header != null) {
      if (typeof header === "string") header = stringSplit(header, "\n");
      for (const cookie of header) {
        const pair = stringSplit(cookie, ";")[0];
        if (pair != null) {
          const [key, value = null] = stringSplit(pair, "=").map((v) => unescape(v));
          cookies[key] = value;
        }
      }
    }
    return cookies;
  }

  /** @internal */
  get _cacheControl(): string | undefined {
    return this.getHeader("cache-control");
  }

  set _cacheControl(value: string | undefined) {
    if (value) {
      this.setHeader("cache-control", value);
    } else {
      this.deleteHeader("cache-control");
    }
  }

  declare etag: string | undefined;
  declare readonly isLastModified: boolean;
  declare readonly isDate: boolean;
  declare readonly isEtag: string | undefined;
  declare weakEtag: (validators: unknown) => void;
  declare strongEtag: (validators: unknown) => void;
  declare isWeakEtag: () => boolean | undefined;
  declare isStrongEtag: () => boolean | undefined;
  /** @internal */
  declare handleConditionalGetBang: () => void;
  /** @internal */
  declare mergeAndNormalizeCacheControlBang: (cacheControl: CacheControlHash) => void;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _cacheControlHash: CacheControlHash;
  declare readonly cacheControl: CacheControlHash;
  /** @internal */
  declare cacheControlSegments: () => string[] | undefined;
  /** @internal */
  declare cacheControlHeaders: () => CacheControlHash;
  /** @internal */
  declare locationFilters: () => Array<string | RegExp>;
  /** @internal */
  declare isLocationFilterMatch: () => boolean;
  /** @internal */
  declare parameterFilteredLocation: () => string;

  toA(): [number, Headers, unknown] {
    this.commitBang();
    return this.rackResponse(this._status, this._headers.toHash() as Headers);
  }

  prepareBang(): [number, Headers, unknown] {
    return this.toA();
  }

  bodyParts(): unknown[] {
    const parts: unknown[] = [];
    (this.stream as { each(block: (x: unknown) => unknown): unknown }).each((x) => parts.push(x));
    return parts;
  }

  sendFile(path: string): void {
    this.commitBang();
    this.stream = new FileBody(path);
  }

  async resetBodyBang(): Promise<void> {
    this.stream = await this.buildBuffer(this, []);
  }

  each(block?: (chunk: unknown) => unknown): unknown {
    this.sendingBang();
    const x = (this.stream as { each(block?: (chunk: unknown) => unknown): unknown }).each(block);
    this.sentBang();
    return x;
  }

  abort(): unknown {
    const s = this.stream;
    if (!s) return;
    if (typeof (s as { abort?: () => unknown }).abort === "function") {
      return (s as { abort: () => unknown }).abort();
    } else if (typeof (s as { close?: () => unknown }).close === "function") {
      return (s as { close: () => unknown }).close();
    }
  }

  commitBang(): void {
    this.beforeCommitted();
    this._committed = true;
    for (const broadcast of this.cv.splice(0)) broadcast();
  }

  sendingBang(): void {
    this.beforeSending();
    this._sending = true;
    for (const broadcast of this.cv.splice(0)) broadcast();
  }

  sentBang(): void {
    this._sent = true;
    for (const broadcast of this.cv.splice(0)) broadcast();
  }

  get isSending(): boolean {
    return this._sending;
  }

  get isSent(): boolean {
    return this._sent;
  }

  async awaitCommit(): Promise<void> {
    if (this._committed) return;
    while (!this._committed) await this._waitCv();
    /** @inventedArm setTimeout — PERMANENT */
    await new Promise<void>((resume) => setTimeout(resume, 0));
  }

  async awaitSent(): Promise<void> {
    while (!this._sent) await this._waitCv();
  }

  /** @noRailsEquivalent CONVERGEABLE response-await-commit-uses-monitor-cond */
  private _waitCv(): PromiseLike<void> {
    const signaled = new Promise<void>((broadcast) => this.cv.push(broadcast));
    const adapter = getAsyncContext();
    return adapter.blocking ? adapter.blocking(signaled) : signaled;
  }

  get header(): Headers {
    return this._headers;
  }
  hasHeader(key: string): boolean {
    return this._headers.hasKey(key);
  }
  get responseCode(): number {
    return this._status;
  }
  get statusMessage(): string {
    return this.message;
  }
  get redirectUrl(): string | undefined {
    return this.location;
  }
  get mediaType(): string | null {
    return this.parsedContentTypeHeader().mimeType;
  }

  /** @internal */
  parseContentType(contentType: string | undefined): ContentTypeHeader {
    let match: RegExpExecArray | null;
    if (contentType && (match = CONTENT_TYPE_PARSER.exec(contentType))) {
      return new ContentTypeHeader(
        match.groups!["mime_type"] ?? null,
        match.groups!["charset"] ?? null,
      );
    } else {
      return NULL_CONTENT_TYPE_HEADER;
    }
  }

  /** @internal */
  parsedContentTypeHeader(): ContentTypeHeader {
    return this.parseContentType(this.getHeader(CONTENT_TYPE));
  }

  /** @internal */
  setContentType(contentType: string | null | undefined, charset: string | null | undefined): void {
    let type = contentType ?? "";
    if (charset) type = `${type}; charset=${String(charset).toLowerCase()}`;
    this.setHeader(CONTENT_TYPE, type);
  }

  /** @internal */
  protected beforeCommitted(): void {
    if (this._committed) return;
    this.assignDefaultContentTypeAndCharsetBang();
    this.mergeAndNormalizeCacheControlBang(this.cacheControl);
    this.handleConditionalGetBang();
    this.handleNoContentBang();
  }

  /** @internal */
  beforeSending(): void {
    if (!this.committed) this.commitBang();

    if (!this.committed) this.request!.commitCookieJarBang();
  }

  /** @internal */
  buildBuffer(
    response: unknown,
    body: unknown,
  ): Buffer<{ push(obj: unknown): unknown }> | Promise<Buffer<{ push(obj: unknown): unknown }>> {
    return new Buffer(response as Response, body as { push(obj: unknown): unknown });
  }

  /** @internal */
  assignDefaultContentTypeAndCharsetBang(): void {
    if (this.mediaType) return;
    const ct = this.parsedContentTypeHeader();
    const charset = ct.charset ?? (this.constructor as typeof Response).defaultCharset;
    this.setContentType(ct.mimeType ?? "text/html", charset);
  }

  /** @internal */
  handleNoContentBang(): void {
    if ((NO_CONTENT_CODES as readonly number[]).includes(this._status)) {
      this._headers.delete(CONTENT_TYPE);
      this._headers.delete("Content-Length");
    }
  }

  /** @internal */
  rackResponse(status: number, headers: Headers): [number, Headers, unknown] {
    if ((NO_CONTENT_CODES as readonly number[]).includes(status)) return [status, headers, []];
    return [status, headers, new RackBody(this)];
  }

  /** @internal */
  generateWeakEtag(validators: unknown): string {
    return _generateWeakEtag(validators);
  }

  /** @internal */
  generateStrongEtag(validators: unknown): string {
    return _generateStrongEtag(validators);
  }

  /** @internal */
  prepareCacheControlBang(): CacheControlHash {
    return _prepareCacheControlBang.call(this);
  }

  static mergeDefaultHeaders(
    original: Record<string, string>,
    defaults: Record<string, string> | undefined,
  ): Record<string, string> {
    if (!defaults) return original;
    return { ...defaults, ...original };
  }

  static async create<T extends Response>(
    this: typeof Response & { prototype: T },
    status = 200,
    headers: Record<string, string> = {},
    body: unknown = [],
    { defaultHeaders }: { defaultHeaders?: Record<string, string> } = {},
  ): Promise<T> {
    headers = this.mergeDefaultHeaders(headers, defaultHeaders ?? this.defaultHeaders);
    return this.new(status, headers, body);
  }
}

for (const name of ["lastModified", "date", "etag"] as const) {
  Object.defineProperty(Response.prototype, name, {
    ...Object.getOwnPropertyDescriptor(CacheResponse.prototype, name)!,
    configurable: true,
  });
  rbClearMethodCache();
}
Object.defineProperty(Response.prototype, "isLastModified", {
  get(this: Response) {
    return _isLastModified.call(this);
  },
  configurable: true,
});
Object.defineProperty(Response.prototype, "isDate", {
  get(this: Response) {
    return _isDate.call(this);
  },
  configurable: true,
});
Object.defineProperty(Response.prototype, "isEtag", {
  get(this: Response) {
    return _isEtag.call(this);
  },
  configurable: true,
});
Response.prototype.weakEtag = function (this: Response, v: unknown) {
  _weakEtag.call(this, v);
};
Response.prototype.strongEtag = function (this: Response, v: unknown) {
  _strongEtag.call(this, v);
};
Response.prototype.isWeakEtag = function (this: Response) {
  return _isWeakEtag.call(this);
};
Response.prototype.isStrongEtag = function (this: Response) {
  return _isStrongEtag.call(this);
};
Response.prototype.handleConditionalGetBang = function (this: Response) {
  _handleConditionalGetBang.call(this);
};
Response.prototype.mergeAndNormalizeCacheControlBang = function (
  this: Response,
  cacheControl: CacheControlHash,
) {
  _mergeAndNormalizeCacheControlBang.call(this, cacheControl);
};
Response.prototype.cacheControlSegments = function (this: Response) {
  return _cacheControlSegments.call(this);
};
Response.prototype.cacheControlHeaders = function (this: Response) {
  return _cacheControlHeaders.call(this);
};
Response.prototype.locationFilters = function (this: Response) {
  return _locationFilters.call(this);
};
Response.prototype.isLocationFilterMatch = function (this: Response) {
  return _locationFilterMatch.call(this);
};
Response.prototype.parameterFilteredLocation = function (this: Response) {
  return _parameterFilteredLocation.call(this);
};

include(Response, RackResponseHelpers);
Object.defineProperty(Response.prototype, "cacheControl", {
  ...Object.getOwnPropertyDescriptor(RackResponseHelpers.prototype, "cacheControl"),
  get: Object.getOwnPropertyDescriptor(CacheResponse.prototype, "cacheControl")!.get,
  configurable: true,
});
export interface Response extends Omit<
  RackResponseHelpers,
  "status" | "headers" | "mediaType" | "contentLength" | "cacheControl" | "contentType"
> {
  get lastModified(): Time | undefined;
  set lastModified(t: Date | Time | { epochMilliseconds: number });
  get date(): Time | undefined;
  set date(t: Date | Time);
}
export interface CookieOptions {
  value: string;
  path?: string;
  domain?: string;
  expires?: CookieExpires;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: SetCookieOptions["sameSite"];
}

runLoadHooks("action_dispatch_response", Response);
