import { Request, Response } from "@blazetrails/rack";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import {
  extend,
  include,
  rbCallSuper,
  included,
  rbClassAllocM,
  rbObjDup,
} from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import {
  TopLevel,
  rbModToS,
  rbObjAsString,
  rbObjInstanceVariables,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { AuthHash } from "./auth-hash.js";
import { KeyStore } from "./key-store.js";
import "./omniauth.js";
import { ClassMethods, type ClassMethodsHost } from "./strategy/class-methods.js";
import { Fetchers, type FetchersHost } from "./strategy/fetchers.js";
import { Hosts, type HostsHost } from "./strategy/hosts.js";
import { Paths, type PathsHost } from "./strategy/paths.js";
import { SignIns, type SignInsHost } from "./strategy/sign-ins.js";
import { TestMode, type TestModeHost } from "./strategy/test-mode.js";

export class NoSessionError extends StandardError {}

export class Options extends KeyStore {}

type Env = Record<string, unknown>;
type HookName =
  | "requestValidationPhase"
  | "beforeRequestPhase"
  | "afterRequestPhase"
  | "beforeCallbackPhase"
  | "beforeOptionsPhase";

/** @noRailsEquivalent PERMANENT */
export interface StrategyHost
  extends FetchersHost, HostsHost, PathsHost, SignInsHost, TestModeHost {
  constructor: ClassMethodsHost;
  app: unknown;
  env: Env;
  options: Options;
  response: unknown;
  /** @internal */
  _request?: Request;
  log(level: string, message: string): unknown;
  callBang(env: Env): Promise<unknown>;
  phaseCall(): Promise<unknown>;
  isOptionsCall(): boolean;
  isOnAuthPath(): boolean;
  mockCallBang(...args: unknown[]): Promise<unknown>;
  warnIfUsingGetOnRequestPath(): void;
  warnIfUsingRequestHost(): void;
  isAllowedHost(): boolean;
  invalidHostBang(): Promise<unknown>;
  optionsCall(): Promise<unknown>;
  requestCall(): Promise<unknown>;
  requestResponse(): Promise<unknown>;
  callbackCall(): Promise<unknown>;
  isOptionsRequest(): boolean;
  requestPhase(): Promise<unknown>;
  callbackPhase(): Promise<unknown>;
  callAppBang(appEnv?: Env): Promise<unknown>;
  authHash(): Promise<AuthHash>;
  recallSignIn(): Promise<Record<string, unknown>>;
  setupPath(): string;
  escapeJavascript(value: unknown): string;
  normalizeRedirectUri(uri: unknown): string;
  isAllowedRedirectUri(uri: unknown): boolean;
  isSafeOrigin(uri: unknown): boolean;
  refererOrigin(): string | null;
  asciiCompatibleUri(uri: unknown): unknown;
  isPassthrough(env: Env): boolean;
  isDispatchByPath(): boolean;
  pathProbe(env: Env): StrategyHost;
}

export const Strategy = {
  get ClassMethods(): typeof ClassMethods {
    return ClassMethods;
  },

  get Fetchers(): typeof Fetchers {
    return Fetchers;
  },

  get Hosts(): typeof Hosts {
    return Hosts;
  },

  get Paths(): typeof Paths {
    return Paths;
  },

  get SignIns(): typeof SignIns {
    return SignIns;
  },

  get TestMode(): typeof TestMode {
    return TestMode;
  },

  [included](base: ClassMethodsHost): void {
    TopLevel.OmniAuth!.strategies().push(base);

    extend(base, ClassMethods);
    base.option("setup", false);
    base.option("skipInfo", false);
    base.option("originParam", "origin");
  },

  app: undefined as unknown,
  env: undefined as Env | undefined,
  options: undefined as Options | undefined,
  response: undefined as unknown,

  inspect(this: StrategyHost): string {
    return `#<${rbModToS(this.constructor as never)}>`;
  },

  log(this: StrategyHost, level: string, message: string): unknown {
    const logger = TopLevel.OmniAuth!.logger() as unknown as Record<string, (m: string) => unknown>;
    return logger[level](`(${this.name()}) ${message}`);
  },

  async call(this: StrategyHost, env: Env): Promise<unknown> {
    if (this.isPassthrough(env)) return await rbProcCall(this.app, env);

    return await rbObjDup(this).callBang(env);
  },

  async callBang(this: StrategyHost, env: Env): Promise<unknown> {
    if (!rtest(env["rack.session"])) {
      const error = new NoSessionError("You must provide a session to use OmniAuth.");
      throw error;
    }

    this.env = env;

    this.warnIfUsingGetOnRequestPath();

    if (this.isOnAuthPath()) env["omniauth.strategy"] = this;

    if (TopLevel.OmniAuth!.config().testMode) return await this.mockCallBang(env);

    const result = await this.phaseCall();
    return rtest(result) ? result : await rbProcCall(this.app, env);
  },

  async phaseCall(this: StrategyHost): Promise<unknown> {
    try {
      if (this.isOptionsCall()) {
        return await this.optionsCall();
      } else if (this.isRequestCall()) {
        return await this.requestCall();
      } else if (this.isOnCallbackPath()) {
        return await this.callbackCall();
      } else if (rbObjRespondTo(this, "otherPhase")) {
        return await (this as unknown as { otherPhase(): unknown }).otherPhase();
      }
      return null;
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      return await this.handlePhaseError(e);
    }
  },

  isOptionsCall(this: StrategyHost): boolean {
    return this.isOnAuthPath() && this.isOptionsRequest();
  },

  isRequestCall(this: StrategyHost): boolean {
    return (
      this.isOnRequestPath() &&
      TopLevel.OmniAuth!.config().allowedRequestMethods.includes(
        this.request().requestMethod.toLowerCase(),
      )
    );
  },

  warnIfUsingGetOnRequestPath(this: StrategyHost): void {
    if (!this.isOnRequestPath()) return;
    if (!TopLevel.OmniAuth!.config().allowedRequestMethods.includes("get")) return;
    if (TopLevel.OmniAuth!.config().silenceGetWarning) return;

    this.log(
      "warn",
      `  You are using GET as an allowed request method for OmniAuth. This may leave
  you open to CSRF attacks. As of v2.0.0, OmniAuth by default allows only POST
  to its own routes. You should review the following resources to guide your
  mitigation:
  https://github.com/omniauth/omniauth/wiki/Resolving-CVE-2015-9284
  https://github.com/omniauth/omniauth/issues/960
  https://nvd.nist.gov/vuln/detail/CVE-2015-9284
  https://github.com/omniauth/omniauth/pull/809

  You can ignore this warning by setting:
  OmniAuth.config.silence_get_warning = true
`,
    );
  },

  async optionsCall(this: StrategyHost): Promise<unknown> {
    await this.runHook("beforeOptionsPhase");
    const verbs = TopLevel.OmniAuth!.config()
      .allowedRequestMethods.map((m) => m.toUpperCase())
      .join(", ");
    return [200, { Allow: verbs }, []];
  },

  async requestCall(this: StrategyHost): Promise<unknown> {
    try {
      await this.setupPhase();
      this.log("debug", "Request phase initiated.");
      this.warnIfUsingRequestHost();
      if (!this.isAllowedHost()) return await this.invalidHostBang();

      await this.runHook("requestValidationPhase");
      await hashAset(this.session(), "omniauth.params", this.omniauthParams());
      await this.runHook("beforeRequestPhase");
      const response = await this.requestResponse();
      await this.runHook("afterRequestPhase");
      return response;
    } catch (e) {
      if (!(e instanceof TopLevel.OmniAuth!.AuthenticityError)) throw e;
      return await this.failBang("authenticity-error", e);
    }
  },

  async requestResponse(this: StrategyHost): Promise<unknown> {
    if (rbObjRespondTo(this.options.form, "call")) {
      this.log("debug", "Rendering form from supplied Rack endpoint.");
      return await rbProcCall(this.options.form, this.env);
    } else if (rtest(this.options.form)) {
      this.log("debug", "Rendering form from underlying application.");
      return await this.callAppBang();
    } else {
      if (rtest(this.options.originParam)) await this.storeOrigin();
      return await this.requestPhase();
    }
  },

  AUTHENTICITY_PARAM: "authenticity_token",

  omniauthParams(this: StrategyHost): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(this.request().params as Record<string, unknown>).filter(
        ([key]) => key !== Strategy.AUTHENTICITY_PARAM,
      ),
    );
  },

  async storeOrigin(this: StrategyHost): Promise<unknown> {
    const origin = (this.request().params as Record<string, unknown>)[
      this.options.originParam as string
    ];
    let referer: string | null;
    if (rtest(origin)) {
      if ((typeof origin === "string" || origin instanceof String) && this.isSafeOrigin(origin)) {
        return await hashAset(this.session(), "omniauth.origin", origin);
      }
    } else if (rtest((referer = this.refererOrigin()))) {
      return await hashAset(this.session(), "omniauth.origin", referer);
    }
    return null;
  },

  async callbackCall(this: StrategyHost): Promise<unknown> {
    await this.setupPhase();
    this.log("debug", "Callback phase initiated.");
    if (!this.isAllowedHost()) return await this.invalidHostBang();

    const signIn = await this.recallSignIn();
    const origin = signIn["origin"] ?? null;
    this.env["omniauth.origin"] = origin !== "" ? origin : null;
    this.env["omniauth.params"] = rtest(signIn["params"]) ? signIn["params"] : {};
    await this.runHook("beforeCallbackPhase");
    return await this.callbackPhase();
  },

  isOptionsRequest(this: StrategyHost): boolean {
    return this.request().requestMethod === "OPTIONS";
  },

  async setupPhase(this: StrategyHost): Promise<unknown> {
    const setup = this.options.get("setup");
    if (rbObjRespondTo(setup, "call")) {
      this.log("debug", "Setup endpoint detected, running now.");
      return await rbProcCall(setup, this.env);
    } else if (rtest(setup)) {
      this.log("debug", "Calling through to underlying application for setup.");
      const setupEnv = { ...this.env, PATH_INFO: this.setupPath(), REQUEST_METHOD: "GET" };
      return await this.callAppBang(setupEnv);
    }
    return null;
  },

  async requestPhase(): Promise<unknown> {
    throw new NotImplementedError();
  },

  async callbackPhase(this: StrategyHost): Promise<unknown> {
    this.env["omniauth.auth"] = await this.authHash();
    return await this.callAppBang();
  },

  async callAppBang(this: StrategyHost, appEnv: Env = this.env): Promise<unknown> {
    try {
      return await rbProcCall(this.app, appEnv);
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      appEnv["omniauth.error.app"] = true;
      throw e;
    }
  },

  session(this: StrategyHost): object {
    return this.env["rack.session"] as object;
  },

  request(this: StrategyHost): Request {
    return (this._request ??= new Request(this.env));
  },

  name(this: StrategyHost): string {
    return this.options.fetch("name") as string;
  },

  async redirect(this: StrategyHost, uri: unknown): Promise<unknown> {
    uri = this.asciiCompatibleUri(uri);
    const r = new Response();
    r.setHeader("content-type", "text/html");

    if (rtest(this.options.get("iframe")) && this.isAllowedRedirectUri(uri)) {
      r.write(
        `<script type='text/javascript' charset='utf-8'>top.location.href = '${this.escapeJavascript(uri)}';</script>`,
      );
    } else {
      r.write(
        `Redirecting to ${CGI.escapeHTML(uri instanceof Uint8Array ? new TextDecoder().decode(uri) : rbObjAsString(uri))}...`,
      );
      r.redirect(uri as string);
    }

    return r.finish();
  },

  userInfo(): Record<string, unknown> {
    return {};
  },

  async failBang(
    this: StrategyHost,
    messageKey: string,
    exception: unknown = null,
  ): Promise<unknown> {
    this.env["omniauth.error"] = exception;
    this.env["omniauth.error.type"] = messageKey;
    this.env["omniauth.error.strategy"] = this;

    if (rtest(exception)) {
      const e = exception as Error;
      this.log(
        "error",
        `Authentication failure! ${messageKey}: ${rbModToS(e.constructor as never)}, ${e.message}`,
      );
    } else {
      this.log("error", `Authentication failure! ${messageKey} encountered.`);
    }

    return await rbProcCall(TopLevel.OmniAuth!.config().onFailure(), this.env);
  },

  get Options(): typeof Options {
    return Options;
  },

  /* eslint-disable no-control-regex */
  /** @internal */
  JAVASCRIPT_UNSAFE: /[\x00-\x1f"&'<>\\\u2028\u2029]/g,
  /* eslint-enable no-control-regex */

  /** @internal */
  escapeJavascript(value: unknown): string {
    const string =
      value instanceof Uint8Array ? new TextDecoder().decode(value) : rbObjAsString(value);
    return string.replace(
      Strategy.JAVASCRIPT_UNSAFE,
      (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
  },

  /* eslint-disable no-control-regex */
  /** @internal */
  NEEDS_NORMALIZING: /[\t\r\n]|^[\x00-\x20]/,
  /* eslint-enable no-control-regex */

  /** @internal */
  DANGEROUS_SCHEME: /^(?:javascript|vbscript|data):/i,

  /** @internal */
  ANY_SCHEME: /^[a-z][a-z0-9+.-]*:/i,

  /** @internal */
  WEB_SCHEME: /^https?:/i,

  /** @internal */
  normalizeRedirectUri(uri: unknown): string {
    const string = uri instanceof Uint8Array ? new TextDecoder().decode(uri) : rbObjAsString(uri);
    if (!Strategy.NEEDS_NORMALIZING.test(string)) return string;

    // eslint-disable-next-line no-control-regex
    return string.replace(/[\t\r\n]/g, "").replace(/^[\x00-\x20]+/, "");
  },

  /** @internal */
  isAllowedRedirectUri(this: StrategyHost, uri: unknown): boolean {
    uri = this.normalizeRedirectUri(uri);
    return !Strategy.ANY_SCHEME.test(uri as string) || Strategy.WEB_SCHEME.test(uri as string);
  },

  /** @internal */
  isSafeOrigin(this: StrategyHost, uri: unknown): boolean {
    return !Strategy.DANGEROUS_SCHEME.test(this.normalizeRedirectUri(uri));
  },

  /** @internal */
  refererOrigin(this: StrategyHost): string | null {
    const raw = this.env["HTTP_REFERER"] as string | Uint8Array | null | undefined;
    if (raw == null) return null;

    const referer = raw instanceof Uint8Array ? new TextDecoder().decode(raw) : raw;

    return !referer.endsWith(this.requestPath()) && this.isSafeOrigin(referer) ? referer : null;
  },

  /** @internal */
  asciiCompatibleUri(uri: unknown): unknown {
    return uri;
  },

  /** @internal */
  async handlePhaseError(this: StrategyHost, error: unknown): Promise<unknown> {
    if (rtest(hashDelete(this.env, "omniauth.error.app"))) throw error;

    return await this.failBang((error as Error).message, error);
  },

  /** @internal */
  async runHook(this: StrategyHost, name: HookName): Promise<unknown> {
    const hook = TopLevel.OmniAuth!.config()[name]();
    if (!rtest(hook)) return null;

    return await rbProcCall(hook, this.env);
  },

  /** @internal */
  initializeCopy(this: StrategyHost, ...args: unknown[]): void {
    rbCallSuper(this, Strategy.initializeCopy, ...args);
    this.options = this.options.dup();
  },

  /** @internal */
  isPassthrough(this: StrategyHost, env: Env): boolean {
    if (!(rtest(env["rack.session"]) && this.isDispatchByPath())) return false;
    if (this.pathProbe(env).isOnAuthPath()) return false;

    return true;
  },

  /** @internal */
  isDispatchByPath(this: StrategyHost): boolean {
    return (
      (this.constructor as unknown as { isDefaultDispatch(): boolean }).isDefaultDispatch() &&
      !TopLevel.OmniAuth!.config().testMode &&
      !rbObjRespondTo(this, "otherPhase") &&
      !rbObjRespondTo(this.options.get("requestPath"), "call") &&
      !rbObjRespondTo(this.options.get("callbackPath"), "call")
    );
  },

  /** @internal */
  pathProbe(this: StrategyHost, env: Env): StrategyHost {
    const probe = rbClassAllocM(this.constructor as unknown as new () => StrategyHost);
    rbObjInstanceVariables(this).forEach((ivar) => {
      rbObjIvarSet(probe, ivar, rbObjIvarGet(this, ivar));
    });
    rbObjIvarSet(probe, "@env", env);
    return probe;
  },
};

include(Strategy, Fetchers);
include(Strategy, Hosts);
include(Strategy, Paths);
include(Strategy, SignIns);
include(Strategy, TestMode);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => NoSessionError, null, "OmniAuth::NoSessionError"],
  [() => Strategy, null, "OmniAuth::Strategy"],
  [() => Options, null, "OmniAuth::Strategy::Options"],
]);
