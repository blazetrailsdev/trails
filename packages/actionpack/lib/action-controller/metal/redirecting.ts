import { ActionController } from "../../namespaces.js";
import { Permissions } from "../../action-dispatch/middleware/host-authorization.js";
import { Response } from "../../action-dispatch/http/response.js";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { type StatusSymbol } from "@blazetrails/rack";
import type { ToModel } from "../../action-dispatch/routing/polymorphic-routes.js";
import type { UrlForHashOptions } from "../../action-dispatch/routing/url-for.js";
import { DoubleRenderError } from "../../abstract-controller/rendering.js";
import { ActionControllerError } from "./exceptions.js";
import type { Parameters } from "./strong-parameters.js";
import type { RedirectToResponseOptionsAndFlash } from "./flash.js";
import {
  Concern,
  Notifications,
  classAttribute,
  extend,
  include,
  isPresent,
  mattrAccessor,
  presence,
  truncate,
  type Logger as ActiveSupportLogger,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFCaller } from "@blazetrails/ruby-compat/backtrace-location";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { stringDelete } from "@blazetrails/ruby-compat/string/delete";
import { rbCheckStringType } from "@blazetrails/ruby-compat/string/support";
import { Error as URIError, kernelURI } from "@blazetrails/ruby-compat/uri/common";
import { Logger } from "../../abstract-controller/logger.js";
import { UrlFor } from "./url-for.js";

export class UnsafeRedirectError extends StandardError {}

export class OpenRedirectError extends UnsafeRedirectError {
  constructor(location: unknown) {
    super(
      `Unsafe redirect to ${rbInspect(truncate(rbObjAsString(location), 100))}, pass allow_other_host: true to redirect anyway.`,
    );
  }
}

export class PathRelativeRedirectError extends UnsafeRedirectError {
  constructor(url: string) {
    super(`Path relative URL redirect detected: ${rbInspect(url)}`);
  }
}

// eslint-disable-next-line no-control-regex -- mirrors Rails' ILLEGAL_HEADER_VALUE_REGEX
const ILLEGAL_HEADER_VALUE_REGEX = /[\x00-\x08\x0A-\x1F]/;
const SCHEME_OR_PROTOCOL_RELATIVE_RE = /^([a-z][a-z\d\-+.]*:|\/\/).*/i;

export type RedirectToOptions<T = unknown> =
  | string
  | symbol
  | ToModel
  | unknown[]
  | UrlForHashOptions
  | Parameters
  | { call(this: T, controller: T): RedirectToOptions<T> }["call"]
  | null;

export interface RedirectToResponseOptions {
  status?: StatusSymbol | `:${StatusSymbol}` | number;
  allowOtherHost?: boolean;
}

export interface RedirectingHost {
  request: { referer?: string | null; host: string; protocol: string; hostWithPort(): string };
  redirectTo(
    options: RedirectToOptions,
    responseOptionsAndFlash?: RedirectToResponseOptionsAndFlash<string>,
  ): number | Promise<number>;
  urlFor(options: unknown): string;
}

interface RedirectingClassHost {
  _allowedRedirectHosts: string[] | null;
  allowedRedirectHostsPermissions: Permissions | null;
}

export type ActionOnRedirect = ":log" | ":notify" | ":raise";

interface PrivateHost extends RedirectingHost {
  constructor: RedirectingClassHost;
  raiseOnOpenRedirects?: boolean;
  actionOnOpenRedirect: ActionOnRedirect;
  actionOnPathRelativeRedirect: ActionOnRedirect;
  logger: ActiveSupportLogger | null;
  _handlePathRelativeRedirect: OmitThisParameter<typeof _handlePathRelativeRedirect>;
  redirectBackOrTo: OmitThisParameter<typeof redirectBackOrTo>;
  _computeRedirectToLocation: OmitThisParameter<typeof _computeRedirectToLocation>;
  _allowOtherHost: OmitThisParameter<typeof _allowOtherHost>;
  _extractRedirectToStatus: OmitThisParameter<typeof _extractRedirectToStatus>;
  _enforceOpenRedirectProtection: OmitThisParameter<typeof _enforceOpenRedirectProtection>;
  _urlHostAllowed: OmitThisParameter<typeof _urlHostAllowed>;
  _ensureUrlIsHttpHeaderSafe: OmitThisParameter<typeof _ensureUrlIsHttpHeaderSafe>;
}

interface RedirectToHost extends PrivateHost {
  location: string;
  responseBody: unknown;
  setResponseBody(responseBody: unknown): void | Promise<void>;
  status: number | string;
}

/** @inventedArm if — PERMANENT */
export function redirectTo(
  this: RedirectToHost,
  options: RedirectToOptions = {},
  responseOptions: RedirectToResponseOptions = {},
): number | Promise<number> {
  if (options == null || (options as unknown) === false) {
    throw new ActionControllerError("Cannot redirect to nil!");
  }
  if (this.responseBody != null && this.responseBody !== false) throw new DoubleRenderError();

  const allowOtherHost = responseOptions.allowOtherHost;
  delete responseOptions.allowOtherHost;

  const proposedStatus = this._extractRedirectToStatus(options, responseOptions);

  const redirectToLocation = this._computeRedirectToLocation(this.request, options);
  this._ensureUrlIsHttpHeaderSafe(redirectToLocation);

  this.location = this._enforceOpenRedirectProtection(redirectToLocation, {
    allowOtherHost,
  });
  const assigned = this.setResponseBody("");
  if (assigned instanceof Promise) return assigned.then(() => (this.status = proposedStatus));
  return (this.status = proposedStatus);
}

export function redirectBack(
  this: PrivateHost,
  {
    fallbackLocation,
    allowOtherHost = this._allowOtherHost(),
    ...args
  }: { fallbackLocation: RedirectToOptions; allowOtherHost?: boolean } & Record<string, unknown>,
): number | Promise<number> {
  return this.redirectBackOrTo(fallbackLocation, { allowOtherHost, ...args });
}

export function redirectBackOrTo(
  this: PrivateHost,
  fallbackLocation: RedirectToOptions,
  {
    allowOtherHost = this._allowOtherHost(),
    ...options
  }: { allowOtherHost?: boolean } & Record<string, unknown> = {},
): number | Promise<number> {
  if (
    this.request.referer != null &&
    (allowOtherHost || this._urlHostAllowed(this.request.referer))
  ) {
    return this.redirectTo(this.request.referer, { allowOtherHost, ...options });
  } else {
    return this.redirectTo(fallbackLocation, options);
  }
}

export function urlFrom(this: PrivateHost, location: string | null | undefined): string | null {
  location = presence(location);
  return location != null && this._urlHostAllowed(location) ? location : null;
}

/** @internal */
export function _computeRedirectToLocation(
  this: Pick<PrivateHost, "_computeRedirectToLocation" | "urlFor" | "_handlePathRelativeRedirect">,
  request: RedirectingHost["request"],
  options: unknown,
): string {
  let location: string;
  if (SCHEME_OR_PROTOCOL_RELATIVE_RE.test(rbCheckStringType(options) ?? "")) {
    location = rbCheckStringType(options)!;
  } else if (typeof options === "string") {
    if (!(options.startsWith("/") || options.startsWith("?")) && options.length !== 0) {
      this._handlePathRelativeRedirect(options);
    }

    location = request.protocol + request.hostWithPort() + options;
  } else if (typeof options === "function") {
    location = this._computeRedirectToLocation(request, options.call(this, this));
  } else {
    location = this.urlFor(options);
  }
  return stringDelete(location, "\0\r\n");
}

/** @internal */
export function _allowOtherHost(this: PrivateHost): boolean {
  if (this.raiseOnOpenRedirects) return false;

  return this.actionOnOpenRedirect !== ":raise";
}

/** @internal */
export function _extractRedirectToStatus(
  this: unknown,
  options: unknown,
  responseOptions: RedirectToResponseOptions,
): number {
  if (
    options !== null &&
    typeof options === "object" &&
    !Array.isArray(options) &&
    Object.hasOwn(options, "status")
  ) {
    return Response.rackStatusCode(hashDelete(options, "status") as number | string);
  }
  if (Object.hasOwn(responseOptions, "status")) {
    return Response.rackStatusCode(responseOptions.status as number | string);
  }
  return 302;
}

/** @internal */
export function _enforceOpenRedirectProtection(
  this: PrivateHost,
  location: string,
  { allowOtherHost }: { allowOtherHost: boolean | null | undefined },
): string {
  if (allowOtherHost || this._urlHostAllowed(location)) {
    return location;
  } else if (allowOtherHost === false) {
    throw new OpenRedirectError(location);
  } else if (!this._allowOtherHost()) {
    throw new OpenRedirectError(location);
  } else if (this.actionOnOpenRedirect === ":log") {
    if (this.logger) this.logger.warn(`Open redirect to ${rbInspect(location)} detected`);
    return location;
  } else if (this.actionOnOpenRedirect === ":notify") {
    Notifications.instrument("open_redirect.action_controller", {
      location: location,
      request: this.request,
      stackTrace: rbFCaller(),
    });
    return location;
  } else {
    throw new OpenRedirectError(location);
  }
}

/** @internal */
export function _urlHostAllowed(this: PrivateHost, url: unknown): boolean {
  try {
    const urlToS = rbObjAsString(url);
    const host = kernelURI(urlToS).host;

    if (host == null) {
      return urlToS.startsWith("/") && !urlToS.startsWith("//");
    } else {
      return (
        host === this.request.host ||
        (this.constructor.allowedRedirectHostsPermissions?.allows(host) ?? false)
      );
    }
  } catch (e) {
    if (e instanceof ArgumentError || e instanceof URIError) return false;
    throw e;
  }
}

/** @internal */
export function _ensureUrlIsHttpHeaderSafe(this: unknown, url: string): void {
  if (ILLEGAL_HEADER_VALUE_REGEX.test(url)) {
    throw new UnsafeRedirectError(
      `The redirect URL ${url} contains one or more illegal HTTP header field character. ` +
        `Set of legal characters defined in https://datatracker.ietf.org/doc/html/rfc7230#section-3.2.6`,
    );
  }
}

/** @internal */
export function _handlePathRelativeRedirect(this: PrivateHost, url: string): void {
  const message = `Path relative URL redirect detected: ${rbInspect(url)}`;

  switch (this.actionOnPathRelativeRedirect) {
    case ":log":
      this.logger?.warn(message);
      break;
    case ":notify":
      Notifications.instrument("unsafe_redirect.action_controller", {
        url: url,
        message: message,
        stackTrace: rbFCaller(),
      });
      break;
    case ":raise":
      throw new PathRelativeRedirectError(url);
  }
}

export const ClassMethods: {
  allowedRedirectHosts: string[] | null;
} & ThisType<RedirectingClassHost> = {
  get allowedRedirectHosts(): string[] | null {
    return this._allowedRedirectHosts;
  },

  set allowedRedirectHosts(hosts: string[] | null) {
    hosts = Object.freeze(rbObjDup(hosts)) as string[] | null;
    this._allowedRedirectHosts = hosts;
    this.allowedRedirectHostsPermissions = isPresent(hosts) ? new Permissions(hosts) : null;
  },
};

export const Redirecting = {
  ClassMethods,
  redirectTo,
  redirectBack,
  redirectBackOrTo,
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- TS 7 narrows through this cast, which typescript-eslint's TS 6 checker reads as unnecessary
  _computeRedirectToLocation: _computeRedirectToLocation as OmitThisParameter<
    typeof _computeRedirectToLocation
  >,
  urlFrom,
  _allowOtherHost,
  _extractRedirectToStatus,
  _enforceOpenRedirectProtection,
  _urlHostAllowed,
  _ensureUrlIsHttpHeaderSafe,
  _handlePathRelativeRedirect,
};
extend(Redirecting, Concern);
include(Redirecting, Logger);
include(Redirecting, UrlFor);
Concern.included.call(Redirecting, null, function (this: object) {
  mattrAccessor.call(this, "raiseOnOpenRedirects", { default: false });
  mattrAccessor.call(this, "actionOnOpenRedirect", { default: ":log" });
  mattrAccessor.call(this, "actionOnPathRelativeRedirect", { default: ":log" });
  classAttribute.call(this, "_allowedRedirectHosts", "allowedRedirectHostsPermissions", {
    instanceAccessor: false,
    instancePredicate: false,
  });
});

ActionController.Redirecting = Redirecting;
