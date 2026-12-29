/**
 * ActionDispatch::Cookies
 *
 * Cookie jar implementation mirroring Rails cookie handling.
 *
 * @boundary-file: HTTP `Set-Cookie` `Expires` is defined by the cookie spec
 *   (RFC 6265 / 6265bis); its on-wire date value aligns with HTTP-date /
 *   IMF-fixdate from RFC 7231. The jar accepts `Date | Temporal.Instant` from
 *   Rails-aware callers, the trails counterpart of the
 *   `ActiveSupport::TimeWithZone` Rails stores.
 */

import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { fetch, type Block, hashAref, update } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import {
  rbFSend,
  rbObjRespondTo,
  rbProcCall,
  rbObjAsString,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import {
  extractOptionsBang,
  isPlainObject,
  isPresent,
  mattrAccessor,
  onLoad,
  stringifyKeys,
} from "@blazetrails/activesupport";
import { RotationConfiguration } from "@blazetrails/activesupport/messages/rotation-configuration";
import { InvalidSignature, MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import {
  SERIALIZERS,
  SerializerWithFallback,
} from "@blazetrails/activesupport/messages/serializer-with-fallback";
import {
  InvalidMessage,
  MessageEncryptor,
  NullSerializer,
} from "@blazetrails/activesupport/message-encryptor";
import type { Duration } from "@blazetrails/activesupport/duration";
import { Response, escape as rackEscape } from "@blazetrails/rack";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import { ActionDispatch } from "../../namespaces.js";

export type CookieExpires = Date | Temporal.Instant | { toF(): number; httpdate(): string };

type MetadataOptions = NonNullable<Parameters<MessageVerifier["generate"]>[1]>;

type FromNowExpires = { fromNow(): CookieExpires };

function toInstant(expires: CookieExpires | undefined): Temporal.Instant | null {
  if (expires == null) return null;
  if (expires instanceof Date) return Temporal.Instant.fromEpochMilliseconds(expires.getTime());
  if (expires instanceof Temporal.Instant) return expires;
  return Temporal.Instant.fromEpochMilliseconds(Math.round(expires.toF() * 1000));
}

function hashEqual(a: Record<string, unknown> | undefined, b: Record<string, unknown>): boolean {
  if (a === undefined) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => Object.hasOwn(b, key) && rbEqual(a[key], b[key]));
}

export interface SetCookieOptions {
  value: string | null;
  path?: string;
  domain?: string | string[] | ((request: unknown) => string | undefined);
  tldLength?: number;
  expires?: CookieExpires | FromNowExpires;
  maxAge?: number;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?:
    | true
    | ":none"
    | "None"
    | ":None"
    | ":lax"
    | "Lax"
    | ":Lax"
    | ":strict"
    | "Strict"
    | ":Strict"
    | false
    | null;
}

/** @noRailsEquivalent PERMANENT */
export interface CookieResponse {
  setCookie(name: string, value: SetCookieOptions): void;
  deleteCookie(name: string, options: Partial<SetCookieOptions>): void;
}

export class ChainedCookieJars {
  declare protected request: RequestCookieMethodsHost;
  /** @internal */
  declare _permanent?: PermanentCookieJar;
  /** @internal */
  declare _signed?: SignedKeyRotatingCookieJar;
  /** @internal */
  declare _encrypted?: EncryptedKeyRotatingCookieJar;
  /** @internal */
  declare _signedOrEncrypted?: SignedKeyRotatingCookieJar | EncryptedKeyRotatingCookieJar;

  get permanent(): PermanentCookieJar {
    return (this._permanent ??= new PermanentCookieJar(this as unknown as CookieJar));
  }

  get signed(): SignedKeyRotatingCookieJar {
    return (this._signed ??= new SignedKeyRotatingCookieJar(this as unknown as CookieJar));
  }

  get encrypted(): EncryptedKeyRotatingCookieJar {
    return (this._encrypted ??= new EncryptedKeyRotatingCookieJar(this as unknown as CookieJar));
  }

  get signedOrEncrypted(): SignedKeyRotatingCookieJar | EncryptedKeyRotatingCookieJar {
    return (this._signedOrEncrypted ??= isPresent(secretKeyBase.call(this.request))
      ? this.encrypted
      : this.signed);
  }

  /** @internal */
  isUpgradeLegacyHmacAesCbcCookies(): boolean {
    return Boolean(
      isPresent(secretKeyBase.call(this.request)) &&
      isPresent(encryptedSignedCookieSalt.call(this.request)) &&
      isPresent(encryptedCookieSalt.call(this.request)) &&
      useAuthenticatedCookieEncryption.call(this.request),
    );
  }

  /** @internal */
  isPrepareUpgradeLegacyHmacAesCbcCookies(): boolean {
    return Boolean(
      isPresent(secretKeyBase.call(this.request)) &&
      isPresent(authenticatedEncryptedCookieSalt.call(this.request)) &&
      !useAuthenticatedCookieEncryption.call(this.request),
    );
  }

  /** @internal */
  encryptedCookieCipher(): string {
    return encryptedCookieCipher.call(this.request) ?? "aes-256-gcm";
  }

  /** @internal */
  signedCookieDigest(): string {
    return signedCookieDigest.call(this.request) ?? "SHA1";
  }
}

export class CookieJar implements Iterable<[string, string | null]> {
  declare permanent: PermanentCookieJar;
  declare signed: SignedKeyRotatingCookieJar;
  declare encrypted: EncryptedKeyRotatingCookieJar;
  declare signedOrEncrypted: SignedKeyRotatingCookieJar | EncryptedKeyRotatingCookieJar;
  /** @internal */
  declare signedCookieDigest: () => string;
  /** @internal */
  declare encryptedCookieCipher: () => string;
  /** @internal */
  declare isUpgradeLegacyHmacAesCbcCookies: () => boolean;
  /** @internal */
  declare isPrepareUpgradeLegacyHmacAesCbcCookies: () => boolean;
  private _cookies: Map<string, string | null> = new Map();
  private _setCookies: Map<string, SetCookieOptions> = new Map();
  private _deletedCookies: Map<string, Partial<SetCookieOptions>> = new Map();
  private _upgradedCookies: Set<string> = new Set();
  private _committed = false;
  private _request: RequestCookieMethodsHost;

  constructor(request: RequestCookieMethodsHost) {
    this._request = request;
  }

  get request(): RequestCookieMethodsHost {
    return this._request;
  }

  /** @internal */
  isCommitted(): boolean {
    return this._committed;
  }

  /** @internal */
  commitBang(): void {
    this._committed = true;
  }

  /** @internal */
  static build<T extends CookieJar>(
    this: new (request: RequestCookieMethodsHost) => T,
    req: RequestCookieMethodsHost,
    cookies: Record<string, string> | Map<string, string>,
  ): T {
    const jar = new this(req);
    jar.update(cookies);
    return jar;
  }

  get(key: string): string | null | undefined {
    return this._cookies.get(rbObjAsString(key));
  }

  fetch(name: string, ...args: [] | [unknown] | [Block<unknown>]): unknown {
    return fetch(this._cookies, rbObjAsString(name), ...(args as [unknown]));
  }

  isKey(name: string): boolean {
    return this._cookies.has(rbObjAsString(name));
  }

  declare hasKey: CookieJar["isKey"];

  declare toH: () => Record<string, string | null>;

  declare toHash: CookieJar["toH"];

  update(otherHash: Record<string, string | null> | Map<string, string | null>): this {
    update(this._cookies, stringifyKeys(otherHash as Record<string, string | null>));
    return this;
  }

  updateCookiesFromJar(): void {
    const requestJar = cookieJar.call(this.request)._cookies;
    const setCookies = Object.fromEntries(
      new Enumerable(requestJar).reject(
        ([k]: [string, unknown]) => this._deletedCookies.has(k) || this._setCookies.has(k),
      ),
    );

    if (setCookies) this.update(setCookies);
  }

  toHeader(): string {
    return new Enumerable(this._cookies)
      .map(([k, v]: [string, string | null]) => `${this.escape(k)}=${this.escape(v)}`)
      .join("; ");
  }

  set(name: string, options: string | SetCookieOptions | null): string | null {
    let value: string | null;
    if (isPlainObject(options)) {
      value = (options as SetCookieOptions).value;
    } else {
      value = options as string | null;
      options = { value };
    }
    this.handleOptions(options as SetCookieOptions);
    this._upgradedCookies.delete(rbObjAsString(name));

    if (this._cookies.get(rbObjAsString(name)) !== value || (options as SetCookieOptions).expires) {
      this._cookies.set(rbObjAsString(name), value);
      this._setCookies.set(rbObjAsString(name), options as SetCookieOptions);
      this._deletedCookies.delete(rbObjAsString(name));
    }

    return value;
  }

  /** @missingRailsArgs split — PERMANENT */
  private handleOptions(options: Partial<SetCookieOptions>): void {
    if (rbObjRespondTo(options.expires, "fromNow")) {
      options.expires = (options.expires as FromNowExpires).fromNow();
    }

    options.path ||= "/";

    if (!("sameSite" in options)) {
      options.sameSite = this.request.cookiesSameSiteProtection?.() as SetCookieOptions["sameSite"];
    }

    const request = this.request;
    if (options.domain === ":all" || options.domain === "all") {
      let cookieDomain = "";
      const host = request.host ?? "";
      const dotSplittedHost = host.split(".");

      if (/^[\d.]+$/.test(host) || dotSplittedHost.includes("") || dotSplittedHost.length === 1) {
        options.domain = undefined;
        return;
      }

      if (isPresent(options.tldLength)) {
        if (dotSplittedHost.length >= options.tldLength!) {
          cookieDomain = dotSplittedHost.slice(-options.tldLength!).join(".");
        }
      } else {
        if (!/\.[^.]{2,3}\.[^.]{2}$/.test(host)) {
          cookieDomain = dotSplittedHost.slice(-2).join(".");
        } else {
          cookieDomain = dotSplittedHost.slice(-3).join(".");
        }
      }

      options.domain = isPresent(cookieDomain) ? cookieDomain : undefined;
    } else if (Array.isArray(options.domain)) {
      options.domain = options.domain.find((domain) => {
        domain = domain.replace(/^\./, "");
        return request.host === domain || (request.host ?? "").endsWith(`.${domain}`);
      });
    } else if (typeof options.domain === "function") {
      options.domain = options.domain(this.request);
    }
  }

  delete(name: string, options: Partial<SetCookieOptions> = {}): string | null | undefined {
    if (!this._cookies.has(rbObjAsString(name))) return undefined;

    this.handleOptions(options);

    const value = this._cookies.get(rbObjAsString(name));
    this._cookies.delete(rbObjAsString(name));
    this._deletedCookies.set(rbObjAsString(name), options);
    return value;
  }

  isDeleted(name: string, options: Partial<SetCookieOptions> = {}): boolean {
    this.handleOptions(options);
    return hashEqual(this._deletedCookies.get(rbObjAsString(name)), options);
  }

  clear(options: Partial<SetCookieOptions> = {}): void {
    for (const k of [...this._cookies.keys()]) this.delete(k, options);
  }

  each(fn: (key: string, value: string | null) => void): this {
    for (const [k, v] of this._cookies) {
      fn(k, v);
    }
    return this;
  }

  /** @noRailsEquivalent PERMANENT */
  [Symbol.iterator](): Iterator<[string, string | null]> {
    return this._cookies[Symbol.iterator]();
  }

  upgraded(name: string): void {
    this._upgradedCookies.add(rbObjAsString(name));
  }

  write(response: CookieResponse): void {
    for (const [name, value] of this._setCookies) {
      if (this._upgradedCookies.has(name) && hashAref(this.request.sessionOptions!, "skip"))
        continue;

      if (this.isWriteCookie(value)) {
        response.setCookie(name, value);
      }
    }

    for (const [name, value] of this._deletedCookies) {
      response.deleteCookie(name, value);
    }
  }

  declare static alwaysWriteCookie: boolean;
  declare alwaysWriteCookie: boolean;

  static {
    mattrAccessor.call(this, "alwaysWriteCookie", { default: false });
  }

  /** @internal */
  private escape(string: string | null): string {
    return rackEscape(string);
  }

  /** @internal */
  private isWriteCookie(cookie: SetCookieOptions): boolean {
    const request = this.request;
    return (
      request.ssl === true ||
      !cookie.secure ||
      this.alwaysWriteCookie ||
      (request.host ?? "").endsWith(".onion")
    );
  }
}

export type SerializedSetOptions = Omit<SetCookieOptions, "value"> & { value: unknown };

function isHash(value: unknown): value is SerializedSetOptions {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export class AbstractCookieJar {
  declare permanent: PermanentCookieJar;
  declare signed: SignedKeyRotatingCookieJar;
  declare encrypted: EncryptedKeyRotatingCookieJar;
  declare signedOrEncrypted: SignedKeyRotatingCookieJar | EncryptedKeyRotatingCookieJar;
  /** @internal */
  declare signedCookieDigest: () => string;
  /** @internal */
  declare encryptedCookieCipher: () => string;
  /** @internal */
  declare isUpgradeLegacyHmacAesCbcCookies: () => boolean;
  /** @internal */
  declare isPrepareUpgradeLegacyHmacAesCbcCookies: () => boolean;
  protected parentJar: CookieJar | AbstractCookieJar;

  constructor(parentJar: CookieJar | AbstractCookieJar) {
    this.parentJar = parentJar;
  }

  get(name: string): unknown {
    const data = this.parentJar.get(name);
    if (data != null) {
      const result = this.parse(name, data, `cookie.${rbObjAsString(name)}`);

      if (result == null) {
        return this.parse(name, data);
      } else {
        return result;
      }
    }
    return undefined;
  }

  set(name: string, options: unknown): SerializedSetOptions {
    if (!isHash(options)) {
      options = { value: options };
    }

    this.commit(name, options as SerializedSetOptions);
    this.parentJar.set(name, options as SetCookieOptions);
    return options as SerializedSetOptions;
  }

  upgraded(name: string): void {
    this.parentJar.upgraded(name);
  }

  /** @internal */
  get request(): RequestCookieMethodsHost {
    return this.parentJar.request;
  }

  /** @internal */
  protected expiryOptions(options: SerializedSetOptions): MetadataOptions {
    if (rbObjRespondTo(options.expires, "fromNow")) {
      return { expiresIn: options.expires as Duration };
    } else {
      return { expiresAt: toInstant(options.expires as CookieExpires | undefined) };
    }
  }

  /** @internal */
  protected cookieMetadata(name: string, options: SerializedSetOptions): MetadataOptions {
    const metadata = this.expiryOptions(options);
    if (useCookiesWithMetadata.call(this.request))
      metadata.purpose = `cookie.${rbObjAsString(name)}`;
    return metadata;
  }

  protected parse(_name: string, data: unknown, _purpose?: string): unknown {
    return data;
  }

  protected commit(_name: string, _options: SerializedSetOptions): void {}
}

CookieJar.prototype.hasKey = CookieJar.prototype.isKey;

include(CookieJar, Enumerable);
CookieJar.prototype.toHash = CookieJar.prototype.toH;
include(CookieJar, ChainedCookieJars);
include(AbstractCookieJar, ChainedCookieJars);

export class PermanentCookieJar extends AbstractCookieJar {
  private static readonly TWENTY_YEARS_MS = 20 * 365.25 * 24 * 60 * 60 * 1000;

  protected commit(_name: string, options: SerializedSetOptions): void {
    options.expires = new Date(Date.now() + PermanentCookieJar.TWENTY_YEARS_MS);
  }
}

export class SignedKeyRotatingCookieJar extends AbstractCookieJar {
  private verifier: MessageVerifier;

  constructor(parentJar: CookieJar | AbstractCookieJar) {
    super(parentJar);

    const secret = keyGenerator
      .call(this.request)!
      .generateKey(signedCookieSalt.call(this.request)!);
    this.verifier = new MessageVerifier(secret, {
      digest: this.signedCookieDigest(),
      serializer: NullSerializer,
    });

    for (const entry of cookiesRotations.call(this.request)!.signed) {
      const secrets = [...entry];
      const options = extractOptionsBang(secrets);
      this.verifier.rotate(...secrets, { serializer: NullSerializer, ...options });
    }
  }

  protected parse(name: string, signedMessage: unknown, purpose?: string): unknown {
    let rotated = false;
    const data = this.verifier.verified(signedMessage as string, {
      purpose,
      onRotation: () => {
        rotated = true;
      },
    });
    return parse.call(this, name, data, rotated);
  }

  protected commit(name: string, options: SerializedSetOptions): void {
    commit.call(this, name, options);
    options.value = this.verifier.generate(options.value, this.cookieMetadata(name, options));
    checkForOverflowBang(name, options as { value: string });
  }
}

export class EncryptedKeyRotatingCookieJar extends AbstractCookieJar {
  private encryptor: MessageEncryptor;

  constructor(parentJar: CookieJar | AbstractCookieJar) {
    super(parentJar);

    if (useAuthenticatedCookieEncryption.call(this.request)) {
      const keyLen = MessageEncryptor.keyLen(this.encryptedCookieCipher());
      const secret = keyGenerator
        .call(this.request)!
        .generateKey(authenticatedEncryptedCookieSalt.call(this.request)!, keyLen);
      this.encryptor = new MessageEncryptor(secret, undefined, {
        cipher: this.encryptedCookieCipher(),
        serializer: NullSerializer,
      });
    } else {
      const keyLen = MessageEncryptor.keyLen("aes-256-cbc");
      const secret = keyGenerator
        .call(this.request)!
        .generateKey(encryptedCookieSalt.call(this.request)!, keyLen);
      const signSecret = keyGenerator
        .call(this.request)!
        .generateKey(encryptedSignedCookieSalt.call(this.request)!);
      this.encryptor = new MessageEncryptor(secret, signSecret, {
        cipher: "aes-256-cbc",
        serializer: NullSerializer,
      });
    }

    for (const entry of cookiesRotations.call(this.request)!.encrypted) {
      const secrets = [...entry];
      const options = extractOptionsBang(secrets);
      this.encryptor.rotate(...secrets, { serializer: NullSerializer, ...options });
    }

    if (this.isUpgradeLegacyHmacAesCbcCookies()) {
      const legacyCipher = "aes-256-cbc";
      const secret = keyGenerator
        .call(this.request)!
        .generateKey(
          encryptedCookieSalt.call(this.request)!,
          MessageEncryptor.keyLen(legacyCipher),
        );
      const signSecret = keyGenerator
        .call(this.request)!
        .generateKey(encryptedSignedCookieSalt.call(this.request)!);

      this.encryptor.rotate(secret, signSecret, {
        cipher: legacyCipher,
        digest: digest.call(this),
        serializer: NullSerializer,
      });
    } else if (this.isPrepareUpgradeLegacyHmacAesCbcCookies()) {
      const futureCipher = this.encryptedCookieCipher();
      const secret = keyGenerator
        .call(this.request)!
        .generateKey(
          authenticatedEncryptedCookieSalt.call(this.request)!,
          MessageEncryptor.keyLen(futureCipher),
        );

      this.encryptor.rotate(secret, null, { cipher: futureCipher, serializer: NullSerializer });
    }
  }

  protected parse(name: string, encryptedMessage: unknown, purpose?: string): unknown {
    let rotated = false;
    try {
      const data = this.encryptor.decryptAndVerify(encryptedMessage as string, {
        purpose,
        onRotation: () => {
          rotated = true;
        },
      });
      return parse.call(this, name, data, rotated);
    } catch (error) {
      if (error instanceof InvalidMessage || error instanceof InvalidSignature) return undefined;
      throw error;
    }
  }

  protected commit(name: string, options: SerializedSetOptions): void {
    commit.call(this, name, options);
    options.value = this.encryptor.encryptAndSign(
      options.value,
      this.cookieMetadata(name, options),
    );
    checkForOverflowBang(name, options as { value: string });
  }
}

/** @internal */
export const COOKIES_KEY = "action_dispatch.cookies";

type CookiesRequest = RequestCookieMethodsHost & {
  isHaveCookieJar(): boolean;
  cookieJar(): CookieJar;
};

export class Cookies {
  static readonly HTTP_HEADER = "Set-Cookie";
  static readonly GENERATOR_KEY = "action_dispatch.key_generator";
  static readonly SIGNED_COOKIE_SALT = "action_dispatch.signed_cookie_salt";
  static readonly ENCRYPTED_COOKIE_SALT = "action_dispatch.encrypted_cookie_salt";
  static readonly ENCRYPTED_SIGNED_COOKIE_SALT = "action_dispatch.encrypted_signed_cookie_salt";
  static readonly AUTHENTICATED_ENCRYPTED_COOKIE_SALT =
    "action_dispatch.authenticated_encrypted_cookie_salt";
  static readonly USE_AUTHENTICATED_COOKIE_ENCRYPTION =
    "action_dispatch.use_authenticated_cookie_encryption";
  static readonly ENCRYPTED_COOKIE_CIPHER = "action_dispatch.encrypted_cookie_cipher";
  static readonly SIGNED_COOKIE_DIGEST = "action_dispatch.signed_cookie_digest";
  static readonly SECRET_KEY_BASE = "action_dispatch.secret_key_base";
  static readonly COOKIES_SERIALIZER = "action_dispatch.cookies_serializer";
  static readonly COOKIES_DIGEST = "action_dispatch.cookies_digest";
  static readonly COOKIES_ROTATIONS = "action_dispatch.cookies_rotations";
  static readonly COOKIES_SAME_SITE_PROTECTION = "action_dispatch.cookies_same_site_protection";
  static readonly USE_COOKIES_WITH_METADATA = "action_dispatch.use_cookies_with_metadata";

  private app: RackApp | { call: RackApp };

  constructor(app: RackApp | { call: RackApp }) {
    this.app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const request = new ActionDispatch.Request(env) as CookiesRequest;
    let response: RackResponse | Response = await (rbProcCall(
      this.app,
      env,
    ) as Promise<RackResponse>);

    if (request.isHaveCookieJar()) {
      const cookieJar = request.cookieJar();
      if (!cookieJar.isCommitted()) {
        response = Response.get(...response);
        cookieJar.write(response);
      }
    }

    return rbFSend(response, "toA") as RackResponse;
  }
}

/** @internal */
export interface RequestCookieMethodsHost {
  env: RackEnv;
  getHeader(name: string): any;
  hasHeader(name: string): boolean;
  fetchHeader(name: string, block: (name: string) => unknown): unknown;
  setHeader(name: string, value: unknown): unknown;
  cookies: Record<string, string>;
  cookiesSameSiteProtection?(): unknown;
  sessionOptions?: Record<string, unknown>;
  host?: string | null;
  ssl?: boolean;
}

export function cookieJar(this: RequestCookieMethodsHost): CookieJar {
  return this.fetchHeader("action_dispatch.cookies", () => {
    const jar = CookieJar.build(this, this.cookies);
    setCookieJar.call(this, jar);
    return jar;
  }) as CookieJar;
}

export function isHaveCookieJar(this: RequestCookieMethodsHost): boolean {
  return this.hasHeader("action_dispatch.cookies");
}

export function setCookieJar(this: RequestCookieMethodsHost, jar: CookieJar): void {
  this.setHeader("action_dispatch.cookies", jar);
}

const requestEnvAccessor = <T>(key: string) =>
  function (this: RequestCookieMethodsHost): T | undefined {
    return this.env[key] as T | undefined;
  };

/** @internal */
export const keyGenerator = requestEnvAccessor<{
  generateKey(salt: string, keySize?: number): Buffer | string;
}>(Cookies.GENERATOR_KEY);
/** @internal */
export const signedCookieSalt = requestEnvAccessor<string>(Cookies.SIGNED_COOKIE_SALT);
/** @internal */
export const encryptedCookieSalt = requestEnvAccessor<string>(Cookies.ENCRYPTED_COOKIE_SALT);
/** @internal */
export const encryptedSignedCookieSalt = requestEnvAccessor<string>(
  Cookies.ENCRYPTED_SIGNED_COOKIE_SALT,
);
/** @internal */
export const authenticatedEncryptedCookieSalt = requestEnvAccessor<string>(
  Cookies.AUTHENTICATED_ENCRYPTED_COOKIE_SALT,
);
/** @internal */
export const useAuthenticatedCookieEncryption = requestEnvAccessor<boolean>(
  Cookies.USE_AUTHENTICATED_COOKIE_ENCRYPTION,
);
/** @internal */
export const encryptedCookieCipher = requestEnvAccessor<string>(Cookies.ENCRYPTED_COOKIE_CIPHER);
/** @internal */
export const signedCookieDigest = requestEnvAccessor<string>(Cookies.SIGNED_COOKIE_DIGEST);
/** @internal */
export const secretKeyBase = requestEnvAccessor<string>(Cookies.SECRET_KEY_BASE);
/** @internal */
export const cookiesSerializer = requestEnvAccessor<unknown>(Cookies.COOKIES_SERIALIZER);
/** @internal */
export function cookiesSameSiteProtection(this: RequestCookieMethodsHost): unknown {
  return (
    this.getHeader(Cookies.COOKIES_SAME_SITE_PROTECTION) as
      ((request: unknown) => unknown) | undefined | null
  )?.(this);
}
/** @internal */
export const cookiesDigest = requestEnvAccessor<string>(Cookies.COOKIES_DIGEST);
/** @internal */
export const cookiesRotations = requestEnvAccessor<RotationConfiguration>(
  Cookies.COOKIES_ROTATIONS,
);
/** @internal */
export const useCookiesWithMetadata = requestEnvAccessor<boolean>(
  Cookies.USE_COOKIES_WITH_METADATA,
);

export const RequestCookieMethods = {
  cookieJar,
  isHaveCookieJar,
  setCookieJar,
  keyGenerator,
  signedCookieSalt,
  encryptedCookieSalt,
  encryptedSignedCookieSalt,
  authenticatedEncryptedCookieSalt,
  useAuthenticatedCookieEncryption,
  encryptedCookieCipher,
  signedCookieDigest,
  secretKeyBase,
  cookiesSerializer,
  cookiesSameSiteProtection,
  cookiesDigest,
  cookiesRotations,
  useCookiesWithMetadata,
};

onLoad("action_dispatch_request", function (this: object) {
  include(this, RequestCookieMethods);
});

const MAX_COOKIE_SIZE = 4096;

export interface CookieSerializer {
  dump(value: unknown): string | Uint8Array;
  load(dumped: string | Uint8Array): unknown;
  dumped(payload: string | Uint8Array): boolean;
}

/** @internal */
export interface SerializedCookieJarsHost {
  request: RequestCookieMethodsHost;
  set(name: string, options: SerializedSetOptions): unknown;
  upgraded(name: string): void;
  /** @internal */
  _serializer?: CookieSerializer;
}

/** @internal */
export function digest(this: SerializedCookieJarsHost): string {
  return cookiesDigest.call(this.request) ?? "SHA1";
}

/** @internal */
export function serializer(this: SerializedCookieJarsHost): CookieSerializer {
  if (this._serializer) return this._serializer;
  const configured = cookiesSerializer.call(this.request);
  if (configured == null) {
    this._serializer = SerializerWithFallback.get("marshal");
  } else if (configured === ":hybrid") {
    this._serializer = SerializerWithFallback.get("json_allow_marshal");
  } else if (isSymbol(configured)) {
    this._serializer = SerializerWithFallback.get(symbolToS(configured));
  } else {
    this._serializer = configured as CookieSerializer;
  }
  return this._serializer;
}

/** @internal */
export function isReserialize(
  this: SerializedCookieJarsHost,
  dumped: string | Uint8Array,
): boolean {
  const configured = serializer.call(this);
  return (
    [...SERIALIZERS.values()].includes(configured) &&
    configured !== SerializerWithFallback.get("marshal") &&
    !configured.dumped(dumped)
  );
}

/** @internal */
export function parse(
  this: SerializedCookieJarsHost,
  name: string,
  dumped: unknown,
  forceReserialize: boolean = false,
): unknown {
  if (dumped != null) {
    let value: unknown;
    try {
      value = serializer.call(this).load(dumped as string | Uint8Array);
    } catch {
      return undefined;
    }

    if (forceReserialize || isReserialize.call(this, dumped as string | Uint8Array)) {
      this.set(name, { value });
      this.upgraded(name);
    }

    return value;
  }
  return undefined;
}

/** @internal */
export function commit(
  this: SerializedCookieJarsHost,
  _name: string,
  options: { value: unknown },
): void {
  options.value = serializer.call(this).dump(options.value);
}

/** @internal */
export function checkForOverflowBang(name: string, options: { value: string }): void {
  const totalSize = rbStrBytesize(rbObjAsString(name)) + rbStrBytesize(options.value);

  if (totalSize > MAX_COOKIE_SIZE) {
    throw new CookieOverflow(
      `${rbObjAsString(name)} cookie overflowed with size ${totalSize} bytes`,
    );
  }
}

export class CookieOverflow extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "CookieOverflow";
  }
}
