import { Response, Utils, type RackEnv } from "@blazetrails/rack";
import { OmniAuth } from "./version.js";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

type ErrorStrategy = { pathPrefix: string; name: string };

export class FailureEndpoint {
  readonly env: RackEnv;

  static call(env: RackEnv): ReturnType<Response["finish"]> {
    return new this(env).call();
  }

  constructor(env: RackEnv) {
    this.env = env;
  }

  call(): ReturnType<Response["finish"]> {
    if (OmniAuth.config().failureRaiseOutEnvironments.includes(ENV["RACK_ENV"] ?? "")) {
      this.raiseOutBang();
    }
    return this.redirectToFailure();
  }

  raiseOutBang(): never {
    const error = this.env["omniauth.error"];
    throw error != null && error !== false
      ? error
      : new OmniAuth.Error(this.env["omniauth.error.type"] as string);
  }

  redirectToFailure(): ReturnType<Response["finish"]> {
    const messageKey = this.env["omniauth.error.type"] as string | null;

    const newPath = `${(this.env["SCRIPT_NAME"] as string | undefined) ?? ""}${this.strategyPathPrefix()}/failure?message=${Utils.escape(messageKey)}${this.originQueryParam()}${this.strategyNameQueryParam()}`;
    return new Response(["302 Moved"], 302, { Location: newPath }).finish();
  }

  strategyPathPrefix(): string | null {
    if (this.env["omniauth.error.strategy"] != null) {
      return fetch<ErrorStrategy>(this.env, "omniauth.error.strategy").pathPrefix;
    } else {
      return OmniAuth.config().pathPrefix;
    }
  }

  strategyNameQueryParam(): string {
    if (this.env["omniauth.error.strategy"] == null) return "";

    return `&strategy=${fetch<ErrorStrategy>(this.env, "omniauth.error.strategy").name}`;
  }

  originQueryParam(): string {
    if (this.env["omniauth.origin"] == null) return "";

    return `&origin=${Utils.escape(this.env["omniauth.origin"])}`;
  }
}

OmniAuth.FailureEndpoint = FailureEndpoint;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => FailureEndpoint, null, "OmniAuth::FailureEndpoint"]]);
