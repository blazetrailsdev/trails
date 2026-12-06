import { classpaths } from "../classpath.js";
import { rbStrDump } from "../string/convert.js";
import { stringSplit } from "../string/split.js";
import { InvalidComponentError, TBLDECWWWCOMP_, URI } from "./common.js";
import { Generic } from "./generic.js";

/**
 * `URI::MailTo` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:17`). `build`
 * (`mailto.rb:85`) is not ported, as `URI::HTTP`'s is not, since
 * `Util.make_components_hash` is not; nor are `to_mailtext` /
 * `to_rfc822text` (`mailto.rb:268,289`), which nothing sends.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `URI::MailTo`
 * (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:17`) ships with the interpreter.
 */
export class MailTo extends Generic {
  /** `DEFAULT_PORT` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:21`). */
  static override readonly DEFAULT_PORT: number | null = null;

  /** `COMPONENT` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:24`). */
  static override readonly COMPONENT: readonly string[] = Object.freeze([
    "scheme",
    "to",
    "headers",
  ]);

  /** `HEADER_REGEXP` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:52`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly HEADER_REGEXP =
    /^(?:%[0-9a-fA-F]{2}|[!$'-.0-;@-Z_a-z~])*=(?:%[0-9a-fA-F]{2}|[!$'-.0-;@-Z_a-z~])*(?:&(?:%[0-9a-fA-F]{2}|[!$'-.0-;@-Z_a-z~])*=(?:%[0-9a-fA-F]{2}|[!$'-.0-;@-Z_a-z~])*)*$/;

  /** `EMAIL_REGEXP` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:55`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly EMAIL_REGEXP =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

  protected _to!: string | null;
  protected _headers!: string[][];

  /** `initialize` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:132-160`). */
  constructor(...arg: ConstructorParameters<typeof Generic>) {
    super(...arg);

    this._to = null;
    this._headers = [];

    if (this._query != null && this._opaque == null) this._opaque = `?${this._query}`;

    if (this._opaque == null) {
      throw new InvalidComponentError("missing opaque part for mailto URL");
    }
    const [to, header] = stringSplit(this._opaque, "?", 2);

    if (to == null || !/^(?:[^@,;]+@[^@,;]+(?:$|[,;]))*$/.test(to)) {
      throw new InvalidComponentError(`unrecognised opaque part for mailtoURL: ${this._opaque}`);
    }

    if (arg[10]) {
      this.to = to;
      this.headers = header ?? null;
    } else {
      this.setTo(to);
      this.setHeaders(header ?? null);
    }
  }

  /** `to` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:163`). */
  get to(): string | null {
    return this._to;
  }

  /** `headers` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:166`). */
  get headers(): string[][] {
    return this._headers;
  }

  /** `check_to` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:169-190`). */
  private checkTo(v: string | null): true {
    if (v == null) return true;
    if (v.length === 0) return true;

    for (let addr of stringSplit(v, /[,;]/)) {
      if (!/^(?:%[0-9a-fA-F]{2}|[!$&-.0-;=@-Z_a-z~])*$/.test(addr)) {
        throw new InvalidComponentError(`an address in 'to' is invalid as URI ${rbStrDump(addr)}`);
      }

      addr = addr.replace(/%[0-9a-fA-F]{2}/g, (c) => TBLDECWWWCOMP_[c]);
      if (!MailTo.EMAIL_REGEXP.test(addr)) {
        throw new InvalidComponentError(
          `an address in 'to' is invalid as uri-escaped addr-spec ${rbStrDump(addr)}`,
        );
      }
    }

    return true;
  }

  /** `set_to` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:194-196`). */
  protected setTo(v: string | null): void {
    this._to = v;
  }

  /** `to=` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:200-204`). */
  set to(v: string | null) {
    this.checkTo(v);
    this.setTo(v);
  }

  /** `check_headers` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:208-217`). */
  private checkHeaders(v: string | null): true {
    if (v == null) return true;
    if (v.length === 0) return true;
    if (!MailTo.HEADER_REGEXP.test(v)) {
      throw new InvalidComponentError(`bad component(expected opaque component): ${v}`);
    }

    return true;
  }

  /** `set_headers` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:221-228`). */
  protected setHeaders(v: string | null): void {
    this._headers = [];
    if (v != null) {
      for (const x of stringSplit(v, "&")) {
        this._headers.push(stringSplit(x, /=/, 2));
      }
    }
  }

  /** `headers=` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:232-236`). */
  set headers(v: string | null) {
    this.checkHeaders(v);
    this.setHeaders(v);
  }

  /** `to_s` (`vendor/ruby/v3.3.11/lib/uri/mailto.rb:239-256`). */
  override toString(): string {
    return (
      this._scheme +
      ":" +
      (this._to != null ? this._to : "") +
      (this._headers.length > 0 ? "?" + this._headers.map((x) => x.join("=")).join("&") : "") +
      (this._fragment != null ? "#" + this._fragment : "")
    );
  }
}

URI.registerScheme("MAILTO", MailTo);

classpaths.set(MailTo, { path: "URI::MailTo", permanent: true });
