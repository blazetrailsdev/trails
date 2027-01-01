import { ActionController } from "../../namespaces.js";
import { delegate } from "@blazetrails/activesupport";
import type { Callbacks as ASCallbacks, Extended } from "@blazetrails/activesupport";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import type { Bytes } from "@blazetrails/ruby-compat/fs-adapter";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { URI } from "@blazetrails/ruby-compat/uri/common";
import {
  ActiveSupportJSON,
  extend,
  include,
  included,
  isBlank,
  SecurityUtils,
} from "@blazetrails/activesupport";
import {
  CookieJar,
  setCookieJar,
  type RequestCookieMethodsHost,
} from "../../action-dispatch/middleware/cookies.js";
import { SessionHash } from "@blazetrails/rack-session";
import type { PersistedRequest } from "@blazetrails/rack-session";
import type { Request as Req } from "../../action-dispatch/http/request.js";
import { ActionControllerError } from "./exceptions.js";
import type {
  afterAction,
  beforeAction,
  CallbackOptions,
  skipBeforeAction,
} from "../../abstract-controller/callbacks.js";
import type { helperMethod, HelpersClassMethods } from "../../abstract-controller/helpers.js";

export class InvalidAuthenticityToken extends ActionControllerError {
  constructor(message?: string) {
    super(message ?? "ActionController::InvalidAuthenticityToken");
  }
}

export class InvalidCrossOriginRequest extends ActionControllerError {
  constructor(message?: string) {
    super(message ?? "ActionController::InvalidCrossOriginRequest");
  }
}

export interface ProtectionMethods {
  handleUnverifiedRequest(): void | Promise<void>;
}

/** @noRailsEquivalent PERMANENT */
export type NullSessionRequest = Omit<Req, "session" | "flash" | "sessionOptions"> &
  PersistedRequest &
  RequestCookieMethodsHost & {
    session: unknown;
    flash: unknown;
    sessionOptions: Record<string, unknown>;
  };

export class NullSessionHash extends SessionHash {
  constructor(req: PersistedRequest) {
    super(null, req);
    this.data = {};
    this.loaded = true;
  }

  override async destroy(): Promise<void> {}

  override isExists(): boolean {
    return true;
  }

  isEnabled(): boolean {
    return false;
  }
}

export class NullCookieJar extends CookieJar {
  override write(..._args: unknown[]): void {}
}

type Controller = Record<string, unknown>;

export class NullSession implements ProtectionMethods {
  private _controller: Controller;
  constructor(controller: Controller) {
    this._controller = controller;
  }
  handleUnverifiedRequest(): void {
    const request = this._controller.request as NullSessionRequest;
    request.session = new NullSessionHash(request);
    request.flash = null;
    request.sessionOptions = { skip: true };
    setCookieJar.call(request, NullCookieJar.build(request, {}));
  }
}

export class ResetSession implements ProtectionMethods {
  private _controller: Controller;
  constructor(controller: Controller) {
    this._controller = controller;
  }
  async handleUnverifiedRequest(): Promise<void> {
    await (this._controller as { resetSession(): Promise<void> }).resetSession();
  }
}

export class Exception implements ProtectionMethods {
  warningMessage: string | undefined = undefined;
  constructor(_controller: Controller) {}
  handleUnverifiedRequest(): void {
    throw new InvalidAuthenticityToken(this.warningMessage);
  }
}

export class SessionStore {
  async fetch(request: CsrfRequest): Promise<string | null> {
    return ((await request.session!.get("_csrf_token")) as string | undefined) ?? null;
  }

  async store(request: CsrfRequest, csrfToken: string): Promise<void> {
    await request.session!.set("_csrf_token", csrfToken);
  }

  async reset(request: CsrfRequest): Promise<void> {
    await request.session!.delete("_csrf_token");
  }
}

export class CookieStore {
  private _cookieName: string;

  constructor(cookie = "csrf_token") {
    this._cookieName = cookie;
  }

  async fetch(request: CsrfRequest): Promise<string | null> {
    const contents = request.cookieJar().encrypted.get(this._cookieName);
    if (contents == null) return null;

    let value: { token?: string; session_id?: { public_id?: string } };
    try {
      value = JSON.parse(contents as string) as typeof value;
    } catch {
      return null;
    }
    if (
      value.session_id?.public_id !==
      ((await request.session!.idWas?.()) as { publicId?: string } | null | undefined)?.publicId
    )
      return null;

    return value.token ?? null;
  }

  store(request: CsrfRequest, csrfToken: string): void {
    request.cookieJar().encrypted.permanent.set(this._cookieName, {
      value: ActiveSupportJSON.encode({ token: csrfToken, session_id: request.session!.id?.() }),
      httpOnly: true,
      sameSite: ":lax",
    });
  }

  reset(request: CsrfRequest): void {
    request.cookieJar().delete(this._cookieName);
  }
}

export function warningMessage(origin?: string | null, baseUrl?: string | null): string {
  if (origin && baseUrl && origin !== baseUrl) {
    return `HTTP Origin header (${origin}) didn't match request.base_url (${baseUrl})`;
  }
  return "Can't verify CSRF token authenticity.";
}

export async function resetCsrfToken(
  this: { csrfTokenStorageStrategy?: CsrfTokenStorage },
  request: CsrfRequest,
): Promise<void> {
  delete request.env![CSRF_TOKEN_ENV_KEY];
  await this.csrfTokenStorageStrategy!.reset(request);
}

export async function commitCsrfToken(
  this: { csrfTokenStorageStrategy?: CsrfTokenStorage },
  request: CsrfRequest,
): Promise<void> {
  const csrfToken = request.env![CSRF_TOKEN_ENV_KEY];
  if (csrfToken != null) await this.csrfTokenStorageStrategy!.store(request, csrfToken as string);
}

/** @internal */
export interface RequestForgeryProtectionHost
  extends Extended<typeof ASCallbacks.ClassMethods>, HelpersClassMethods {
  new (...args: never[]): unknown;
  prototype: object;
  helperMethod: OmitThisParameter<typeof helperMethod>;
  beforeAction: typeof beforeAction;
  appendAfterAction: typeof afterAction;
  skipBeforeAction: typeof skipBeforeAction;
  requestForgeryProtectionToken: string | null;
  forgeryProtectionStrategy: ProtectionMethodCtor | null;
  allowForgeryProtection: boolean | null;
  logWarningOnCsrfFailure: boolean;
  forgeryProtectionOriginCheck: boolean;
  perFormCsrfTokens: boolean;
  csrfTokenStorageStrategy: CsrfTokenStorage;
  protectionMethodClass: typeof protectionMethodClass;
  storageStrategy: typeof storageStrategy;
  isStorageStrategy: typeof isStorageStrategy;
}

export class RequestForgeryProtection {
  static readonly AUTHENTICITY_TOKEN_LENGTH = 32;

  static ProtectionMethods = {
    name: "ActionController::RequestForgeryProtection::ProtectionMethods",
  };

  static ClassMethods = {
    protectFromForgery,
    skipForgeryProtection,
    protectionMethodClass,
    storageStrategy,
    isStorageStrategy,
  };

  static [included](base: RequestForgeryProtectionHost): void {
    extend(base, RequestForgeryProtection.ClassMethods);
    include(base, {
      resetCsrfToken,
      commitCsrfToken,
      verifyAuthenticityToken,
      handleUnverifiedRequest,
      unverifiedRequestWarningMessage,
      verifySameOriginRequest,
      markForSameOriginVerificationBang,
      isMarkedForSameOriginVerification,
      isNonXhrJavascriptResponse,
      isVerifiedRequest,
      isAnyAuthenticityTokenValid,
      requestAuthenticityTokens,
      formAuthenticityToken,
      maskedAuthenticityToken,
      isValidAuthenticityToken,
      unmaskToken,
      maskToken,
      compareWithRealToken,
      compareWithGlobalToken,
      isValidPerFormCsrfToken,
      realCsrfToken,
      perFormCsrfToken,
      globalCsrfToken,
      csrfTokenHmac,
      xorByteStrings,
      formAuthenticityParam,
      isProtectAgainstForgery,
      isValidRequestOrigin,
      normalizeActionPath,
      normalizeRelativeActionPath,
      generateCsrfToken,
      encodeCsrfToken,
      decodeCsrfToken,
    });

    delegate.call(base, "requestForgeryProtectionToken=", "requestForgeryProtectionToken", {
      to: "config",
    });
    delegate.call(
      base.prototype,
      "requestForgeryProtectionToken=",
      "requestForgeryProtectionToken",
      { to: "config" },
    );
    if (!rtest(base.requestForgeryProtectionToken))
      base.requestForgeryProtectionToken = "authenticity_token";

    delegate.call(base, "forgeryProtectionStrategy=", "forgeryProtectionStrategy", {
      to: "config",
    });
    delegate.call(base.prototype, "forgeryProtectionStrategy=", "forgeryProtectionStrategy", {
      to: "config",
    });
    base.forgeryProtectionStrategy = null;

    delegate.call(base, "allowForgeryProtection=", "allowForgeryProtection", { to: "config" });
    delegate.call(base.prototype, "allowForgeryProtection=", "allowForgeryProtection", {
      to: "config",
    });
    if (base.allowForgeryProtection == null) base.allowForgeryProtection = true;

    delegate.call(base, "logWarningOnCsrfFailure=", "logWarningOnCsrfFailure", { to: "config" });
    delegate.call(base.prototype, "logWarningOnCsrfFailure=", "logWarningOnCsrfFailure", {
      to: "config",
    });
    base.logWarningOnCsrfFailure = true;

    delegate.call(base, "forgeryProtectionOriginCheck=", "forgeryProtectionOriginCheck", {
      to: "config",
    });
    delegate.call(base.prototype, "forgeryProtectionOriginCheck=", "forgeryProtectionOriginCheck", {
      to: "config",
    });
    base.forgeryProtectionOriginCheck = false;

    delegate.call(base, "perFormCsrfTokens=", "perFormCsrfTokens", { to: "config" });
    delegate.call(base.prototype, "perFormCsrfTokens=", "perFormCsrfTokens", { to: "config" });
    base.perFormCsrfTokens = false;

    delegate.call(base, "csrfTokenStorageStrategy=", "csrfTokenStorageStrategy", { to: "config" });
    delegate.call(base.prototype, "csrfTokenStorageStrategy=", "csrfTokenStorageStrategy", {
      to: "config",
    });
    base.csrfTokenStorageStrategy = new SessionStore();

    base.helperMethod("formAuthenticityToken");
    base.helperMethod("isProtectAgainstForgery");
  }
}

type RequestWithEnv = CsrfRequest & { env: Record<string, unknown> };

type CustomCsrfTokenStorage = {
  fetch(request: RequestWithEnv): ReturnType<CsrfTokenStorage["fetch"]>;
  store(request: RequestWithEnv, csrfToken: string): Promise<void> | void;
  reset(request: RequestWithEnv): Promise<void> | void;
};

export type ProtectFromForgeryOptions = CallbackOptions & {
  with?: ProtectionMethodName | ProtectionMethodCtor | false | null;
  store?: "session" | "cookie" | CustomCsrfTokenStorage | false | null;
};

export function protectFromForgery(
  this: RequestForgeryProtectionHost,
  options: ProtectFromForgeryOptions = {},
): void {
  options = { prepend: false, ...options };

  this.forgeryProtectionStrategy = this.protectionMethodClass(
    rtest(options.with) ? options.with : "nullSession",
  );
  if (!rtest(this.requestForgeryProtectionToken))
    this.requestForgeryProtectionToken = "authenticity_token";

  this.csrfTokenStorageStrategy = this.storageStrategy(
    rtest(options.store) ? options.store : new SessionStore(),
  );

  this.beforeAction(":verifyAuthenticityToken", options);
  this.appendAfterAction(":verifySameOriginRequest");
}

export function skipForgeryProtection(
  this: RequestForgeryProtectionHost,
  options: CallbackOptions = {},
): void {
  this.skipBeforeAction(":verifyAuthenticityToken", {
    raise: false,
    ...options,
  });
}

/** @internal */
export interface CsrfRequest {
  method: string;
  isGet(): boolean;
  isHead(): boolean;
  origin?: string | null;
  baseUrl: string;
  path: string;
  requestMethod: string;
  mediaType?: string | null;
  isXhr(): boolean;
  xCsrfToken?: string | null;
  env?: Record<string, unknown>;
  session?: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<unknown>;
    delete(key: string): Promise<unknown>;
    id?(): unknown;
    idWas?(): Promise<unknown>;
  };
  cookieJar(): CookieJar;
}

/** @internal */
export interface CsrfTokenStorage {
  fetch(request: CsrfRequest): Promise<string | null | undefined> | string | null | undefined;
  store(request: CsrfRequest, csrfToken: string): Promise<void> | void;
  reset(request: CsrfRequest): Promise<void> | void;
}

/** @internal */
export interface CsrfController {
  request: CsrfRequest;
  session?: { isEnabled?: () => boolean } | Record<string, unknown> | null;
  params?: object;
  mediaType?: string | null;
  handleUnverifiedRequest: typeof handleUnverifiedRequest;
  unverifiedRequestWarningMessage: typeof unverifiedRequestWarningMessage;
  markForSameOriginVerificationBang: typeof markForSameOriginVerificationBang;
  isMarkedForSameOriginVerification: typeof isMarkedForSameOriginVerification;
  isNonXhrJavascriptResponse: typeof isNonXhrJavascriptResponse;
  isVerifiedRequest: typeof isVerifiedRequest;
  isAnyAuthenticityTokenValid: typeof isAnyAuthenticityTokenValid;
  requestAuthenticityTokens: typeof requestAuthenticityTokens;
  maskedAuthenticityToken: typeof maskedAuthenticityToken;
  isValidAuthenticityToken: typeof isValidAuthenticityToken;
  unmaskToken: typeof unmaskToken;
  maskToken: typeof maskToken;
  compareWithRealToken: typeof compareWithRealToken;
  compareWithGlobalToken: typeof compareWithGlobalToken;
  isValidPerFormCsrfToken: typeof isValidPerFormCsrfToken;
  realCsrfToken: typeof realCsrfToken;
  perFormCsrfToken: typeof perFormCsrfToken;
  globalCsrfToken: typeof globalCsrfToken;
  csrfTokenHmac: typeof csrfTokenHmac;
  xorByteStrings: typeof xorByteStrings;
  formAuthenticityParam: typeof formAuthenticityParam;
  isProtectAgainstForgery: typeof isProtectAgainstForgery;
  isValidRequestOrigin: typeof isValidRequestOrigin;
  normalizeActionPath: typeof normalizeActionPath;
  normalizeRelativeActionPath: typeof normalizeRelativeActionPath;
  generateCsrfToken: typeof generateCsrfToken;
  encodeCsrfToken: typeof encodeCsrfToken;
  decodeCsrfToken: typeof decodeCsrfToken;
  allowForgeryProtection?: boolean;
  forgeryProtectionOriginCheck?: boolean;
  perFormCsrfTokens?: boolean;
  requestForgeryProtectionToken?: string;
  csrfTokenStorageStrategy?: CsrfTokenStorage;
  /** @internal */
  _markedForSameOriginVerification?: boolean | null;
  logger?: { warn(msg: string): void } | null;
  logWarningOnCsrfFailure?: boolean;
  forgeryProtectionStrategy?: new (controller: CsrfController) => ProtectionMethods;
}

const CROSS_ORIGIN_JAVASCRIPT_WARNING =
  "Security warning: an embedded <script> tag on another site requested " +
  "protected JavaScript. If you know what you're doing, go ahead and disable " +
  "forgery protection on this action to permit cross-origin JavaScript embedding.";

const NULL_ORIGIN_MESSAGE =
  "The browser returned a 'null' origin for a request with origin-based " +
  "forgery protection turned on. This usually means you have the 'no-referrer' " +
  "Referrer-Policy header enabled, or that the request came from a site that " +
  "refused to give its origin. This makes it impossible for Trails to verify " +
  "the source of the requests. Likely the best solution is to change your " +
  "referrer policy to something less strict like same-origin or strict-origin. " +
  "If you cannot change the referrer policy, you can disable origin checking " +
  "with the Trails.application.config.action_controller.forgery_protection_origin_check setting.";

/** @internal */
export function isProtectAgainstForgery(this: CsrfController): boolean {
  return (
    rtest(this.allowForgeryProtection) &&
    (!rbObjRespondTo(this.session, "isEnabled") ||
      (this.session as { isEnabled(): boolean }).isEnabled())
  );
}

/** @internal */
export function isValidRequestOrigin(this: CsrfController): boolean {
  if (this.forgeryProtectionOriginCheck) {
    if (this.request.origin === "null") throw new InvalidAuthenticityToken(NULL_ORIGIN_MESSAGE);
    return this.request.origin == null || this.request.origin === this.request.baseUrl;
  } else {
    return true;
  }
}

/** @internal */
export function markForSameOriginVerificationBang(this: CsrfController): boolean {
  const value = this.request.isGet();
  this._markedForSameOriginVerification = value;
  return value;
}

/** @internal */
export function isMarkedForSameOriginVerification(this: CsrfController): boolean {
  return this._markedForSameOriginVerification ?? false;
}

/** @internal */
export function isNonXhrJavascriptResponse(this: CsrfController): boolean {
  return /^(?:text|application)\/javascript/.test(this.mediaType ?? "") && !this.request.isXhr();
}

/** @internal */
export function verifySameOriginRequest(this: CsrfController): void {
  if (this.isMarkedForSameOriginVerification() && this.isNonXhrJavascriptResponse()) {
    if (this.logger && this.logWarningOnCsrfFailure) {
      this.logger.warn(CROSS_ORIGIN_JAVASCRIPT_WARNING);
    }
    throw new InvalidCrossOriginRequest(CROSS_ORIGIN_JAVASCRIPT_WARNING);
  }
}

/** @internal */
export async function verifyAuthenticityToken(this: CsrfController): Promise<void> {
  this.markForSameOriginVerificationBang();

  if (!(await this.isVerifiedRequest())) {
    if (this.logger && this.logWarningOnCsrfFailure)
      this.logger.warn(this.unverifiedRequestWarningMessage());

    await this.handleUnverifiedRequest();
  }
}

/** @internal */
export async function handleUnverifiedRequest(this: CsrfController): Promise<void> {
  const protectionStrategy = new this.forgeryProtectionStrategy!(this);

  if ("warningMessage" in protectionStrategy) {
    (protectionStrategy as Exception).warningMessage = this.unverifiedRequestWarningMessage();
  }

  await protectionStrategy.handleUnverifiedRequest();
}

/** @internal */
export function unverifiedRequestWarningMessage(this: CsrfController): string {
  if (this.isValidRequestOrigin()) {
    return "Can't verify CSRF token authenticity.";
  }
  return `HTTP Origin header (${this.request.origin}) didn't match request.base_url (${this.request.baseUrl})`;
}

/** @internal */
export async function isVerifiedRequest(this: CsrfController): Promise<boolean> {
  return (
    this.request.isGet() ||
    this.request.isHead() ||
    !this.isProtectAgainstForgery() ||
    (this.isValidRequestOrigin() && (await this.isAnyAuthenticityTokenValid()))
  );
}

const CSRF_TOKEN_ENV_KEY = "action_controller.csrf_token";
const GLOBAL_CSRF_TOKEN_IDENTIFIER = "!real_csrf_token";

/** @internal */
export function generateCsrfToken(): string {
  return SecureRandom.urlsafeBase64(RequestForgeryProtection.AUTHENTICITY_TOKEN_LENGTH);
}

/** @internal */
export function encodeCsrfToken(csrfToken: Bytes): string {
  return Base64.urlsafeEncode64(csrfToken, { padding: false });
}

/** @internal */
export function decodeCsrfToken(encodedCsrfToken: string): Bytes {
  return Base64.urlsafeDecode64(encodedCsrfToken);
}

/** @internal */
export function xorByteStrings(s1: Bytes, s2: Bytes): Bytes {
  s2 = Buffer.from(s2);
  const size = s1.length;
  let i = 0;
  while (i < size) {
    if (s2[i] === undefined) throw new TypeError("nil can't be coerced into Integer");
    s2[i] = s1[i] ^ s2[i];
    i += 1;
  }
  return s2;
}

/** @internal */
export async function realCsrfToken(this: CsrfController, _session?: unknown): Promise<Bytes> {
  const csrfToken = (
    CSRF_TOKEN_ENV_KEY in this.request.env!
      ? this.request.env[CSRF_TOKEN_ENV_KEY]
      : (this.request.env![CSRF_TOKEN_ENV_KEY] =
          (await this.csrfTokenStorageStrategy!.fetch(this.request)) ?? this.generateCsrfToken())
  ) as string;
  return this.decodeCsrfToken(csrfToken);
}

/** @internal */
export async function csrfTokenHmac(
  this: CsrfController,
  session: unknown,
  identifier: string,
): Promise<Bytes> {
  return OpenSSL.HMAC.digest(
    OpenSSL.Digest.SHA256.new(),
    await this.realCsrfToken(session),
    identifier,
  );
}

/** @internal */
export function globalCsrfToken(this: CsrfController, session?: unknown): Promise<Bytes> {
  return this.csrfTokenHmac(session, GLOBAL_CSRF_TOKEN_IDENTIFIER);
}

/** @internal */
export function perFormCsrfToken(
  this: CsrfController,
  session: unknown,
  actionPath: string,
  method: string,
): Promise<Bytes> {
  return this.csrfTokenHmac(session, `${actionPath}#${method.toLowerCase()}`);
}

/** @internal */
export function maskToken(this: CsrfController, rawToken: Bytes): string {
  const oneTimePad = SecureRandom.randomBytes(RequestForgeryProtection.AUTHENTICITY_TOKEN_LENGTH);
  const encryptedCsrfToken = this.xorByteStrings(oneTimePad, rawToken);
  const maskedToken = Buffer.concat([oneTimePad, encryptedCsrfToken]);
  return this.encodeCsrfToken(maskedToken);
}

/** @internal */
export function unmaskToken(this: CsrfController, maskedToken: Bytes): Bytes {
  const oneTimePad = maskedToken.subarray(0, RequestForgeryProtection.AUTHENTICITY_TOKEN_LENGTH);
  const encryptedCsrfToken = maskedToken.subarray(
    RequestForgeryProtection.AUTHENTICITY_TOKEN_LENGTH,
  );
  return this.xorByteStrings(oneTimePad, encryptedCsrfToken);
}

/** @internal */
export function formAuthenticityToken(
  this: CsrfController,
  { formOptions = {} }: { formOptions?: { action?: string; method?: string } } = {},
): Promise<string> {
  return this.maskedAuthenticityToken({ formOptions: formOptions });
}

/** @internal */
export async function maskedAuthenticityToken(
  this: CsrfController,
  { formOptions = {} }: { formOptions?: { action?: string; method?: string } } = {},
): Promise<string> {
  const { action, method } = formOptions;
  let rawToken: Bytes;
  if (this.perFormCsrfTokens && action != null && method != null) {
    const actionPath = this.normalizeActionPath(action);
    rawToken = await this.perFormCsrfToken(null, actionPath, method);
  } else {
    rawToken = await this.globalCsrfToken();
  }
  return this.maskToken(rawToken);
}

/** @internal */
export function formAuthenticityParam(this: CsrfController): unknown {
  return hashAref(this.params!, this.requestForgeryProtectionToken!);
}

/** @internal */
export function requestAuthenticityTokens(this: CsrfController): unknown[] {
  return [this.formAuthenticityParam(), this.request.xCsrfToken];
}

/** @internal */
export async function compareWithRealToken(
  this: CsrfController,
  token: Bytes,
  session?: unknown,
): Promise<boolean> {
  return SecurityUtils.fixedLengthSecureCompare(token, await this.realCsrfToken(session));
}

/** @internal */
export async function compareWithGlobalToken(
  this: CsrfController,
  token: Bytes,
  session?: unknown,
): Promise<boolean> {
  return SecurityUtils.fixedLengthSecureCompare(token, await this.globalCsrfToken(session));
}

/** @internal */
export async function isValidPerFormCsrfToken(
  this: CsrfController,
  token: Bytes,
  session?: unknown,
): Promise<boolean> {
  if (rtest(this.perFormCsrfTokens)) {
    const correctToken = await this.perFormCsrfToken(
      session,
      chomp(this.request.path, "/"),
      this.request.requestMethod,
    );

    return SecurityUtils.fixedLengthSecureCompare(token, correctToken);
  } else {
    return false;
  }
}

/** @internal */
export async function isValidAuthenticityToken(
  this: CsrfController,
  session: unknown,
  encodedMaskedToken: unknown,
): Promise<boolean> {
  if (typeof encodedMaskedToken !== "string" || encodedMaskedToken.length === 0) return false;
  let maskedToken: Bytes;
  try {
    maskedToken = this.decodeCsrfToken(encodedMaskedToken);
  } catch (e) {
    if (e instanceof ArgumentError) return false;
    throw e;
  }
  if (maskedToken.length === RequestForgeryProtection.AUTHENTICITY_TOKEN_LENGTH)
    return this.compareWithRealToken(maskedToken);
  if (maskedToken.length === RequestForgeryProtection.AUTHENTICITY_TOKEN_LENGTH * 2) {
    const csrfToken = this.unmaskToken(maskedToken);
    return (
      (await this.compareWithGlobalToken(csrfToken)) ||
      (await this.compareWithRealToken(csrfToken)) ||
      (await this.isValidPerFormCsrfToken(csrfToken))
    );
  }
  return false;
}

/**
 * @internal
 * @missingRailsCall any? — PERMANENT
 */
export async function isAnyAuthenticityTokenValid(this: CsrfController): Promise<boolean> {
  for (const token of this.requestAuthenticityTokens()) {
    if (await this.isValidAuthenticityToken(this.session, token)) return true;
  }
  return false;
}

export type ProtectionMethodName = "nullSession" | "resetSession" | "exception";
type ProtectionMethodCtor = new (controller: Controller) => ProtectionMethods;

/** @internal */
export function protectionMethodClass(
  this: unknown,
  name: ProtectionMethodName | ProtectionMethodCtor,
): ProtectionMethodCtor {
  if (name === "nullSession") {
    return NullSession;
  } else if (name === "resetSession") {
    return ResetSession;
  } else if (name === "exception") {
    return Exception;
  } else if (typeof name === "function") {
    return name;
  } else {
    throw new ArgumentError(
      "Invalid request forgery protection method, use :null_session, :exception, :reset_session, or a custom forgery protection class.",
    );
  }
}

/** @internal */
export function storageStrategy(
  this: { isStorageStrategy: typeof isStorageStrategy },
  name: "session" | "cookie" | CsrfTokenStorage,
): CsrfTokenStorage {
  if (name === "session") {
    return new SessionStore();
  } else if (name === "cookie") {
    return new CookieStore("csrf_token");
  } else {
    if (this.isStorageStrategy(name)) return name;
    throw new ArgumentError(
      "Invalid CSRF token storage strategy, use :session, :cookie, or a custom CSRF token storage class.",
    );
  }
}

/** @internal */
export function isStorageStrategy(this: unknown, object: unknown): object is CsrfTokenStorage {
  return (
    rbObjRespondTo(object, "fetch") &&
    rbObjRespondTo(object, "store") &&
    rbObjRespondTo(object, "reset")
  );
}

/** @internal */
export function normalizeRelativeActionPath(this: CsrfController, relActionPath: string): string {
  const uri = URI.parse(this.request.path ?? "/");
  uri.path = uri.path + `/${relActionPath}`;
  uri.path = uri.path.replace(/\/\.\//g, "/");

  return chomp(uri.path, "/");
}

/** @internal */
export function normalizeActionPath(this: CsrfController, actionPath: string): string {
  const uri = URI.parse(actionPath);

  if (uri.isRelative() && (isBlank(actionPath) || !actionPath.startsWith("/"))) {
    return this.normalizeRelativeActionPath(uri.path!);
  } else {
    return chomp(uri.path!, "/");
  }
}

Object.defineProperty(NullSessionHash, "name", {
  value:
    "ActionController::RequestForgeryProtection::ProtectionMethods::NullSession::NullSessionHash",
});

ActionController.RequestForgeryProtection = RequestForgeryProtection;
