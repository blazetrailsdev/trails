import { Request } from "@blazetrails/rack";
import { hashClear } from "@blazetrails/ruby-compat/hash";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Warden } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface CommonHost {
  env: Record<string, unknown>;
  /** @internal */
  _request?: Request;
}

function session(this: CommonHost): unknown {
  return this.env["rack.session"];
}

function request(this: CommonHost): Request {
  return (this._request ??= new Request(this.env));
}

function wardenCookies(this: CommonHost): Record<string, unknown> {
  warn("warden_cookies was never functional and is going to be removed in next versions");
  return (this.env["warden.cookies"] ??= {}) as Record<string, unknown>;
}

function params(this: CommonHost & { request(): Request }): Record<string, unknown> {
  return this.request().params;
}

function resetSessionBang(this: CommonHost & { rawSession(): object }): unknown {
  return hashClear(this.rawSession());
}

export const Common = {
  session,
  rawSession: session,
  request,
  wardenCookies,
  params,
  resetSessionBang,
};

export const Mixins = { Common };
Warden.Mixins = Mixins;
