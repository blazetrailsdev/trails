import { rbStrBytesize } from "../../string/byte-methods.js";
import { strip } from "../../string/method-table.js";
import { rbStrToI } from "../../string/convert.js";
import { ArgumentError } from "../../argument-error.js";
import { Base64 } from "../../base64.js";
import { classModule } from "../../class-module.js";
import { warn } from "../../kernel-warn.js";
import { toS } from "../../object.js";
import { verbose } from "../../verbose.js";
import { Range } from "../../range.js";
import { stringSplit } from "../../string/split.js";
import { URI } from "../../uri/common.js";
import { Net } from "../protocol.js";

/**
 * `Net::HTTPHeader` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:181`), which
 * `Net::HTTPGenericRequest` and `Net::HTTPResponse` include.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, which Rails calls without defining.
 */
export class HTTPHeader {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/net/http/header.rb:182`. */
  static readonly MAX_KEY_LENGTH = 1024;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/net/http/header.rb:183`. */
  static readonly MAX_FIELD_LENGTH = 65536;

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _header: Record<string, string[]>;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _bodyData: FormParams | null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _body: unknown;
  /** @noRailsEquivalent PERMANENT */
  declare bodyStream: unknown;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _formOption: { boundary?: string; charset?: string };
  /** @noRailsEquivalent PERMANENT */
  declare body: unknown;

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#initialize_http_header` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:185-205`). */
  initializeHttpHeader(initheader: Record<string, string | null> | null): void {
    this._header = Object.create(null);
    if (initheader == null) return;
    for (const [key, field] of Object.entries(initheader)) {
      if (this.isKey(key) && verbose() != null && verbose() !== false) {
        warn(`net/http: duplicated HTTP header: ${key}`, { uplevel: 3 });
      }
      if (field == null) {
        if (verbose() != null && verbose() !== false)
          warn(`net/http: nil HTTP header: ${key}`, { uplevel: 3 });
        continue;
      }
      const value = strip(field);
      if (rbStrBytesize(key) > HTTPHeader.MAX_KEY_LENGTH) {
        throw new ArgumentError(
          `too long (${rbStrBytesize(key)} bytes) header: ${JSON.stringify(key.slice(0, 30))}...`,
        );
      }
      if (rbStrBytesize(value) > HTTPHeader.MAX_FIELD_LENGTH) {
        throw new ArgumentError(`header ${key} has too long field value: ${rbStrBytesize(value)}`);
      }
      if (/[\r\n]/.test(value)) {
        throw new ArgumentError(
          `header ${key} has field value ${JSON.stringify(value)}, this cannot include CR/LF`,
        );
      }
      this._header[key.toLowerCase()] = [value];
    }
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#[]` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:224-227`). */
  get(key: string): string | null {
    return this._header[key.toLowerCase()]?.join(", ") ?? null;
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#[]=` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:240-246`). */
  set(key: string, val: HeaderFieldValue): void {
    if (val == null) {
      delete this._header[key.toLowerCase()];
      return;
    }
    this.setField(key, val);
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#add_field` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:261-268`). */
  addField(key: string, val: HeaderFieldValue): void {
    const stringifiedDowncasedKey = key.toLowerCase();
    if (Object.hasOwn(this._header, stringifiedDowncasedKey)) {
      this.appendFieldValue(this._header[stringifiedDowncasedKey], val);
    } else {
      this.setField(key, val);
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT — `HTTPHeader#set_field` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:270-283`).
   */
  setField(key: string, val: HeaderFieldValue): void {
    if (Array.isArray(val) || val instanceof Set) {
      const ary: string[] = [];
      this.appendFieldValue(ary, val);
      this._header[key.toLowerCase()] = ary;
    } else {
      const str = toS(val);
      if (/[\r\n]/.test(str)) {
        throw new ArgumentError("header field value cannot include CR/LF");
      }
      this._header[key.toLowerCase()] = [str];
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT — `HTTPHeader#append_field_value` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:285-296`).
   */
  appendFieldValue(ary: string[], val: HeaderFieldValue): void {
    if (Array.isArray(val) || val instanceof Set) {
      for (const x of val) this.appendFieldValue(ary, x);
    } else {
      const str = toS(val);
      if (/[\r\n]/.test(str)) {
        throw new ArgumentError("header field value cannot include CR/LF");
      }
      ary.push(str);
    }
  }

  /**
   * `HTTPHeader#each_header` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:364-369`)
   *
   * @noRailsEquivalent PERMANENT
   */
  eachHeader(block: (key: string, value: string) => void): void {
    for (const [k, va] of Object.entries(this._header)) block(k, va.join(", "));
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#delete` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:453-455`). */
  delete(key: string): string[] | null {
    const v = this._header[key.toLowerCase()] ?? null;
    delete this._header[key.toLowerCase()];
    return v;
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#key?` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:463-465`). */
  isKey(key: string): boolean {
    return Object.hasOwn(this._header, key.toLowerCase());
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#to_hash` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:477-479`). */
  toHash(): Record<string, string[]> {
    return { ...this._header };
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#each_capitalized` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:484-489`). */
  eachCapitalized(block: (key: string, value: string) => void): void {
    for (const [k, v] of Object.entries(this._header)) block(this.capitalize(k), v.join(", "));
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT — `HTTPHeader#capitalize` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:493-495`).
   */
  capitalize(name: string): string {
    return stringSplit(name, /-/)
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase())
      .join("-");
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#content_length` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:616-621`). */
  get contentLength(): number | null {
    if (!this.isKey("Content-Length")) return null;
    const len = /\d+/.exec(this.get("Content-Length")!)?.[0];
    if (len == null) throw new Net.HTTPHeaderSyntaxError("wrong Content-Length format");
    return Number.parseInt(len, 10);
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#content_length=` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:637-643`). */
  set contentLength(len: number | string | null) {
    if (len == null) {
      delete this._header["content-length"];
      return;
    }
    const value = (
      typeof len === "number" ? BigInt(Math.trunc(len)) : BigInt(rbStrToI(len))
    ).toString();
    this._header["content-length"] = [value];
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#chunked?` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:654-658`). */
  isChunked(): boolean {
    if (this._header["transfer-encoding"] == null) return false;
    const field = this.get("Transfer-Encoding")!;
    return /(?:^|[^-\w])chunked(?![-\w])/i.test(field) ? true : false;
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#content_range` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:670-676`). */
  contentRange(): Range<number> | null {
    if (this._header["content-range"] == null) return null;
    const m = /^\s*(\w+)\s+(\d+)-(\d+)\/(\d+|\*)/.exec(this.get("Content-Range")!);
    if (m == null) throw new Net.HTTPHeaderSyntaxError("wrong Content-Range format");
    if (m[1] !== "bytes") return null;
    return new Range(Number(m[2]), Number(m[3]));
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#range_length` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:687-690`). */
  rangeLength(): number | null {
    const r = this.contentRange();
    if (r == null) return null;
    return r.end! - r.begin! + 1;
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#content_type` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:701-711`). */
  get contentType(): string | null {
    const main = this.mainType();
    if (main == null) return null;

    const sub = this.subType();
    if (sub != null) {
      return `${main}/${sub}`;
    } else {
      return main;
    }
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#main_type` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:723-726`). */
  mainType(): string | null {
    if (this._header["content-type"] == null) return null;
    return (stringSplit(stringSplit(this.get("Content-Type")!, ";")[0] ?? "", "/")[0] ?? "").trim();
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#sub_type` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:738-743`). */
  subType(): string | null {
    if (this._header["content-type"] == null) return null;
    const [, sub] = stringSplit(stringSplit(this.get("Content-Type")!, ";")[0] ?? "", "/");
    if (sub == null) return null;
    return sub.trim();
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#set_content_type` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:772-774`). */
  setContentType(type: string, params: Record<string, string> = {}): void {
    const value =
      type +
      Object.entries(params)
        .map(([k, v]) => `; ${k}=${v}`)
        .join("");
    this._header["content-type"] = [value];
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#content_type=` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:776`). */
  set contentType(type: string) {
    this.setContentType(type);
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#set_form_data` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:812-817`). */
  setFormData(params: Record<string, unknown> | [string, unknown][], sep = "&"): void {
    let query = URI.encodeWwwForm(params);
    if (sep !== "&") query = query.replace(/&/g, sep);
    this.body = query;
    this.contentType = "application/x-www-form-urlencoded";
  }

  /** @noRailsEquivalent PERMANENT — `alias form_data= set_form_data` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:819`). */
  set formData(params: Record<string, unknown> | [string, unknown][]) {
    this.setFormData(params);
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#set_form` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:924-936`). */
  setForm(
    params: FormParams,
    enctype = "application/x-www-form-urlencoded",
    formopt: { boundary?: string; charset?: string } = {},
  ): void {
    this._bodyData = params;
    this._body = null;
    this.bodyStream = null;
    this._formOption = formopt;
    if (
      /^application\/x-www-form-urlencoded$/i.test(enctype) ||
      /^multipart\/form-data$/i.test(enctype)
    ) {
      this.contentType = enctype;
    } else {
      throw new ArgumentError(`invalid enctype: ${enctype}`);
    }
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#basic_auth` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:945-947`). */
  basicAuth(account: string, password: string): void {
    this._header["authorization"] = [this.basicEncode(account, password)];
  }

  /** @noRailsEquivalent PERMANENT */
  proxyBasicAuth(account: string, password: string | null): void {
    this._header["proxy-authorization"] = [this.basicEncode(account, password ?? "")];
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT — `HTTPHeader#basic_encode` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:960-962`).
   */
  basicEncode(account: string, password: string): string {
    return "Basic " + Base64.strictEncode64(`${account}:${password}`);
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#connection_close?` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:966-971`). */
  isConnectionClose(): boolean {
    const token = /(?:^|,)\s*close\s*(?:$|,)/i;
    if (this._header["connection"]?.some((v) => token.test(v))) return true;
    if (this._header["proxy-connection"]?.some((v) => token.test(v))) return true;
    return false;
  }

  /** @noRailsEquivalent PERMANENT — `HTTPHeader#connection_keep_alive?` (`vendor/ruby/v3.3.11/lib/net/http/header.rb:974-979`). */
  isConnectionKeepAlive(): boolean {
    const token = /(?:^|,)\s*keep-alive\s*(?:$|,)/i;
    if (this._header["connection"]?.some((v) => token.test(v))) return true;
    if (this._header["proxy-connection"]?.some((v) => token.test(v))) return true;
    return false;
  }
}

/** @noRailsEquivalent PERMANENT */
export type HeaderFieldValue =
  string | number | null | readonly HeaderFieldValue[] | ReadonlySet<HeaderFieldValue>;

/** @noRailsEquivalent PERMANENT — the `params` `set_form` takes (`vendor/ruby/v3.3.11/lib/net/http/header.rb:924`). */
export type FormParams =
  Record<string, unknown> | [string, unknown, { filename?: string; contentType?: string }?][];
