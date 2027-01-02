import { HTTP_COOKIE, SET_COOKIE, STATUS_WITH_NO_ENTITY_BODY } from "./constants.js";
import * as RackMime from "./mime.js";
import {
  QueryParser,
  ParameterTypeError,
  InvalidParameterError,
  QueryLimitError,
  ParamsTooDeepError,
  Params,
} from "./query-parser.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { aryDeleteIf } from "@blazetrails/ruby-compat/array";
import { block, fetch, hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { Process } from "@blazetrails/ruby-compat/process";
import { RFC2396_PARSER, URI } from "@blazetrails/ruby-compat/uri/common";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { isSymbol, stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { rbInspect, toSym } from "@blazetrails/ruby-compat/object";
import { b as rbB } from "@blazetrails/ruby-compat/string/b";
import { Range } from "@blazetrails/ruby-compat/range";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";

export { ArgumentError };

export { STATUS_WITH_NO_ENTITY_BODY };
export { ParameterTypeError, InvalidParameterError, QueryLimitError, ParamsTooDeepError };
export { QueryParser, Params };

export const DEFAULT_SEP = QueryParser.DEFAULT_SEP;

let _defaultQueryParser = QueryParser.makeDefault(32);
let _multipartFileLimit = 128;
let _multipartTotalPartLimit = 4096;

export function defaultQueryParser(): QueryParser {
  return _defaultQueryParser;
}
export function setDefaultQueryParser(parser: QueryParser): void {
  _defaultQueryParser = parser;
}

export function multipartTotalPartLimit(): number {
  return _multipartTotalPartLimit;
}
export function setMultipartTotalPartLimit(v: number): void {
  _multipartTotalPartLimit = v;
}

export function multipartFileLimit(): number {
  return _multipartFileLimit;
}
export function setMultipartFileLimit(v: number): void {
  _multipartFileLimit = v;
}

export const multipartPartLimit = multipartFileLimit;
export const setMultipartPartLimit = setMultipartFileLimit;

export function paramDepthLimit(): number {
  return defaultQueryParser().paramDepthLimit;
}
export function setParamDepthLimit(v: number): void {
  setDefaultQueryParser(defaultQueryParser().newDepthLimit(v));
}

export function clockTime(): number {
  return Process.clockGettime(Process.CLOCK_MONOTONIC);
}

export function escape(s: string | { toString(): string } | null | undefined): string {
  return URI.encodeWwwFormComponent(s);
}

export const URI_PARSER = RFC2396_PARSER;

export function escapePath(s: string): string {
  return URI_PARSER.escape(s);
}

export function unescapePath(s: string): string {
  return URI_PARSER.unescape(s);
}

export function unescape(s: string, encoding: Encoding = Encoding.UTF_8): string {
  return URI.decodeWwwFormComponent(s, encoding);
}

export function parseQuery(
  qs: string,
  d: string | null = null,
  unescaper: ((s: string) => string) | null = null,
): Record<string, string | string[] | null> {
  return _defaultQueryParser.parseQuery(qs, d, unescaper);
}

export function parseNestedQuery(qs: string | null | undefined, d?: string): Record<string, any> {
  return _defaultQueryParser.parseNestedQuery(qs, d);
}

export function buildQuery(
  params:
    | Record<string, string | (string | null)[] | null>
    | [string, string | (string | null)[] | null][],
): string {
  return (Array.isArray(params) ? params : Object.entries(params))
    .map(([k, v]) => {
      if (Array.isArray(v)) {
        return buildQuery(v.map((x): [string, string | null] => [k, x]));
      } else {
        return v === null || v === undefined ? escape(k) : `${escape(k)}=${escape(v)}`;
      }
    })
    .join("&");
}

export function buildNestedQuery(value: any, prefix: string | null = null): string {
  if (Array.isArray(value)) {
    return value.map((v) => buildNestedQuery(v, `${prefix ?? ""}[]`)).join("&");
  } else if (value !== null && value !== undefined && typeof value === "object") {
    return aryDeleteIf(
      Object.entries(value).map(([k, v]) =>
        buildNestedQuery(v, prefix != null ? `${prefix}[${k}]` : k),
      ),
      (s) => s.length === 0,
    ).join("&");
  } else if (value === null || value === undefined) {
    return escape(prefix);
  } else {
    if (prefix == null) throw new ArgumentError("value must be a Hash");
    return `${escape(prefix)}=${escape(String(value))}`;
  }
}

export function qValues(qValueHeader: string): [string, number][] {
  if (!qValueHeader) return [];
  return qValueHeader.split(",").map((part) => {
    const [value, ...paramParts] = part.split(";").map((s) => s.trim());
    let quality = 1.0;
    const params = paramParts.join(";");
    const match = params.match(/q=([\d.]+)/);
    if (match) quality = parseFloat(match[1]);
    return [value, quality] as [string, number];
  });
}

export const ALLOWED_FORWARDED_PARAMS: Record<string, string> = Object.freeze(
  Object.fromEntries(["by", "for", "host", "proto"].map((name) => [name, name])),
);

export function forwardedValues(
  forwardedHeader: string | null | undefined,
): Record<string, string[]> | null {
  if (forwardedHeader == null) return null;
  let header = String(forwardedHeader).replaceAll("\n", ";");
  header = header.replace(/^[\s;,]+/, "");
  let numParams = 0,
    numEscapes = 0;
  const maxParams = 1024,
    maxEscapes = 1024;
  const params: Record<string, string[]> = {};

  let i: number;
  while ((i = header.indexOf("=")) !== -1) {
    numParams += 1;
    if (numParams > maxParams) return null;

    let param: string | undefined = header.slice(0, i + 1);
    header = header.slice(i + 1);

    param = param.slice(0, -1).trim().toLowerCase();
    if ((param = ALLOWED_FORWARDED_PARAMS[param]) == null) return null;

    let value: string;
    if (header[0] === '"') {
      header = header.slice(1);
      value = "";

      let m: RegExpExecArray | null;
      while ((m = /["\\]/.exec(header)) !== null) {
        const c = m[0];

        value += header.slice(0, m.index);
        header = header.slice(m.index);

        header = header.slice(1);

        if (c === '"') break;

        numEscapes += 1;
        if (numEscapes > maxEscapes) return null;
        const escapedChar = header.slice(0, 1);
        header = header.slice(1);
        value += escapedChar;
      }
    } else {
      const m = /[;,]/.exec(header);
      if (m !== null) {
        value = header.slice(0, m.index);
        header = header.slice(m.index);
        value = value.replace(/[\s;,]+$/, "");
      } else {
        header = header.trim();
        value = header;
        header = "";
      }
      value = value.trimStart();
    }

    (params[param] ??= []).push(value);

    if (header.length !== 0) header = header.replace(/^[\s;,]+/, "");
  }

  return params;
}

export function bestQMatch(qValueHeader: string, availableMimes: string[]): string | null {
  const values = qValues(qValueHeader);

  const matches =
    values
      .map(([reqMime, quality]): [string, number] | null => {
        const match = availableMimes.find((am) => RackMime.match(am, reqMime));
        if (!match) return null;
        return [match, quality];
      })
      .filter((x) => x != null)
      .sort(
        ([aMatch, aQuality], [bMatch, bQuality]) =>
          aMatch.split("/", 2).filter((part) => part === "*").length * -10 +
          aQuality -
          (bMatch.split("/", 2).filter((part) => part === "*").length * -10 + bQuality),
      )
      .at(-1) ?? null;
  return matches?.[0] ?? null;
}

export function escapeHtml(string: any): string {
  if (string === null || string === undefined) return "";
  return String(string)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/'/g, "&#39;")
    .replace(/"/g, "&quot;");
}

export function selectBestEncoding(
  availableEncodings: string[],
  acceptEncoding: [string, number][],
): string | null {
  acceptEncoding = acceptEncoding.slice(0, 16);
  const expanded: [string, number, number][] = [];
  let wildcardSeen = false;

  for (const [m, q] of acceptEncoding) {
    const preference = availableEncodings.indexOf(m);
    const pref = preference === -1 ? availableEncodings.length : preference;

    if (m === "*") {
      if (!wildcardSeen) {
        const acceptNames = acceptEncoding.map((a) => a[0]);
        for (const m2 of availableEncodings.filter((a) => !acceptNames.includes(a))) {
          expanded.push([m2, q, pref]);
        }
        wildcardSeen = true;
      }
    } else {
      expanded.push([m, q, pref]);
    }
  }

  const candidates = expanded
    .sort((a, b) => (a[1] !== b[1] ? b[1] - a[1] : a[2] - b[2]))
    .map((e) => e[0]);

  if (!candidates.includes("identity")) {
    candidates.push("identity");
  }

  for (const [m, q] of expanded) {
    if (q === 0.0) {
      const idx = candidates.indexOf(m);
      if (idx !== -1) candidates.splice(idx, 1);
    }
  }

  for (const c of candidates) {
    if (availableEncodings.includes(c)) return c;
  }
  return null;
}

export function parseCookiesHeader(
  value: string | null | undefined,
): Record<string, string | null> {
  if (!value) return {};
  const cookies: Record<string, string | null> = {};
  for (const cookie of value.split(/; */)) {
    if (!cookie) continue;
    const eqIdx = cookie.indexOf("=");
    const key = eqIdx === -1 ? cookie : cookie.substring(0, eqIdx);
    value = eqIdx === -1 ? null : cookie.substring(eqIdx + 1);
    if (!Object.hasOwn(cookies, key)) {
      try {
        cookies[key] = unescape(value!);
      } catch {
        cookies[key] = value;
      }
    }
  }
  return cookies;
}

export function parseCookies(env: Record<string, any>): Record<string, string | null> {
  return parseCookiesHeader(env[HTTP_COOKIE]);
}

const VALID_COOKIE_KEY = /^[!#$%&'*+\-.^_`|~0-9a-zA-Z]+$/;

export function setCookieHeader(
  key: string,
  value: string | string[] | Record<string, any>,
): string {
  let domain = "",
    path = "",
    maxAge = "",
    expires = "",
    secure = "",
    httponly = "",
    sameSite = "",
    partitioned = "";

  if (!VALID_COOKIE_KEY.test(key)) {
    throw new ArgumentError(`invalid cookie key: ${rbInspect(key)}`);
  }

  if (typeof value === "object" && !Array.isArray(value)) {
    if (value.domain != null && value.domain !== false) domain = `; domain=${value.domain}`;
    if (value.path != null && value.path !== false) path = `; path=${value.path}`;
    if (value.maxAge != null && value.maxAge !== false) maxAge = `; max-age=${value.maxAge}`;
    if (value.expires != null && value.expires !== false)
      expires = `; expires=${httpDate(value.expires)}`;
    if (value.secure != null && value.secure !== false) secure = "; secure";
    const httponlyValue = "httponly" in value ? value.httponly : value.httpOnly;
    if (httponlyValue != null && httponlyValue !== false) httponly = "; httponly";
    if (value.sameSite !== undefined && value.sameSite !== false && value.sameSite !== null) {
      const ss = value.sameSite;
      if (ss === ":none" || ss === "None" || ss === ":None") sameSite = "; samesite=none";
      else if (ss === ":lax" || ss === "Lax" || ss === ":Lax") sameSite = "; samesite=lax";
      else if (ss === true || ss === ":strict" || ss === "Strict" || ss === ":Strict")
        sameSite = "; samesite=strict";
      else throw new ArgumentError(`Invalid :same_site value: ${rbInspect(ss)}`);
    }
    if (value.partitioned != null && value.partitioned !== false) partitioned = "; partitioned";
    value = value.value;
  }

  if (!Array.isArray(value)) value = [value as string];

  return `${key}=${value.map((v: string | null) => escape(v)).join("&")}${domain}${path}${maxAge}${expires}${secure}${httponly}${sameSite}${partitioned}`;
}

export function setCookieHeaderBang(headers: Record<string, any>, key: string, value: any): void {
  const header = hashAref(headers, SET_COOKIE) as any;
  if (header) {
    if (Array.isArray(header)) {
      header.push(setCookieHeader(key, value));
    } else {
      hashAset(headers, SET_COOKIE, [header, setCookieHeader(key, value)]);
    }
  } else {
    hashAset(headers, SET_COOKIE, setCookieHeader(key, value));
  }
}

function httpDate(date: Date | { epochMilliseconds: number } | { httpdate(): string }): string {
  if ("httpdate" in date) return date.httpdate();
  // boundary: HTTP-date (RFC 7231 IMF-fixdate) is what `Date#toUTCString` produces.
  const time = "epochMilliseconds" in date ? new Date(date.epochMilliseconds) : date;
  return time.toUTCString().replace(/GMT$/, "GMT");
}

export function deleteSetCookieHeader(key: string, value: Record<string, any> = {}): string {
  // boundary: epoch-zero Date is the standard delete-cookie sentinel for the
  return setCookieHeader(key, { ...value, maxAge: "0", expires: new Date(0), value: "" });
}

export function deleteSetCookieHeaderBang(
  header: string[] | string | null,
  key: string,
  value: Record<string, any> = {},
): string | string[] {
  if (header !== null && header !== undefined) {
    const arr = Array.isArray(header) ? header : [header];
    arr.push(deleteSetCookieHeader(key, value));
    return arr;
  }
  return deleteSetCookieHeader(key, value);
}

export function deleteCookieHeaderBang(
  headers: Record<string, any>,
  key: string,
  value: Record<string, any> = {},
): null {
  hashAset(
    headers,
    SET_COOKIE,
    deleteSetCookieHeaderBang(
      hashAref(headers, SET_COOKIE) as string | string[] | null,
      key,
      value,
    ),
  );
  return null;
}

export function rfc2822(time: Date): string {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const d = days[time.getUTCDay()];
  const day = String(time.getUTCDate()).padStart(2, "0");
  const mon = months[time.getUTCMonth()];
  const year = time.getUTCFullYear();
  const h = String(time.getUTCHours()).padStart(2, "0");
  const m = String(time.getUTCMinutes()).padStart(2, "0");
  const s = String(time.getUTCSeconds()).padStart(2, "0");
  return `${d}, ${day} ${mon} ${year} ${h}:${m}:${s} -0000`;
}

export function byteRanges(
  env: Record<string, any>,
  size: number,
  { maxRanges = 100 }: { maxRanges?: number } = {},
): Range<number>[] | null {
  return getByteRanges(env["HTTP_RANGE"], size, { maxRanges });
}

export function getByteRanges(
  httpRange: string | null | undefined,
  size: number,
  { maxRanges = 100 }: { maxRanges?: number } = {},
): Range<number>[] | null {
  if (size === 0) return null;
  if (!httpRange) return null;
  const match = httpRange.match(/bytes=([^;]+)/);
  if (!match) return null;
  const byteRange = match[1];
  if (byteRange.split(",").length - 1 >= maxRanges) return null;
  const ranges: Range<number>[] = [];

  for (const spec of byteRange.split(/,[ \t]*/)) {
    if (!spec.includes("-")) return null;
    const parts = spec.split("-");
    const r0s = parts[0],
      r1s = parts[1];
    let r0: number, r1: number;

    if (!r0s || r0s === "") {
      if (r1s === undefined || r1s === null || r1s === "") return null;
      r0 = size - parseInt(r1s, 10);
      if (r0 < 0) r0 = 0;
      r1 = size - 1;
    } else {
      r0 = parseInt(r0s, 10);
      if (!r1s || r1s === "") {
        r1 = size - 1;
      } else {
        r1 = parseInt(r1s, 10);
        if (r1 < r0) return null;
        if (r1 >= size) r1 = size - 1;
      }
    }
    if (r0 <= r1) ranges.push(new Range(r0, r1));
  }

  const totalBytes = ranges.reduce((sum, range) => sum + (range.end! - range.begin! + 1), 0);
  if (totalBytes > size) return [];

  return ranges;
}

export function secureCompare(a: string | Uint8Array, b: string | Uint8Array): boolean {
  const l = rbB(a);
  const r = rbB(b);
  if (l.length !== r.length) return false;
  let result = 0;
  for (let i = 0; i < l.length; i++) {
    result |= l[i] ^ r[i];
  }
  return result === 0;
}

export function statusCode(status: number | string): number {
  if (isSymbol(status)) {
    const symbol = toSym(status);
    status = symbolToS(symbol);
    return fetch(
      SYMBOL_TO_STATUS_CODE,
      status,
      block(() => {
        const fallbackCode = fetch(
          OBSOLETE_SYMBOLS_TO_STATUS_CODES,
          status as string,
          block(() => {
            throw new ArgumentError(`Unrecognized status code ${rbInspect(symbol)}`);
          }),
        ) as number;
        let message = `Status code ${rbInspect(symbol)} is deprecated and will be removed in a future version of Rack.`;
        const canonicalSymbol = OBSOLETE_SYMBOL_MAPPINGS[status];
        if (canonicalSymbol != null) {
          message = `${message} Please use ${rbInspect(stringToSym(canonicalSymbol))} instead.`;
        }
        warn(message, { uplevel: 3 });
        return fallbackCode;
      }),
    );
  } else {
    return typeof status === "number" ? Math.trunc(status) : parseInt(status, 10) || 0;
  }
}

const httpStatusCodes = {
  100: "Continue",
  101: "Switching Protocols",
  102: "Processing",
  103: "Early Hints",
  200: "OK",
  201: "Created",
  202: "Accepted",
  203: "Non-Authoritative Information",
  204: "No Content",
  205: "Reset Content",
  206: "Partial Content",
  207: "Multi-Status",
  208: "Already Reported",
  226: "IM Used",
  300: "Multiple Choices",
  301: "Moved Permanently",
  302: "Found",
  303: "See Other",
  304: "Not Modified",
  305: "Use Proxy",
  307: "Temporary Redirect",
  308: "Permanent Redirect",
  400: "Bad Request",
  401: "Unauthorized",
  402: "Payment Required",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  406: "Not Acceptable",
  407: "Proxy Authentication Required",
  408: "Request Timeout",
  409: "Conflict",
  410: "Gone",
  411: "Length Required",
  412: "Precondition Failed",
  413: "Content Too Large",
  414: "URI Too Long",
  415: "Unsupported Media Type",
  416: "Range Not Satisfiable",
  417: "Expectation Failed",
  421: "Misdirected Request",
  422: "Unprocessable Content",
  423: "Locked",
  424: "Failed Dependency",
  425: "Too Early",
  426: "Upgrade Required",
  428: "Precondition Required",
  429: "Too Many Requests",
  431: "Request Header Fields Too Large",
  451: "Unavailable For Legal Reasons",
  500: "Internal Server Error",
  501: "Not Implemented",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
  505: "HTTP Version Not Supported",
  506: "Variant Also Negotiates",
  507: "Insufficient Storage",
  508: "Loop Detected",
  511: "Network Authentication Required",
} as const;

export const HTTP_STATUS_CODES: Record<number, string> = httpStatusCodes;

export const SYMBOL_TO_STATUS_CODE: Record<string, number> = {};
for (const [code, msg] of Object.entries(HTTP_STATUS_CODES)) {
  SYMBOL_TO_STATUS_CODE[msg.toLowerCase().replace(/[\s-]/g, "_")] = parseInt(code);
}

const obsoleteSymbolsToStatusCodes = {
  payload_too_large: 413,
  unprocessable_entity: 422,
  bandwidth_limit_exceeded: 509,
  not_extended: 510,
} as const;

const OBSOLETE_SYMBOLS_TO_STATUS_CODES: Record<string, number> = obsoleteSymbolsToStatusCodes;

type SymbolizedStatusMessage<S extends string> = S extends `${infer A} ${infer B}`
  ? SymbolizedStatusMessage<`${A}_${B}`>
  : S extends `${infer A}-${infer B}`
    ? SymbolizedStatusMessage<`${A}_${B}`>
    : S;

export type StatusSymbol =
  | SymbolizedStatusMessage<Lowercase<(typeof httpStatusCodes)[keyof typeof httpStatusCodes]>>
  | keyof typeof obsoleteSymbolsToStatusCodes;

const OBSOLETE_SYMBOL_MAPPINGS: Record<string, string> = {
  payload_too_large: "content_too_large",
  unprocessable_entity: "unprocessable_content",
};

export function cleanPathInfo(pathInfo: string): string {
  const parts = pathInfo.split(/[/\\]/);
  const clean: string[] = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      clean.pop();
      continue;
    }
    clean.push(part);
  }
  let result = clean.join("/");
  if (parts.length === 0 || parts[0] === "") result = "/" + result;
  return result;
}

export function validPath(path: string): boolean {
  return !path.includes("\0");
}

export class Context {
  readonly for: any;
  readonly app: any;

  constructor(appF: any, appR: any) {
    if (!appF || typeof appF.context !== "function") {
      throw new RuntimeError("running context does not respond to #context");
    }
    this.for = appF;
    this.app = appR;
  }

  call(env: any): any {
    return this.for.context(env, this.app);
  }

  recontext(app: any): Context {
    return new Context(this.for, app);
  }

  context(env: any, app: any = this.app): any {
    return this.recontext(app).call(env);
  }
}
