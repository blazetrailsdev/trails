/**
 * @boundary-file: test-only mock parses `Set-Cookie` headers (cookie spec
 *   RFC 6265 / 6265bis) — `Expires` uses a cookie-date and is parsed with
 *   JS `Date` / `Date.parse` semantics; `Max-Age` derives an expiry Date
 *   from `Date.now()`.
 */

import { Time } from "@blazetrails/date";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { rbFSend, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { Response, raiseOnAsyncClose } from "./response.js";
import { SET_COOKIE } from "./constants.js";
import { Rack } from "./namespaces.js";

export class Cookie {
  readonly name: string;
  readonly value: string[];
  readonly path: string | null;
  readonly domain: string | null;
  readonly expires: unknown;
  readonly secure: boolean;

  constructor(args: Record<string, any>) {
    this.name = args["name"];
    this.value = args["value"];
    this.path = args["path"];
    this.domain = args["domain"];
    this.expires = args["expires"];
    this.secure = args["secure"];
  }

  methodMissing(methodName: string, ...args: unknown[] | [...unknown[], () => unknown]): any {
    return rbObjRespondTo(this.value, methodName)
      ? rbFSend(this.value, methodName, ...args)
      : Reflect.get(this.value, methodName);
  }

  respondToMissing(methodName: string, _includeAll = false): boolean {
    return rbObjRespondTo(this.value, methodName) || methodName in this.value;
  }
}

Object.setPrototypeOf(
  Cookie.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(Cookie.prototype) as object) as object, {
    get: (target, prop, receiver: Cookie) => {
      if (
        Reflect.has(target, prop) ||
        typeof prop !== "string" ||
        receiver === Cookie.prototype ||
        !receiver.respondToMissing(prop)
      ) {
        return Reflect.get(target, prop, receiver);
      }
      const member = (receiver.value as any)[prop];
      return typeof member === "function"
        ? (...args: unknown[]) => receiver.methodMissing(prop, ...args)
        : receiver.methodMissing(prop);
    },
  }),
);

export class MockResponse extends Response {
  static Cookie = Cookie;

  originalHeaders: Record<string, any>;
  cookies: Record<string, Cookie>;
  private _errors: any;
  private _bufferedBody: string | undefined;

  protected constructor(
    status: number,
    headers: Record<string, any>,
    body: any,
    errors: any = null,
  ) {
    super(body, status, headers);
    this.originalHeaders = headers;

    if (errors != null && errors !== false) {
      this._errors = rbObjRespondTo(errors, "string") ? errors : null;
    } else {
      this._errors = "";
    }

    this.cookies = this.parseCookiesFromHeader();
  }

  static async new<T extends MockResponse>(
    this: { prototype: T },
    status: number,
    headers: Record<string, any>,
    body: any,
    errors: any = null,
  ): Promise<T> {
    const response = rbClassNewInstance(this, status, headers, body, errors);
    await response.bufferedBodyBang();
    return response;
  }

  get errors(): string | null {
    return rbObjRespondTo(this._errors, "string") ? this._errors.string() : this._errors;
  }

  set errors(value: string | null) {
    this._errors = value;
  }

  /** @inventedArm if — CONVERGEABLE mock-response-body-buffers-bytes */
  override get body(): string {
    if (this._bufferedBody !== undefined) return this._bufferedBody;

    let buffer = (this._bufferedBody = "");

    try {
      if (rbObjRespondTo(this._body, "each")) {
        for (const chunk of this._body) {
          buffer +=
            chunk instanceof Uint8Array
              ? Array.from(chunk, (byte) => String.fromCharCode(byte)).join("")
              : String(chunk);
        }
      } else {
        const stream = new StringIO(buffer);
        try {
          rbProcCall(this._body, stream);
        } finally {
          buffer = stream.string();
        }
      }
    } finally {
      this._bufferedBody = buffer;
      if (rbObjRespondTo(this._body, "close")) {
        raiseOnAsyncClose(this._body.close(), "Rack::MockResponse#body");
      }
    }

    return buffer;
  }

  override set body(value: any) {
    this._body = value;
  }

  override isEmpty(): boolean {
    return [201, 204, 304].includes(this.status);
  }

  cookie(name: string): Cookie | null {
    return fetch(this.cookies, name, null);
  }

  match(other: RegExp): RegExpMatchArray | null {
    return this.body.match(other);
  }

  /** @internal */
  private parseCookiesFromHeader(): Record<string, Cookie> {
    const cookies: Record<string, Cookie> = {};
    const setCookieHeader = this.headers[SET_COOKIE];
    if (setCookieHeader && setCookieHeader.length !== 0) {
      for (const cookie of rbFArray(setCookieHeader) as string[]) {
        const i = cookie.indexOf("=");
        const [cookieName, cookieFilling] =
          i === -1 ? [cookie, undefined] : [cookie.slice(0, i), cookie.slice(i + 1)];
        const cookieAttributes = this.identifyCookieAttributes(cookieFilling!);
        const parsedCookie = new Cookie({
          name: cookieName.trim(),
          value: fetch(cookieAttributes, "value"),
          path: Object.hasOwn(cookieAttributes, "path") ? cookieAttributes.path : null,
          domain: Object.hasOwn(cookieAttributes, "domain") ? cookieAttributes.domain : null,
          expires: Object.hasOwn(cookieAttributes, "expires") ? cookieAttributes.expires : null,
          secure: Object.hasOwn(cookieAttributes, "secure") ? cookieAttributes.secure : false,
        });
        cookies[cookieName] = parsedCookie;
      }
    }
    return cookies;
  }

  /** @internal */
  private identifyCookieAttributes(cookieFilling: string): Record<string, any> {
    const cookieBits = cookieFilling.split(";");
    const cookieAttributes: Record<string, any> = {};
    cookieAttributes["value"] = rbFArray(cookieBits[0].trim());
    for (const bit of cookieBits.slice(1)) {
      if (bit.includes("=")) {
        const index = bit.indexOf("=");
        const cookieAttribute = bit.slice(0, index);
        const attributeValue = bit.slice(index + 1);
        cookieAttributes[cookieAttribute.trim().toLowerCase()] = attributeValue.trim();
      }
      if (bit.includes("secure")) {
        cookieAttributes["secure"] = true;
      }
    }

    if (Object.hasOwn(cookieAttributes, "max-age")) {
      cookieAttributes["expires"] = Time.now().plus(rbStrToI(cookieAttributes["max-age"]));
    } else if (Object.hasOwn(cookieAttributes, "expires")) {
      cookieAttributes["expires"] = Time.httpdate(cookieAttributes["expires"]);
    }

    return cookieAttributes;
  }
}

Rack.MockResponse = MockResponse;
