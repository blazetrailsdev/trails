import { expandCacheKey } from "@blazetrails/activesupport/cache";
import { Digest } from "@blazetrails/activesupport/digest";
import { mattrAccessor } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

const HTTP_IF_MODIFIED_SINCE = "HTTP_IF_MODIFIED_SINCE";
const HTTP_IF_NONE_MATCH = "HTTP_IF_NONE_MATCH";
const DATE = "Date";
const LAST_MODIFIED = "Last-Modified";
const ETAG = "ETag";
const CACHE_CONTROL = "Cache-Control";
// prettier-ignore
const SPECIAL_KEYS = new Set(["extras", "no-store", "no-cache", "max-age", "public", "private", "must-revalidate", "must-understand"]);
const DEFAULT_CACHE_CONTROL = "max-age=0, private, must-revalidate";
const NO_STORE = "no-store",
  NO_CACHE = "no-cache",
  PUBLIC = "public",
  PRIVATE = "private";
const MUST_REVALIDATE = "must-revalidate",
  IMMUTABLE = "immutable",
  MUST_UNDERSTAND = "must-understand";

export class CacheControlDirectives {
  private _onlyIfCached: boolean;
  private _noCache: boolean;
  private _noStore: boolean;
  private _noTransform: boolean;
  private _maxAge: number | null;
  private _maxStale: number | true | null;
  private _minFresh: number | null;
  private _staleIfError: number | false;

  constructor(cacheControlHeader: string | null | undefined) {
    this._onlyIfCached = false;
    this._noCache = false;
    this._noStore = false;
    this._noTransform = false;
    this._maxAge = null;
    this._maxStale = null;
    this._minFresh = null;
    this._staleIfError = false;
    this.parseDirectives(cacheControlHeader);
  }

  isOnlyIfCached(): boolean {
    return this._onlyIfCached;
  }

  isNoCache(): boolean {
    return this._noCache;
  }

  isNoStore(): boolean {
    return this._noStore;
  }

  isNoTransform(): boolean {
    return this._noTransform;
  }

  get maxAge(): number | null {
    return this._maxAge;
  }

  get maxStale(): number | true | null {
    return this._maxStale;
  }

  isMaxStale(): boolean {
    return this._maxStale != null;
  }

  isMaxStaleUnlimited(): boolean {
    return this._maxStale === true;
  }

  get minFresh(): number | null {
    return this._minFresh;
  }

  get staleIfError(): number | false {
    return this._staleIfError;
  }

  /** @internal */
  private parseDirectives(headerValue: string | null | undefined): void {
    if (headerValue == null) return;

    for (const directive of headerValue.replaceAll(" ", "").toLowerCase().split(",")) {
      const i = directive.indexOf("=");
      const name = i === -1 ? directive : directive.slice(0, i);
      const value = i === -1 ? null : directive.slice(i + 1);

      switch (name) {
        case "max-age":
          this._maxAge = Number(toI(value));
          break;
        case "min-fresh":
          this._minFresh = Number(toI(value));
          break;
        case "stale-if-error":
          this._staleIfError = Number(toI(value));
          break;
        case "no-cache":
          this._noCache = true;
          break;
        case "no-store":
          this._noStore = true;
          break;
        case "no-transform":
          this._noTransform = true;
          break;
        case "only-if-cached":
          this._onlyIfCached = true;
          break;
        case "max-stale":
          this._maxStale = value != null ? Number(toI(value)) : true;
          break;
      }
    }
  }
}

export class Request {
  static CacheControlDirectives = CacheControlDirectives;
  declare static strictFreshness: boolean;
  declare strictFreshness: boolean;

  /** @internal */
  declare protected _cacheControlDirectives?: CacheControlDirectives;
  declare protected getHeader: (name: string) => string | undefined;

  static {
    mattrAccessor.call(this, "strictFreshness", { default: false });
  }

  cacheControlDirectives(): CacheControlDirectives {
    return (this._cacheControlDirectives ??= new CacheControlDirectives(
      this.getHeader("HTTP_CACHE_CONTROL"),
    ));
  }
}

export interface RequestCacheHost {
  getHeader(name: string): string | undefined;
  strictFreshness: boolean;
}

export interface CacheResponseLike {
  etag?: string;
  lastModified?: Date;
}

export function ifModifiedSince(this: RequestCacheHost): Time | undefined {
  const since = this.getHeader(HTTP_IF_MODIFIED_SINCE);
  if (since != null) {
    try {
      return Time.httpdate(since);
    } catch (e) {
      if (!(e instanceof StandardError)) throw e;
      return undefined;
    }
  }
  return undefined;
}

export function ifNoneMatch(this: RequestCacheHost): string | undefined {
  return this.getHeader(HTTP_IF_NONE_MATCH);
}

export function ifNoneMatchEtags(this: RequestCacheHost): string[] {
  const h = ifNoneMatch.call(this);
  return h ? h.split(",").map((s) => s.trim()) : [];
}

export function notModified(this: RequestCacheHost, modifiedAt: Date | undefined): boolean {
  const since = ifModifiedSince.call(this);
  return !!(since && modifiedAt && since.toF() * 1000 >= modifiedAt.getTime());
}

export function etagMatches(
  this: RequestCacheHost,
  etag: string | null | undefined,
): boolean | null {
  if (etag == null) return null;
  const v = ifNoneMatchEtags.call(this);
  return v.includes(etag) || v.includes("*");
}

export function fresh(this: RequestCacheHost, response: CacheResponseLike): boolean | null {
  if (this.strictFreshness) {
    if (ifNoneMatch.call(this)) return etagMatches.call(this, response.etag);
    if (ifModifiedSince.call(this)) return notModified.call(this, response.lastModified);
    return false;
  }
  const lm = ifModifiedSince.call(this);
  const et = ifNoneMatch.call(this);
  if (!lm && !et) return false;
  let ok: boolean | null = true;
  if (lm) ok &&= notModified.call(this, response.lastModified);
  if (et) ok &&= etagMatches.call(this, response.etag);
  return ok;
}

export interface ResponseCacheHost {
  getHeader(key: string): string | undefined;
  setHeader(key: string, value: string): void;
  hasHeader(key: string): boolean;
}

const RFC1123_RE =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/;
const MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

/** @internal */
export function parseHttpDate(s: string | undefined): Date | undefined {
  if (!s) return undefined;
  const m = RFC1123_RE.exec(s);
  if (!m) return undefined;
  const [, day, mon, year, hh, mm, ss] = m;
  const d = Number(day),
    h = Number(hh),
    mi = Number(mm),
    s2 = Number(ss);
  if (d < 1 || d > 31 || h > 23 || mi > 59 || s2 > 60) return undefined;
  const yr = Number(year);
  // boundary: probe Date used only to read normalized UTC components.
  const probe = new Date(Date.UTC(yr, MONTHS[mon], d));
  if (probe.getUTCMonth() !== MONTHS[mon] || probe.getUTCDate() !== d) return undefined;
  const t = Date.UTC(yr, MONTHS[mon], d, h, mi, s2);
  // boundary: HTTP-date wire-format header value parsed as JS Date.
  return Number.isNaN(t) ? undefined : new Date(t);
}

type R = ResponseCacheHost;

export class Response {
  declare protected getHeader: ResponseCacheHost["getHeader"];
  declare protected setHeader: ResponseCacheHost["setHeader"];
  declare protected hasHeader: ResponseCacheHost["hasHeader"];
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _cacheControlHash: CacheControlHash;

  get cacheControl(): CacheControlHash {
    return this._cacheControlHash;
  }

  get lastModified(): Date | undefined {
    return parseHttpDate(this.getHeader(LAST_MODIFIED));
  }

  set lastModified(t: Date | Time | { epochMilliseconds: number }) {
    if (t instanceof Time) {
      this.setHeader(LAST_MODIFIED, t.utc().httpdate());
      return;
    }
    // boundary: bridge a Temporal.Instant to Date for the RFC 1123 rendering.
    const utc = "epochMilliseconds" in t ? new Date(t.epochMilliseconds) : t;
    this.setHeader(LAST_MODIFIED, utc.toUTCString());
  }

  get date(): Date | undefined {
    return parseHttpDate(this.getHeader(DATE));
  }

  set date(t: Date | Time) {
    this.setHeader(DATE, t instanceof Time ? t.utc().httpdate() : t.toUTCString());
  }

  get etag(): string | undefined {
    return this.getHeader(ETAG);
  }

  set etag(v: unknown) {
    weakEtag.call(this as unknown as R, v);
  }
}

export function isLastModified(this: R) {
  return this.hasHeader(LAST_MODIFIED);
}
export function isDate(this: R) {
  return this.hasHeader(DATE);
}
export function weakEtag(this: R, weakValidators: unknown) {
  this.setHeader("ETag", generateWeakEtag(weakValidators));
}
export function strongEtag(this: R, strongValidators: unknown) {
  this.setHeader("ETag", generateStrongEtag(strongValidators));
}
export function isEtag(this: R): string | undefined {
  return this.getHeader(ETAG);
}
export function isWeakEtag(this: R): boolean | undefined {
  const etag = isEtag.call(this);
  return etag === undefined ? etag : etag.startsWith('W/"');
}
export function isStrongEtag(this: R): boolean | undefined {
  const etag = isEtag.call(this);
  return etag === undefined ? etag : !isWeakEtag.call(this);
}

/** @internal */
export function generateWeakEtag(validators: unknown): string {
  return `W/${generateStrongEtag(validators)}`;
}
/** @internal */
export function generateStrongEtag(validators: unknown): string {
  return `"${Digest.hexdigest(expandCacheKey(validators))}"`;
}

/** @internal */
export function cacheControlSegments(this: ResponseCacheHost): string[] | undefined {
  const cc = this.getHeader(CACHE_CONTROL);
  return cc ? cc.replace(/ /g, "").split(",") : undefined;
}

export type CacheControlHash = Record<string, unknown> & { extras?: string[] };

/** @internal */
export function cacheControlHeaders(this: ResponseCacheHost): CacheControlHash {
  const cacheControl: CacheControlHash = {};
  const segments = cacheControlSegments.call(this);
  if (!segments) return cacheControl;
  for (const segment of segments) {
    const eq = segment.indexOf("=");
    const directive = eq === -1 ? segment : segment.slice(0, eq);
    const argument = eq === -1 ? undefined : segment.slice(eq + 1);
    if (SPECIAL_KEYS.has(directive)) {
      cacheControl[directive.replace(/-(.)/g, (_, c: string) => c.toUpperCase())] =
        argument ?? true;
    } else {
      (cacheControl.extras ??= []).push(segment);
    }
  }
  return cacheControl;
}

/** @internal */
export function prepareCacheControlBang(
  this: ResponseCacheHost & { _cacheControlHash: CacheControlHash },
): CacheControlHash {
  return (this._cacheControlHash = cacheControlHeaders.call(this));
}

/** @internal */
export function handleConditionalGetBang(this: ResponseCacheHost): void {
  if (
    (isEtag.call(this) !== undefined || isLastModified.call(this)) &&
    this.getHeader(CACHE_CONTROL) === undefined
  ) {
    this.setHeader(CACHE_CONTROL, DEFAULT_CACHE_CONTROL);
  }
}

/** @internal */
export function mergeAndNormalizeCacheControlBang(
  this: ResponseCacheHost,
  cacheControl: CacheControlHash,
): void {
  const control = cacheControlHeaders.call(this);
  const ccKeys = Object.keys(cacheControl);
  if (Object.keys(control).length === 0 && ccKeys.length === 0) return;

  if (ccKeys.length > 0) {
    delete control.noCache;
    delete control.noStore;
    if (control.extras) {
      cacheControl.extras = [...new Set([...(cacheControl.extras ?? []), ...control.extras])];
      delete control.extras;
    }
    Object.assign(control, cacheControl);
  }

  const options: string[] = [];
  if (control.noStore) {
    if (control.private) options.push(PRIVATE);
    if (control.mustUnderstand) options.push(MUST_UNDERSTAND);
    options.push(NO_STORE);
  } else if (control.noCache) {
    if (control.public) options.push(PUBLIC);
    options.push(NO_CACHE);
    if (control.extras) options.push(...control.extras);
  } else {
    const max = control.maxAge;
    const swr = control.staleWhileRevalidate;
    const sie = control.staleIfError;
    if (max != null) options.push(`max-age=${parseInt(String(max), 10) || 0}`);
    options.push(control.public ? PUBLIC : PRIVATE);
    if (control.mustRevalidate) options.push(MUST_REVALIDATE);
    if (swr != null) options.push(`stale-while-revalidate=${parseInt(String(swr), 10) || 0}`);
    if (sie != null) options.push(`stale-if-error=${parseInt(String(sie), 10) || 0}`);
    if (control.immutable) options.push(IMMUTABLE);
    if (control.extras) options.push(...control.extras);
  }
  this.setHeader(CACHE_CONTROL, options.join(", "));
}
