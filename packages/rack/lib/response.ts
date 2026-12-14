import type { RackHeaders } from "./index.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash, eachPair, hashDelete } from "@blazetrails/ruby-compat/hash";
import { isPlainHash, rbFSend, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import {
  CONTENT_LENGTH,
  CONTENT_TYPE,
  TRANSFER_ENCODING,
  SET_COOKIE,
  CACHE_CONTROL,
  EXPIRES,
  ETAG,
} from "./constants.js";
import { STATUS_WITH_NO_ENTITY_BODY } from "./constants.js";
import { MediaType } from "./media-type.js";
import { setCookieHeader, deleteSetCookieHeaderBang } from "./utils.js";
import { include } from "@blazetrails/ruby-compat/include";
import { Rack } from "./namespaces.js";

function downcaseKey(key: string): string {
  return key.toLowerCase();
}

/** @noRailsEquivalent PERMANENT */
export function raiseOnAsyncClose(closing: unknown, method: string): void {
  if (!(closing instanceof Promise)) return;
  new Thread(() => closing);
  throw new RuntimeError(`${method} cannot wait for a body whose close is async`);
}

export abstract class Helpers {
  declare status: number;
  declare headers: Record<string, any>;
  /** @internal */
  declare _body: any;
  declare length: number | null;
  /** @internal */
  declare _buffered: boolean | null;
  /** @internal */
  declare _writer: (chunk: string | Uint8Array) => string | Uint8Array;

  abstract hasHeader(key: any): boolean;
  abstract getHeader(key: any): any;
  abstract setHeader(key: any, value: any): any;
  abstract deleteHeader(key: any): any;

  get isInvalid(): boolean {
    return this.status < 100 || this.status >= 600;
  }

  get isInformational(): boolean {
    return this.status >= 100 && this.status < 200;
  }
  get isSuccessful(): boolean {
    return this.status >= 200 && this.status < 300;
  }
  get isRedirection(): boolean {
    return this.status >= 300 && this.status < 400;
  }
  get isClientError(): boolean {
    return this.status >= 400 && this.status < 500;
  }
  get isServerError(): boolean {
    return this.status >= 500 && this.status < 600;
  }

  get isOk(): boolean {
    return this.status === 200;
  }
  get isCreated(): boolean {
    return this.status === 201;
  }
  get isAccepted(): boolean {
    return this.status === 202;
  }
  get isNoContent(): boolean {
    return this.status === 204;
  }
  get isMovedPermanently(): boolean {
    return this.status === 301;
  }
  get isBadRequest(): boolean {
    return this.status === 400;
  }
  get isUnauthorized(): boolean {
    return this.status === 401;
  }
  get isForbidden(): boolean {
    return this.status === 403;
  }
  get isNotFound(): boolean {
    return this.status === 404;
  }
  get isMethodNotAllowed(): boolean {
    return this.status === 405;
  }
  get isNotAcceptable(): boolean {
    return this.status === 406;
  }
  get isRequestTimeout(): boolean {
    return this.status === 408;
  }
  get isPreconditionFailed(): boolean {
    return this.status === 412;
  }
  get isUnprocessable(): boolean {
    return this.status === 422;
  }

  get isRedirect(): boolean {
    return [301, 302, 303, 307, 308].includes(this.status);
  }

  isInclude(header: string): boolean {
    return this.hasHeader(header);
  }

  addHeader(key: string, value: string | null): any {
    if (typeof key !== "string") throw new ArgumentError();
    if (value === null || value === undefined) return this.getHeader(key) ?? null;
    const existing = this.getHeader(key);
    if (existing != null) {
      if (Array.isArray(existing)) {
        existing.push(String(value));
        return existing;
      } else {
        const arr = [existing, String(value)];
        this.setHeader(key, arr);
        return arr;
      }
    } else {
      this.setHeader(key, String(value));
      return String(value);
    }
  }

  get contentType(): string | undefined {
    return this.getHeader(CONTENT_TYPE);
  }

  set contentType(contentType: string) {
    this.setHeader(CONTENT_TYPE, contentType);
  }

  get mediaType(): string | null {
    return MediaType.type(this.contentType ?? null);
  }

  get mediaTypeParams(): Record<string, string> {
    return MediaType.params(this.contentType ?? null);
  }

  get contentLength(): number | null {
    const cl = this.getHeader(CONTENT_LENGTH);
    return cl ? parseInt(cl) : null;
  }

  get location(): string | undefined {
    return this.getHeader("location");
  }

  set location(location: string) {
    this.setHeader("location", location);
  }

  setCookie(key: string, value: any): void {
    this.addHeader(SET_COOKIE, setCookieHeader(key, value));
  }

  deleteCookie(key: string, value: Record<string, any> = {}): void {
    this.setHeader(SET_COOKIE, deleteSetCookieHeaderBang(this.getHeader(SET_COOKIE), key, value));
  }

  get setCookieHeader(): any {
    return this.getHeader(SET_COOKIE);
  }

  set setCookieHeader(value: any) {
    this.setHeader(SET_COOKIE, value);
  }

  get cacheControl(): string | undefined {
    return this.getHeader(CACHE_CONTROL);
  }

  set cacheControl(value: string) {
    this.setHeader(CACHE_CONTROL, value);
  }

  doNotCacheBang(): void {
    this.setHeader(CACHE_CONTROL, "no-cache, must-revalidate");
    this.setHeader(EXPIRES, new Date().toUTCString()); // boundary: HTTP-date header
  }

  cacheBang(duration: number = 3600, { directive = "public" }: { directive?: string } = {}): void {
    if (!/no-cache/.test(this.getHeader(CACHE_CONTROL) ?? "")) {
      this.setHeader(CACHE_CONTROL, `${directive}, max-age=${duration}`);
      this.setHeader(EXPIRES, new Date(Date.now() + duration * 1000).toUTCString()); // boundary: HTTP-date header
    }
  }

  get etag(): string | undefined {
    return this.getHeader(ETAG);
  }

  set etag(value: string) {
    this.setHeader(ETAG, value);
  }

  /** @internal */
  bufferedBodyBang(): boolean | Promise<boolean> {
    if (this._buffered === null) {
      if (Array.isArray(this._body)) {
        this._body = this._body.filter((p: any) => p !== null && p !== undefined);
        this.length = this._body.reduce(
          (s: number, p: string | Uint8Array) => s + Buffer.byteLength(p),
          0,
        );
        this._buffered = true;
      } else if (this._body && typeof this._body.each === "function") {
        const body = this._body;
        this._body = [];
        this._buffered = true;

        body.each((part: string | Uint8Array) => {
          this._writer(rbObjAsString(part));
        });

        const closing: unknown = typeof body.close === "function" ? body.close() : null;
        if (closing instanceof Promise) return closing.then(() => true);
      } else {
        this._buffered = false;
      }
    }
    return this._buffered;
  }

  /** @internal */
  append(chunk: string | Uint8Array): string | Uint8Array {
    this._body.push(chunk);
    if (this.length !== null) {
      this.length += Buffer.byteLength(chunk);
    } else if (this._buffered) {
      this.length = Buffer.byteLength(chunk);
    }
    return chunk;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Helpers` (`rack/response.rb:373`); the class/interface merge is how a mixin surfaces on the type side. */
export class Response {
  static get(status: number, headers: RackHeaders, body: any): Response {
    return new this(body, status, headers);
  }

  status: number;
  headers: Record<string, string | string[]>;
  protected _body: any;
  length: number | null;
  private _buffered: boolean | null;
  private _block: ((self: Response) => void) | null;
  private _writer: (chunk: string | Uint8Array) => string | Uint8Array;

  constructor(
    body: any = null,
    status: number | string = 200,
    headers: RackHeaders | Hash<string, any> = {},
  ) {
    this.status = Number(toI(status));

    if (!(isPlainHash(headers) || (headers as unknown) instanceof Hash)) {
      throw new ArgumentError("Headers must be a Hash!");
    }

    this.headers = {};
    eachPair(headers, (k, v) => {
      this.headers[k.toLowerCase()] = v;
    });
    this._writer = this.append.bind(this);
    this._block = null;

    if (body === null || body === undefined) {
      this._body = [];
      this._buffered = true;
      this.length = null;
    } else if (typeof body === "string") {
      this._body = [body];
      this._buffered = true;
      this.length = Buffer.byteLength(body);
    } else if (Array.isArray(body)) {
      this._body = body;
      this._buffered = true;
      this.length = body.reduce((s: number, p: string | Uint8Array) => s + Buffer.byteLength(p), 0);
    } else {
      this._body = body;
      this._buffered = null;
      this.length = null;
    }
  }

  get body(): any {
    return this._body;
  }

  set body(value: any) {
    this._body = value;
  }

  includes(key: string): boolean {
    return key in this.headers;
  }

  redirect(target: string, status = 302): void {
    this.status = status;
    this.setHeader("location", target);
  }

  isChunked(): boolean {
    return this.getHeader(TRANSFER_ENCODING) === "chunked";
  }

  noEntityBody(): boolean {
    return STATUS_WITH_NO_ENTITY_BODY[this.status] === true;
  }

  finish(block?: (self: Response) => void): [number, Record<string, any>, any] {
    if (this.noEntityBody()) {
      this.deleteHeader(CONTENT_TYPE);
      this.deleteHeader(CONTENT_LENGTH);
      raiseOnAsyncClose(this.close(), "Rack::Response#finish");
      return [this.status, this.headers, []];
    }

    if (block) {
      this._block = block;
      return [this.status, this.headers, this];
    }

    if (this.length != null && !this.isChunked()) {
      this.headers[CONTENT_LENGTH] = String(this.length);
    }
    return [this.status, this.headers, this._body];
  }

  toA(block?: (self: Response) => void): [number, Record<string, any>, any] {
    return this.finish(block);
  }

  each(callback: (chunk: string) => void): void {
    rbFSend(this._body, "each", callback);
    this._buffered = true;
    if (this._block) {
      this._writer = callback as any;
      this._block(this);
    }
  }

  write(chunk: string | Uint8Array): void {
    raiseOnAsyncClose(this.bufferedBodyBang(), "Rack::Response#write");
    if (this._buffered && Array.isArray(this._body) && !this._bodyCloned) {
      this._body = [...this._body];
      this._bodyCloned = true;
    }
    this._writer(rbObjAsString(chunk));
  }
  private _bodyCloned = false;

  close(): void | Promise<void> {
    if (this._body && typeof this._body.close === "function") return this._body.close();
  }

  isEmpty(): boolean {
    return this._block === null && Array.isArray(this._body) && this._body.length === 0;
  }

  hasHeader(key: string): boolean {
    if (typeof key !== "string") throw new ArgumentError();
    return Object.hasOwn(this.headers, downcaseKey(key));
  }
  getHeader(key: string): any {
    if (typeof key !== "string") throw new ArgumentError();
    return this.headers[downcaseKey(key)];
  }
  get(key: string): any {
    return this.getHeader(key);
  }
  setHeader(key: string, value: any): any {
    if (typeof key !== "string") throw new ArgumentError();
    this.headers[downcaseKey(key)] = value;
    return value;
  }
  deleteHeader(key: string): any {
    if (typeof key !== "string") throw new ArgumentError();
    return hashDelete(this.headers, downcaseKey(key));
  }
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Helpers` (`rack/response.rb:376`); the class/interface merge is how a mixin surfaces on the type side. */
export class Raw {
  status: number;
  headers: Record<string, any>;

  constructor(status: number, headers: Record<string, any>) {
    this.status = status;
    this.headers = headers;
  }

  hasHeader(key: any): boolean {
    return Object.hasOwn(this.headers, String(key));
  }
  getHeader(key: any): any {
    return this.headers[String(key)];
  }
  setHeader(key: any, value: any): any {
    this.headers[String(key)] = value;
    return value;
  }
  deleteHeader(key: any): any {
    return hashDelete(this.headers, key);
  }
}

include(Response, Helpers);
/* eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Helpers` (`rack/response.rb:373`); the class/interface merge is how a mixin surfaces on the type side. */
export interface Response extends Omit<
  Helpers,
  | "status"
  | "headers"
  | "_body"
  | "length"
  | "_buffered"
  | "_writer"
  | "hasHeader"
  | "getHeader"
  | "setHeader"
  | "deleteHeader"
> {}

include(Raw, Helpers);
/* eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Helpers` (`rack/response.rb:376`); the class/interface merge is how a mixin surfaces on the type side. */
export interface Raw extends Omit<
  Helpers,
  | "status"
  | "headers"
  | "_body"
  | "length"
  | "_buffered"
  | "_writer"
  | "hasHeader"
  | "getHeader"
  | "setHeader"
  | "deleteHeader"
> {}

Rack.Response = Response;
