import { WebPush as WebPushSeat } from "./namespaces.js";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { URI, type HTTP as URIHTTP } from "@blazetrails/ruby-compat/uri";
import { JWT } from "@blazetrails/jwt";
import { Encryption } from "./encryption.js";
import {
  ExpiredSubscription,
  InvalidSubscription,
  PayloadTooLarge,
  PushServiceError,
  ResponseError,
  TooManyRequests,
  Unauthorized,
} from "./errors.js";
import { VapidKey } from "./vapid-key.js";
import { WebPush } from "./web-push.js";

export type Subscription = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export interface VapidOptions {
  subject?: string;
  publicKey?: string | null;
  privateKey?: string | null;
  pem?: string | null;
  expiration?: number;
}

export interface RequestOptions {
  ttl?: number | string | null;
  urgency?: string;
  sslTimeout?: number | null;
  openTimeout?: number | null;
  readTimeout?: number | null;
  proxy?: string | null;
  [option: string]: unknown;
}

type Response = InstanceType<typeof Net.HTTPResponse>;

export class Request {
  /** @internal */
  _endpoint: string;
  /** @internal */
  _payload: Uint8Array | null;
  /** @internal */
  _vapidOptions: VapidOptions;
  /** @internal */
  _options: RequestOptions & { ttl: number | string | null; urgency: string };
  private _uri?: URIHTTP;

  constructor({
    message = "",
    subscription,
    vapid,
    ...options
  }: {
    message?: string | null;
    subscription: Subscription;
    vapid: VapidOptions;
  } & RequestOptions) {
    const endpoint = fetch<string>(subscription, "endpoint");
    this._endpoint = endpoint;
    this._payload = this.buildPayload(message, subscription);
    this._vapidOptions = vapid;
    this._options = { ...this.defaultOptions(), ...options };
  }

  async perform(): Promise<Response> {
    const http = new HTTP(this.uri().host!, this.uri().port, ...(this.proxyOptions() as []));
    http.useSsl = true;
    if (this._options.sslTimeout != null) http.sslTimeout = this._options.sslTimeout;
    if (this._options.openTimeout != null) http.openTimeout = this._options.openTimeout;
    if (this._options.readTimeout != null) http.readTimeout = this._options.readTimeout;

    const req = new HTTP.Post(this.uri().requestUri()!, this.headers());
    req.body = this.body();

    const resp = await http.request(req);
    this.verifyResponse(resp);

    return resp;
  }

  proxyOptions(): [] | [string | null, number | bigint | null, string | null, string | null] {
    if (this._options.proxy == null) return [];

    const proxyUri = URI.parse(this._options.proxy);

    return [proxyUri.host, proxyUri.port, proxyUri.user, proxyUri.password];
  }

  headers(): Record<string, string> {
    const headers: Record<string, string> = {};
    headers["Content-Type"] = "application/octet-stream";
    headers["Ttl"] = this.ttl();
    headers["Urgency"] = this.urgency();

    if (this._payload != null) {
      headers["Content-Encoding"] = "aes128gcm";
      headers["Content-Length"] = String(this._payload.length);
    }

    if (this.isVapid()) {
      headers["Authorization"] = this.buildVapidHeader();
    }

    return headers;
  }

  buildVapidHeader(): string {
    const vapidKey =
      this.vapidPem() != null
        ? VapidKey.fromPem(this.vapidPem()!)
        : VapidKey.fromKeys(this.vapidPublicKey()!, this.vapidPrivateKey()!);
    const jwt = JWT.encode(this.jwtPayload(), vapidKey.curve, "ES256", this.jwtHeaderFields());
    const p256ecdsa = vapidKey.publicKeyForPushHeader();
    return `vapid t=${jwt},k=${p256ecdsa}`;
  }

  body(): Uint8Array | string {
    return this._payload ?? "";
  }

  /**
   * @internal
   * @missingRailsName endpoint — PERMANENT
   */
  private uri(): URIHTTP {
    return (this._uri ??= URI.parse(this._endpoint) as URIHTTP);
  }

  /**
   * @internal
   * @missingRailsName options — PERMANENT
   */
  private ttl(): string {
    return rbObjAsString(fetch<unknown>(this._options, "ttl"));
  }

  /**
   * @internal
   * @missingRailsName options — PERMANENT
   */
  private urgency(): string {
    return rbObjAsString(fetch<unknown>(this._options, "urgency"));
  }

  /** @internal */
  private jwtPayload(): { aud: string; exp: number; sub: string } {
    return {
      aud: this.audience(),
      exp: Math.trunc(Date.now() / 1000) + this.expiration(),
      sub: this.subject(),
    };
  }

  /** @internal */
  private jwtHeaderFields(): Record<string, string> {
    return { typ: "JWT", alg: "ES256" };
  }

  /** @internal */
  private audience(): string {
    return this.uri().scheme + "://" + this.uri().host;
  }

  /** @internal */
  private expiration(): number {
    return Object.hasOwn(this._vapidOptions, "expiration")
      ? this._vapidOptions.expiration!
      : 12 * 60 * 60;
  }

  /** @internal */
  private subject(): string {
    return Object.hasOwn(this._vapidOptions, "subject")
      ? this._vapidOptions.subject!
      : "mailto:sender@example.com";
  }

  /** @internal */
  private vapidPublicKey(): string | null {
    return Object.hasOwn(this._vapidOptions, "publicKey") ? this._vapidOptions.publicKey! : null;
  }

  /** @internal */
  private vapidPrivateKey(): string | null {
    return Object.hasOwn(this._vapidOptions, "privateKey") ? this._vapidOptions.privateKey! : null;
  }

  /** @internal */
  private vapidPem(): string | null {
    return Object.hasOwn(this._vapidOptions, "pem") ? this._vapidOptions.pem! : null;
  }

  /** @internal */
  private defaultOptions(): { ttl: number; urgency: string } {
    return {
      ttl: 60 * 60 * 24 * 7 * 4,
      urgency: "normal",
    };
  }

  /** @internal */
  private buildPayload(
    message: string | null | undefined,
    subscription: Subscription,
  ): Uint8Array | null {
    if (message == null || message === "") return null;

    return this.encryptPayload(message, fetch<Subscription["keys"]>(subscription, "keys"));
  }

  /** @internal */
  private encryptPayload(
    message: string,
    { p256dh, auth }: { p256dh: string; auth: string },
  ): Uint8Array {
    return Encryption.encrypt(message, p256dh, auth);
  }

  /** @internal */
  private isVapid(): boolean {
    return Object.keys(this._vapidOptions).length > 0;
  }

  /** @internal */
  private trimEncode64(bin: Uint8Array): string {
    return WebPush.encode64(bin).replaceAll("=", "");
  }

  /** @internal */
  private verifyResponse(resp: Response): void {
    if (resp instanceof Net.HTTPGone) {
      throw new ExpiredSubscription(resp, this.uri().host);
    } else if (resp instanceof Net.HTTPNotFound) {
      throw new InvalidSubscription(resp, this.uri().host);
    } else if (
      resp instanceof Net.HTTPUnauthorized ||
      resp instanceof Net.HTTPForbidden ||
      (resp instanceof Net.HTTPBadRequest && resp.message === "UnauthorizedRegistration")
    ) {
      throw new Unauthorized(resp, this.uri().host);
    } else if (resp instanceof Net.HTTPRequestEntityTooLarge) {
      throw new PayloadTooLarge(resp, this.uri().host);
    } else if (resp instanceof Net.HTTPTooManyRequests) {
      throw new TooManyRequests(resp, this.uri().host);
    } else if (resp instanceof Net.HTTPServerError) {
      throw new PushServiceError(resp, this.uri().host);
    } else if (!(resp instanceof Net.HTTPSuccess)) {
      throw new ResponseError(resp, this.uri().host);
    }
  }
}

WebPushSeat.Request = Request;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Request, null, "WebPush::Request"]]);
