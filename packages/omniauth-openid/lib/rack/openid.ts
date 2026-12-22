import openid from "openid";
import {
  Rack,
  Request,
  Utils,
  type RackApp,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { getAsyncContext } from "@blazetrails/ruby-compat/async-context-adapter";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { rbNilCheck } from "@blazetrails/ruby-compat/no-method-error";
import { rbInspect, rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import type { SimpleAuth } from "./openid/simple-auth.js";

/** @noRailsEquivalent PERMANENT */
export interface Store {
  saveAssociation(
    provider: unknown,
    type: string,
    handle: string,
    secret: string,
    expiryTimeInSeconds: number,
  ): void | Promise<void>;
  loadAssociation(handle: string): unknown | Promise<unknown>;
  removeAssociation(handle: string): boolean;
}

/** @noRailsEquivalent PERMANENT */
export class Memory implements Store {
  /** @internal */
  associations = new Map<string, unknown>();

  saveAssociation(
    provider: unknown,
    type: string,
    handle: string,
    secret: string,
    expiryTimeInSeconds: number,
  ): void {
    this.associations.set(handle, {
      provider,
      type,
      secret,
      expiresAt: Date.now() + expiryTimeInSeconds * 1000,
    });
  }

  loadAssociation(handle: string): unknown {
    const association = this.associations.get(handle) as
      | { provider: unknown; type: string; secret: string; expiresAt: number }
      | undefined;
    if (association === undefined) return null;
    if (association.expiresAt <= Date.now()) {
      this.associations.delete(handle);
      return null;
    }
    return { provider: association.provider, type: association.type, secret: association.secret };
  }

  removeAssociation(handle: string): boolean {
    return this.associations.delete(handle);
  }
}

type Callback = (error: unknown, value?: unknown) => void;
type Hooks = {
  saveAssociation(...args: [unknown, string, string, string, number, Callback]): void;
  loadAssociation(handle: string, callback: Callback): void;
  removeAssociation(handle: string): boolean;
};

/** @noRailsEquivalent PERMANENT */
const currentStore = getAsyncContext().create<Store>();
/** @noRailsEquivalent PERMANENT */
const npmHooks = openid as unknown as Hooks;
/** @noRailsEquivalent PERMANENT */
const { saveAssociation, loadAssociation, removeAssociation } = npmHooks;

/** @noRailsEquivalent PERMANENT */
npmHooks.saveAssociation = (provider, type, handle, secret, expiry, callback) => {
  const store = currentStore.getStore();
  if (store === undefined) return saveAssociation(provider, type, handle, secret, expiry, callback);
  Promise.resolve(store.saveAssociation(provider, type, handle, secret, expiry)).then(
    () => callback(null),
    (error: unknown) => callback(error),
  );
};
/** @noRailsEquivalent PERMANENT */
npmHooks.loadAssociation = (handle, callback) => {
  const store = currentStore.getStore();
  if (store === undefined) return loadAssociation(handle, callback);
  Promise.resolve(store.loadAssociation(handle)).then(
    (association) => callback(null, association),
    (error: unknown) => callback(error),
  );
};
/** @noRailsEquivalent PERMANENT */
npmHooks.removeAssociation = (handle) => {
  const store = currentStore.getStore();
  return store === undefined ? removeAssociation(handle) : store.removeAssociation(handle);
};

function isTimeout(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "ECONNABORTED" || code === "ETIMEDOUT";
}

/** @noRailsEquivalent PERMANENT */
export abstract class Response {
  static STATUS: string;
  /** @noRailsEquivalent PERMANENT */
  endpoint: { claimedId: string | null; displayIdentifier: string | null } | null = null;

  /** @noRailsEquivalent PERMANENT */
  get status(): string {
    return (this.constructor as typeof Response).STATUS;
  }

  /** @noRailsEquivalent PERMANENT */
  get identityUrl(): string | null {
    return this.endpoint ? this.endpoint.claimedId : null;
  }

  /** @noRailsEquivalent PERMANENT */
  get displayIdentifier(): string | null {
    return this.endpoint ? this.endpoint.displayIdentifier : null;
  }
}

const OPENID2_NS = "http://specs.openid.net/auth/2.0";
const SREG_NS_URIS = ["http://openid.net/extensions/sreg/1.1", "http://openid.net/sreg/1.0"];
const AX_NS_URI = "http://openid.net/srv/ax/1.0";
const NS_ALIASES: Record<string, string> = { [SREG_NS_URIS[0]]: "sreg", [AX_NS_URI]: "ax" };

/** @noRailsEquivalent PERMANENT */
export class SuccessResponse extends Response {
  static override STATUS = "success";
  /** @noRailsEquivalent PERMANENT */
  message: Record<string, unknown>;

  constructor(claimedIdentifier: string | null, message: Record<string, unknown>) {
    super();
    this.endpoint = {
      claimedId: claimedIdentifier,
      displayIdentifier: claimedIdentifier?.replace(/#[^]*$/, "") ?? null,
    };
    this.message = message;
  }

  /** @noRailsEquivalent PERMANENT */
  getAlias(nsUri: string): string | null {
    const prefix = "openid.ns.";
    for (const [key, value] of Object.entries(this.message)) {
      if (key.startsWith(prefix) && value === nsUri) return key.slice(prefix.length);
    }
    const nsAlias = Object.hasOwn(NS_ALIASES, nsUri) ? NS_ALIASES[nsUri] : null;
    return nsAlias != null &&
      this.message["openid.ns"] !== OPENID2_NS &&
      this.message[`${prefix}${nsAlias}`] == null
      ? nsAlias
      : null;
  }

  /** @noRailsEquivalent PERMANENT */
  getSignedNs(nsUri: string): Record<string, string> | null {
    const nsAlias = this.getAlias(nsUri);
    if (nsAlias == null) return {};
    const signedFields = String(this.message["openid.signed"] ?? "").split(",");
    const prefix = `openid.${nsAlias}.`;
    const msgArgs: [string, string][] = [];
    for (const [key, value] of Object.entries(this.message)) {
      if (!key.startsWith(prefix)) continue;
      if (!signedFields.includes(key.slice("openid.".length))) return null;
      msgArgs.push([key.slice(prefix.length), String(value)]);
    }
    return Object.fromEntries(msgArgs);
  }
}

/** @noRailsEquivalent PERMANENT */
export class NamespaceError extends ArgumentError {}

/** @noRailsEquivalent PERMANENT */
export class AXError extends ArgumentError {}

/** @noRailsEquivalent PERMANENT */
export class SRegResponse {
  /** @noRailsEquivalent PERMANENT */
  data: Record<string, string>;

  constructor(data: Record<string, string>) {
    this.data = data;
  }

  /** @noRailsEquivalent PERMANENT */
  static fromSuccessResponse(successResponse: SuccessResponse): SRegResponse | null {
    const nsUri = SREG_NS_URIS.find((ns) => successResponse.getAlias(ns) != null);
    if (nsUri == null && successResponse.message["openid.ns.sreg"] != null) {
      throw new NamespaceError("OpenID::SReg::NamespaceError");
    }
    const args = successResponse.getSignedNs(nsUri ?? SREG_NS_URIS[0]);
    return args == null ? null : new SRegResponse(args);
  }

  /** @noRailsEquivalent PERMANENT */
  get(fieldName: string): string | null {
    return Object.hasOwn(this.data, fieldName) ? this.data[fieldName] : null;
  }
}

/** @noRailsEquivalent PERMANENT */
export class FetchResponse {
  /** @noRailsEquivalent PERMANENT */
  data = new Map<string, string[]>();

  /** @noRailsEquivalent PERMANENT */
  static fromSuccessResponse(successResponse: SuccessResponse): FetchResponse | null {
    const axArgs = successResponse.getSignedNs(AX_NS_URI);
    if (axArgs?.["mode"] !== "fetch_response") return null;
    const args = new Map(Object.entries(axArgs));
    const aliases = new Map<string, string>();
    for (const [k, typeUri] of args) {
      if (!k.startsWith("type.")) continue;
      const name = k.slice("type.".length);
      if (/[,.]/.test(name)) return null;
      if (aliases.has(typeUri)) {
        throw new IndexError(
          `Cannot map ${typeUri} to alias ${name}. It is already mapped to alias ${aliases.get(typeUri)}`,
        );
      }
      aliases.set(typeUri, name);
    }

    const obj = new FetchResponse();
    const fetchValue = (key: string): string => {
      const value = args.get(key);
      if (value == null) throw new IndexError(`Missing ${key} in FetchResponse`);
      return value;
    };
    for (const [typeUri, name] of aliases) {
      const countS = args.get(`count.${name}`);
      const values: string[] = [];
      if (countS == null) {
        const value = fetchValue(`value.${name}`);
        if (value !== "") values.push(value);
      } else {
        const count = Number.parseInt(countS, 10) || 0;
        for (let i = 1; i <= count; i++) values.push(fetchValue(`value.${name}.${i}`));
      }
      obj.data.set(typeUri, values);
    }
    return obj;
  }

  /** @noRailsEquivalent PERMANENT */
  getSingle(typeUri: string): string | null {
    const values = this.data.get(typeUri) ?? [];
    if (values.length > 1) {
      throw new AXError(`More than one value present for ${rbInspect(typeUri)}`);
    }
    return values[0] ?? null;
  }
}

/** @noRailsEquivalent PERMANENT */
export class FailureResponse extends Response {
  static override STATUS = "failure";
  /** @noRailsEquivalent PERMANENT */
  message: string;

  constructor(message: string) {
    super();
    this.message = message;
  }
}

/** @noRailsEquivalent PERMANENT */
export class CancelResponse extends Response {
  static override STATUS = "cancel";
}

/** @noRailsEquivalent PERMANENT */
export class SetupNeededResponse extends Response {
  static override STATUS = "setup_needed";
  /** @noRailsEquivalent PERMANENT */
  setupUrl: string | null;

  constructor(setupUrl: string | null) {
    super();
    this.setupUrl = setupUrl;
  }
}

/** @noRailsEquivalent PERMANENT */
export class CheckIDRequest {
  /** @noRailsEquivalent PERMANENT */
  identifier: string;
  /** @noRailsEquivalent PERMANENT */
  store: Store;
  /** @noRailsEquivalent PERMANENT */
  returnToArgs: Record<string, string> = {};
  /** @noRailsEquivalent PERMANENT */
  extensions: unknown[] = [];

  constructor(identifier: string, store: Store) {
    this.identifier = identifier;
    this.store = store;
  }

  /** @noRailsEquivalent PERMANENT */
  addExtension(extensionRequest: unknown): void {
    this.extensions.push(extensionRequest);
  }

  /** @noRailsEquivalent PERMANENT */
  redirectUrl(realm: string, returnTo: string | null = null, immediate = false): Promise<string> {
    const query = Utils.buildQuery(this.returnToArgs);
    const url =
      returnTo != null && query !== ""
        ? `${returnTo}${returnTo.includes("?") ? "&" : "?"}${query}`
        : returnTo;
    const rp = new openid.RelyingParty(url!, realm, false, false, this.extensions);
    return currentStore.run(
      this.store,
      () =>
        new Promise((resolve, reject) =>
          rp.authenticate(this.identifier, immediate, (error, authUrl) => {
            if (isTimeout(error)) return reject(new Timeout.Error(String(error)));
            if (error != null || authUrl == null)
              return reject(new OpenIDError(error?.message ?? ""));
            const [serverUrl, query] = authUrl.split("?");
            const args = [...new URLSearchParams(query)];
            const message = args.splice(args.findIndex(([key]) => key === "openid.mode"));
            message.sort(([a], [b]) => (a < b ? -1 : 1));
            const a = [...args, ...message].map(
              ([key, val]) => `${CGI.escape(key)}=${CGI.escape(val)}`,
            );
            resolve(`${serverUrl}?${a.join("&")}`);
          }),
        ),
    );
  }
}

/** @noRailsEquivalent PERMANENT */
export class OpenIDError extends Error {}

/** @noRailsEquivalent PERMANENT */
export class Consumer {
  /** @noRailsEquivalent PERMANENT */
  session: Record<string, unknown>;
  /** @noRailsEquivalent PERMANENT */
  store: Store;

  constructor(session: Record<string, unknown>, store: Store) {
    this.session = session;
    this.store = store;
  }

  /** @noRailsEquivalent PERMANENT */
  begin(userUrl: string): CheckIDRequest {
    return new CheckIDRequest(userUrl, this.store);
  }

  /** @noRailsEquivalent PERMANENT */
  complete(query: Record<string, string>, currentUrl: string): Promise<Response> {
    if (query["openid.mode"] === "cancel") return Promise.resolve(new CancelResponse());
    if (query["openid.mode"] === "setup_needed" || query["openid.user_setup_url"] != null)
      return Promise.resolve(new SetupNeededResponse(query["openid.user_setup_url"] ?? null));
    const url = new URL(currentUrl);
    url.search = Utils.buildQuery(query);
    const rp = new openid.RelyingParty(currentUrl, null, false, false, []);
    return currentStore.run(
      this.store,
      () =>
        new Promise((resolve, reject) =>
          rp.verifyAssertion(url.toString(), (error, result) => {
            if (isTimeout(error)) return reject(new Timeout.Error(String(error)));
            if (error != null || result?.authenticated !== true)
              return resolve(new FailureResponse(error?.message ?? "authentication failed"));
            resolve(new SuccessResponse(result.claimedIdentifier ?? null, query));
          }),
        ),
    );
  }
}

class TimeoutResponse extends Response {
  static override STATUS = "failure";
}

class MissingResponse extends Response {
  static override STATUS = "missing";
}

export class OpenID {
  static TimeoutResponse = TimeoutResponse;
  static MissingResponse = MissingResponse;
  declare static SimpleAuth: typeof SimpleAuth;
  static HTTP_METHODS = ["GET", "HEAD", "PUT", "POST", "DELETE", "OPTIONS"];
  static RESPONSE = "rack.openid.response";
  static AUTHENTICATE_HEADER = "WWW-Authenticate";
  static AUTHENTICATE_REGEXP = /^OpenID/m;
  static URL_FIELD_SELECTOR = (field: unknown): boolean => /^https?:\/\//m.test(String(field));

  static buildHeader(params: Record<string, unknown> = {}): string {
    return (
      "OpenID " +
      Object.entries(params)
        .map(([key, value]) => {
          if (Array.isArray(value)) {
            return `${key}="${value.join(",")}"`;
          } else {
            return `${key}="${rbObjAsString(value)}"`;
          }
        })
        .join(", ")
    );
  }

  static parseHeader(str: string): Record<string, string | string[] | null> {
    const params: Record<string, string | string[] | null> = {};
    if (OpenID.AUTHENTICATE_REGEXP.test(str)) {
      str = str.replace(new RegExp(`${OpenID.AUTHENTICATE_REGEXP.source}\\s+`, "gm"), "");
      for (const pair of str.split(", ")) {
        const [key, ...rest] = pair.split("=");
        let value = rest.join("=");
        const unquoted = value.replace(/^"/gm, "");
        value = rbNilCheck(unquoted === value ? null : unquoted, "gsub!").replace(/"$/gm, "");
        const values = value.split(",");
        while (values.length > 0 && values.at(-1) === "") values.pop();
        params[key] = values.length > 1 ? values : (values[0] ?? null);
      }
    }
    return params;
  }

  /** @internal */
  _app: RackApp;
  /** @internal */
  _store: Store;

  constructor(app: RackApp, store: Store | null = null) {
    this._app = app;
    this._store = store ?? this.defaultStore();
  }

  /** @missingRailsArgs sanitize_params! — PERMANENT */
  async call(env: RackEnv): Promise<RackResponse> {
    const req = new Request(env);

    this.sanitizeParamsBang(req.GET);
    this.sanitizeParamsBang(req.POST);

    if (req.params["openid.mode"] != null) {
      await this.completeAuthentication(env);
    }

    const [status, headers, body] = (await rbProcCall(this._app, env)) as RackResponse;

    const qs = (headers as Record<string, unknown>)[OpenID.AUTHENTICATE_HEADER] as
      | string
      | undefined;
    if (
      Number.parseInt(String(status), 10) === 401 &&
      qs != null &&
      OpenID.AUTHENTICATE_REGEXP.test(qs)
    ) {
      return this.beginAuthentication(env, qs);
    } else {
      return [status, headers, body];
    }
  }

  /** @internal */
  sanitizeParamsBang(params: Record<string, unknown>): void {
    for (const param of ["openid.sig", "openid.response_nonce"]) {
      const value = params[param];
      if (value != null && value !== false) params[param] = String(value).replaceAll(" ", "+");
    }
  }

  /** @internal */
  async beginAuthentication(env: RackEnv, qs: string): Promise<RackResponse> {
    const req = new Request(env);
    const params = OpenID.parseHeader(qs);
    const session = env["rack.session"] as Record<string, unknown> | null | undefined;

    if (!session) {
      throw new RuntimeError("Rack::OpenID requires a session");
    }

    const consumer = new Consumer(session, this._store);
    const identifier = (params["identifier"] ?? params["identity"]) as string;

    try {
      const oidreq = consumer.begin(identifier);
      this.addSimpleRegistrationFields(oidreq, params);
      this.addAttributeExchangeFields(oidreq, params);
      this.addOauthFields(oidreq, params);
      this.addPapeFields(oidreq, params);

      const url = await this.openIdRedirectUrl(req, oidreq, params);
      return this.redirectTo(url);
    } catch (e) {
      if (!(e instanceof OpenIDError || e instanceof Timeout.Error)) throw e;
      env[OpenID.RESPONSE] = new MissingResponse();
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }

  /** @internal */
  async completeAuthentication(env: RackEnv): Promise<void> {
    const req = new Request(env);
    const session = env["rack.session"] as Record<string, unknown> | null | undefined;

    if (!session) {
      throw new RuntimeError("Rack::OpenID requires a session");
    }

    const oidresp = await this.timeoutProtectionFromIdentityServer(() => {
      const consumer = new Consumer(session, this._store);
      return consumer.complete(this.flattenParams(req.params), req.url);
    });

    env[OpenID.RESPONSE] = oidresp;

    const method = req.GET["_method"] as string | undefined;
    this.overrideRequestMethod(env, method);

    this.sanitizeQueryString(env);
  }

  /** @internal */
  flattenParams(params: Record<string, unknown>): Record<string, string> {
    return Utils.parseQuery(Utils.buildNestedQuery(params)) as Record<string, string>;
  }

  /** @internal */
  overrideRequestMethod(env: RackEnv, method: string | null | undefined): void {
    if (method == null) return;
    method = method.toUpperCase();
    if (OpenID.HTTP_METHODS.includes(method)) {
      env["REQUEST_METHOD"] = method;
    }
  }

  /** @internal */
  sanitizeQueryString(env: RackEnv): void {
    const queryHash = env["rack.request.query_hash"] as Record<string, unknown>;
    delete queryHash["_method"];
    for (const key of Object.keys(queryHash)) {
      if (/^openid\./m.test(key)) delete queryHash[key];
    }

    env["QUERY_STRING"] = env["rack.request.query_string"] = Utils.buildQuery(
      env["rack.request.query_hash"] as Record<string, string>,
    );

    const qs = env["QUERY_STRING"] as string;
    let requestUri = (env["PATH_INFO"] as string | undefined) ?? "";
    if (qs !== "") requestUri += "?" + qs;
    env["REQUEST_URI"] = requestUri;
  }

  /** @internal */
  schemeWithHostAndPort(req: Request, host: string | null = null): string {
    let url = req.scheme + "://";
    url += host ?? req.host;

    const [scheme, port] = [req.scheme, Number(req.port)];
    if ((scheme === "https" && port !== 443) || (scheme === "http" && port !== 80)) {
      url += `:${port}`;
    }

    return url;
  }

  /** @internal */
  realm(req: Request, domain: string | null = null): string {
    if (domain != null) {
      return this.schemeWithHostAndPort(req, domain);
    } else {
      return this.schemeWithHostAndPort(req);
    }
  }

  /** @internal */
  requestUrl(req: Request): string {
    let url = this.schemeWithHostAndPort(req);
    url += req.scriptName;
    url += req.pathInfo;
    if (String(req.queryString ?? "").length > 0) url += `?${req.queryString}`;
    return url;
  }

  /** @internal */
  redirectTo(url: string): RackResponse {
    return [303, { "Content-Type": "text/html", Location: url }, []];
  }

  /** @internal */
  openIdRedirectUrl(
    req: Request,
    oidreq: CheckIDRequest,
    options: Record<string, unknown>,
  ): Promise<string> {
    const trustRoot = options["trust_root"] as string | undefined;
    let returnTo = options["return_to"] as string | undefined;
    let method = options["method"] as string | undefined;
    const immediate = options["immediate"] === "true";

    const realm = this.realm(req, (options["realm_domain"] as string | undefined) ?? null);
    const requestUrl = this.requestUrl(req);

    if (returnTo != null) {
      method ??= "get";
    } else {
      returnTo = requestUrl;
      method ??= req.requestMethod;
    }

    method = String(method).toLowerCase();
    if (method !== "get") oidreq.returnToArgs["_method"] = method;
    return oidreq.redirectUrl(trustRoot ?? realm, returnTo ?? requestUrl, immediate);
  }

  /**
   * @internal
   * @missingRailsArgs new — PERMANENT
   */
  addSimpleRegistrationFields(oidreq: CheckIDRequest, fields: Record<string, unknown>): void {
    const sregreq: Record<string, string> = {};

    const required = [fields["required"] ?? []].flat().filter((f) => !OpenID.URL_FIELD_SELECTOR(f));
    if (required.length > 0) for (const f of required) sregreq[String(f)] = "required";

    const optional = [fields["optional"] ?? []].flat().filter((f) => !OpenID.URL_FIELD_SELECTOR(f));
    if (optional.length > 0) for (const f of optional) sregreq[String(f)] = "optional";

    const policyUrl = fields["policy_url"];
    if (policyUrl != null && policyUrl !== false) sregreq["policy_url"] = String(policyUrl);

    oidreq.addExtension(new openid.SimpleRegistration(sregreq));
  }

  /**
   * @internal
   * @missingRailsArgs new — PERMANENT
   */
  addAttributeExchangeFields(oidreq: CheckIDRequest, fields: Record<string, unknown>): void {
    const axreq: Record<string, string> = {};

    const required = [fields["required"] ?? []].flat().filter(OpenID.URL_FIELD_SELECTOR);
    const optional = [fields["optional"] ?? []].flat().filter(OpenID.URL_FIELD_SELECTOR);

    if (required.length > 0 || optional.length > 0) {
      for (const field of required) {
        axreq[String(field)] = "required";
      }

      for (const field of optional) {
        axreq[String(field)] = "optional";
      }

      oidreq.addExtension(new openid.AttributeExchange(axreq));
    }
  }

  /**
   * @internal
   * @missingRailsArgs new — PERMANENT
   */
  addOauthFields(oidreq: CheckIDRequest, fields: Record<string, unknown>): void {
    let consumer: unknown;
    let scope: unknown;
    if (
      (consumer = fields["oauth[consumer]"]) != null &&
      consumer !== false &&
      (scope = fields["oauth[scope]"]) != null &&
      scope !== false
    ) {
      const oauthreq = new openid.OAuthHybrid({
        consumerKey: consumer,
        scope: [scope].flat().join(" "),
      });
      oidreq.addExtension(oauthreq);
    }
  }

  /** @internal */
  addPapeFields(oidreq: CheckIDRequest, fields: Record<string, unknown>): void {
    let preferredAuthPolicies = fields["pape[preferred_auth_policies]"] as
      | string
      | string[]
      | undefined;
    const maxAuthAge = fields["pape[max_auth_age]"];
    if (preferredAuthPolicies != null || (maxAuthAge != null && maxAuthAge !== false)) {
      if (typeof preferredAuthPolicies === "string")
        preferredAuthPolicies = preferredAuthPolicies
          .split(/\s+/)
          .filter((policy) => policy !== "");
      const papeRequest = new openid.PAPE({
        preferred_auth_policies: (preferredAuthPolicies ?? []).join(" "),
        ...(maxAuthAge != null ? { max_auth_age: maxAuthAge } : {}),
      });
      oidreq.addExtension(papeRequest);
    }
  }

  /** @internal */
  defaultStore(): Store {
    return new Memory();
  }

  /** @internal */
  async timeoutProtectionFromIdentityServer(block: () => Promise<Response>): Promise<Response> {
    try {
      return await block();
    } catch (e) {
      if (!(e instanceof Timeout.Error)) throw e;
      return new TimeoutResponse();
    }
  }
}

Rack.OpenID = OpenID;

declare module "openid" {
  export class SimpleRegistration {
    constructor(options: Record<string, string>);
  }
  export class AttributeExchange {
    constructor(options: Record<string, string>);
  }
  export class OAuthHybrid {
    constructor(options: Record<string, unknown>);
  }
  export class PAPE {
    constructor(options: Record<string, unknown>);
  }
}

declare module "@blazetrails/rack" {
  interface RackNamespace {
    OpenID?: typeof OpenID;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OpenID, null, "Rack::OpenID"]]);
