import type { Request } from "@blazetrails/rack";
import { TopLevel, rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { strSqueeze } from "@blazetrails/ruby-compat/string/tr";
import { URI } from "@blazetrails/ruby-compat/uri";
import type { Options } from "../strategy.js";

/** @noRailsEquivalent PERMANENT */
export interface PathsHost {
  env: Record<string, unknown>;
  options: Options;
  request(): Request;
  name(): string;
  isOnRequestPath(): boolean;
  isOnCallbackPath(): boolean;
  isOnPath(path: string): boolean;
  pathPrefix(): string;
  customPath(kind: string): unknown;
  requestPath(): string;
  callbackPath(): string;
  currentPath(): string;
  queryString(): string;
  fullHost(): string;
  scriptName(): string;
  callbackPathOption(): string | null;
  fullHostFromRequest(): string;
  isSsl(): boolean;
  /** @internal */
  _requestPath?: string;
  /** @internal */
  _callbackPath?: string;
  /** @internal */
  _currentPath?: string;
}

export const Paths = {
  isOnAuthPath(this: PathsHost): boolean {
    return this.isOnRequestPath() || this.isOnCallbackPath();
  },

  isOnRequestPath(this: PathsHost): boolean {
    if (typeof this.options.get("requestPath") === "function") {
      return rtest(rbProcCall(this.options.fetch("requestPath"), this.env));
    } else {
      return this.isOnPath(this.requestPath());
    }
  },

  /** @missingRailsArgs casecmp — PERMANENT */
  isOnCallbackPath(this: PathsHost): boolean {
    return (
      this.isOnPath(this.callbackPath()) ||
      casecmp(
        this.currentPath().replace(Paths.FORMAT_EXTENSION_REGEX, Paths.EMPTY_STRING),
        this.callbackPath(),
      ) === 0
    );
  },

  isOnPath(this: PathsHost, path: string): boolean {
    return casecmp(this.currentPath(), path) === 0;
  },

  pathPrefix(this: PathsHost): string {
    const pathPrefix = this.options.get("pathPrefix") as string | null;
    return rtest(pathPrefix) ? pathPrefix : TopLevel.OmniAuth!.config().pathPrefix!;
  },

  customPath(this: PathsHost, kind: string): unknown {
    if (typeof this.options.get(kind) === "function") {
      const result = rbProcCall(this.options.fetch(kind), this.env);
      if (typeof result !== "string") return null;

      return result;
    } else {
      return this.options.get(kind);
    }
  },

  requestPath(this: PathsHost): string {
    return (this._requestPath ??=
      typeof this.options.get("requestPath") === "string"
        ? (this.options.fetch("requestPath") as string)
        : `${this.scriptName()}${this.pathPrefix()}/${this.name()}`);
  },

  callbackPath(this: PathsHost): string {
    if (this._callbackPath != null) return this._callbackPath;
    const option = this.callbackPathOption();
    if (rtest(option)) return (this._callbackPath = option);
    const custom = this.customPath("requestPath") as string | null;
    if (rtest(custom)) return (this._callbackPath = custom);
    return (this._callbackPath = `${this.scriptName()}${this.pathPrefix()}/${this.name()}/callback`);
  },

  setupPath(this: PathsHost): string {
    const setupPath = this.options.get("setupPath") as string | null;
    return rtest(setupPath) ? setupPath : `${this.pathPrefix()}/${this.name()}/setup`;
  },

  CURRENT_PATH_REGEX: /\/$/,
  FORMAT_EXTENSION_REGEX: /\.\w+$/,
  EMPTY_STRING: "",

  currentPath(this: PathsHost): string {
    return (this._currentPath ??= strSqueeze(this.request().path.toLowerCase(), ["/"]).replace(
      Paths.CURRENT_PATH_REGEX,
      Paths.EMPTY_STRING,
    ));
  },

  queryString(this: PathsHost): string {
    return this.request().queryString.length === 0 ? "" : `?${this.request().queryString}`;
  },

  fullHost(this: PathsHost): string {
    const fullHost = this.options.get("fullHost");
    const host = rtest(fullHost) ? fullHost : TopLevel.OmniAuth!.config().fullHost;
    if (typeof host === "string") {
      return host;
    } else if (typeof host === "function") {
      return rbProcCall(host, this.env) as string;
    } else {
      return this.fullHostFromRequest();
    }
  },

  callbackUrl(this: PathsHost): string {
    return this.fullHost() + this.callbackPath() + this.queryString();
  },

  scriptName(this: PathsHost): string {
    const currentEnv = this.env;
    if (currentEnv == null) return "";

    const scriptName = currentEnv["SCRIPT_NAME"] as string | null | undefined;
    return rtest(scriptName) ? scriptName : "";
  },

  /** @internal */
  callbackPathOption(this: PathsHost): string | null {
    const option = this.options.get("callbackPath");
    if (typeof option === "string") return option;

    return typeof option === "function" && rtest(rbProcCall(option, this.env))
      ? this.currentPath()
      : null;
  },

  /** @internal */
  fullHostFromRequest(this: PathsHost): string {
    if (!(rtest(this.request().scheme) && URI.parse(this.request().url).isAbsolute())) return "";

    const uri = URI.parse(this.request().url.replace(/\?.*/, ""));
    uri.path = "";
    if (this.isSsl()) uri.scheme = "https";
    return uri.toString();
  },

  SSL_ENV_VALUES: {
    HTTPS: "on",
    HTTP_X_FORWARDED_SSL: "on",
    HTTP_X_FORWARDED_SCHEME: "https",
    "rack.url_scheme": "https",
  } as Record<string, string>,

  /** @internal */
  isSsl(this: PathsHost): boolean {
    const requestEnv = this.request().env;
    const forwardedProto = String(requestEnv["HTTP_X_FORWARDED_PROTO"] ?? "").split(",")[0] ?? null;
    return (
      forwardedProto === "https" ||
      Object.entries(Paths.SSL_ENV_VALUES).some(([key, value]) => requestEnv[key] === value)
    );
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Paths, null, "OmniAuth::Strategy::Paths"]]);
