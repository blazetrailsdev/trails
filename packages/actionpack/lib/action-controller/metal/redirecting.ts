import { ActionController } from "../../namespaces.js";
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
  extend,
  include,
  mattrAccessor,
  presence,
  truncate,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { stringDelete } from "@blazetrails/ruby-compat/string/delete";
import { rbCheckStringType } from "@blazetrails/ruby-compat/string/support";
import { Error as URIError, URI } from "@blazetrails/ruby-compat/uri/common";
import { Logger } from "../../abstract-controller/logger.js";
import { UrlFor } from "./url-for.js";

export class UnsafeRedirectError extends Error {
  constructor(message?: string) {
    super(message ?? "Unsafe redirect");
    this.name = "UnsafeRedirectError";
  }
}

// eslint-disable-next-line no-control-regex -- mirrors Rails' ILLEGAL_HEADER_VALUE_REGEX
const ILLEGAL_HEADER_VALUE_REGEX = /[\x00-\x08\x0A-\x1F]/;
const SCHEME_OR_PROTOCOL_RELATIVE_RE = /^([a-z][a-z\d\-+.]*:|\/\/).*/i;

export type RedirectToOptions =
  | string
  | ToModel
  | unknown[]
  | UrlForHashOptions
  | Parameters
  | ((this: never) => RedirectToOptions)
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
  ): unknown;
  urlFor(options: unknown): string;
}

interface PrivateHost extends RedirectingHost {
  raiseOnOpenRedirects?: boolean;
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

export async function redirectTo(
  this: RedirectToHost,
  options: RedirectToOptions = {},
  responseOptions: RedirectToResponseOptions = {},
): Promise<number> {
  if (options == null || (options as unknown) === false) {
    throw new ActionControllerError("Cannot redirect to nil!");
  }
  if (this.responseBody != null && this.responseBody !== false) throw new DoubleRenderError();

  const allowOtherHost = Object.hasOwn(responseOptions, "allowOtherHost")
    ? (responseOptions.allowOtherHost as boolean)
    : this._allowOtherHost();
  delete responseOptions.allowOtherHost;

  const proposedStatus = this._extractRedirectToStatus(options, responseOptions);

  const redirectToLocation = this._computeRedirectToLocation(this.request, options);
  this._ensureUrlIsHttpHeaderSafe(redirectToLocation);

  this.location = this._enforceOpenRedirectProtection(redirectToLocation, {
    allowOtherHost,
  });
  await this.setResponseBody("");
  return (this.status = proposedStatus);
}

export function redirectBack(
  this: PrivateHost,
  {
    fallbackLocation,
    allowOtherHost = this._allowOtherHost(),
    ...args
  }: { fallbackLocation: RedirectToOptions; allowOtherHost?: boolean } & Record<string, unknown>,
): unknown {
  return this.redirectBackOrTo(fallbackLocation, { allowOtherHost, ...args });
}

export function redirectBackOrTo(
  this: PrivateHost,
  fallbackLocation: RedirectToOptions,
  {
    allowOtherHost = this._allowOtherHost(),
    ...options
  }: { allowOtherHost?: boolean } & Record<string, unknown> = {},
): unknown {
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
  this: Pick<PrivateHost, "_computeRedirectToLocation" | "urlFor">,
  request: RedirectingHost["request"],
  options: unknown,
): string {
  let location: string;
  if (SCHEME_OR_PROTOCOL_RELATIVE_RE.test(rbCheckStringType(options) ?? "")) {
    location = rbCheckStringType(options)!;
  } else if (typeof options === "string") {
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
  return !this.raiseOnOpenRedirects;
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
  { allowOtherHost }: { allowOtherHost: boolean },
): string {
  if (allowOtherHost || this._urlHostAllowed(location)) {
    return location;
  } else {
    throw new UnsafeRedirectError(
      `Unsafe redirect to ${rbInspect(truncate(location, 100))}, pass allow_other_host: true to redirect anyway.`,
    );
  }
}

/** @internal */
export function _urlHostAllowed(this: RedirectingHost, url: unknown): boolean {
  try {
    const host = URI.parse(String(url)).host;

    if (host === this.request.host) return true;
    if (host != null) return false;
    if (!String(url).startsWith("/")) return false;
    return !String(url).startsWith("//");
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

export const Redirecting = {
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
};
extend(Redirecting, Concern);
include(Redirecting, Logger);
include(Redirecting, UrlFor);
Concern.included.call(Redirecting, null, function (this: object) {
  mattrAccessor.call(this, "raiseOnOpenRedirects", { default: false });
});

ActionController.Redirecting = Redirecting;
