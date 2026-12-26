import { ActionDispatch, type Request } from "@blazetrails/actionpack";
import { isBlank, isPresent } from "@blazetrails/activesupport";
import { Response, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { hashAref, hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { rbProcCall, rbObjRespondTo, rtest, TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { URI } from "@blazetrails/ruby-compat/uri";
import type { Controller } from "./base-prop.js";
import type { Configuration } from "./configuration.js";
import { Current } from "./current.js";
import { InertiaRails } from "./namespaces.js";

type Headers = RackResponse[1];
type Body = RackResponse[2];

export class InertiaRailsRequest {
  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _env: RackEnv;
  /** @internal */
  private _request?: Request;
  /** @internal */
  private _configuration?: Configuration;

  constructor(app: RackApp, env: RackEnv) {
    this._app = app;
    this._env = env;
  }

  /** @missingRailsArgs conflict_response! — PERMANENT */
  async response(): Promise<RackResponse> {
    this.copyXsrfToCsrfBang();
    let [status, headers, body] = this.isPreventPrecognitionWrites()
      ? await (
          constGet(
            TopLevel,
            "ActiveRecord",
          ) as typeof import("@blazetrails/activerecord").ActiveRecord
        ).Base.whilePreventingWrites(
          () => rbProcCall(this._app, this._env) as Promise<RackResponse>,
        )
      : await (rbProcCall(this._app, this._env) as Promise<RackResponse>);
    if (Current.precognitionCalled) {
      hashAset(
        headers,
        "vary",
        [hashAref(headers, "vary"), "Precognition"].filter(isPresent).join(", "),
      );
    }

    if (this.isExternalRedirect(status, headers)) {
      [status, headers, body] = this.conflictResponseBang("x-inertia-location", headers, body);
    }

    if (!(this.isKeepInertiaSessionOptions(status) || !this.request.session.isLoaded())) {
      await this.request.session.delete("inertia_errors");
      await this.request.session.delete("inertia_clear_history");
      await this.request.session.delete("inertia_preserve_fragment");
    }

    if (this.isInertiaNonPostRedirect(status)) status = 303;

    if (this.isFragmentRedirect(status, headers)) {
      [status, headers, body] = this.conflictResponseBang("x-inertia-redirect", headers, body);
    }

    if (this.isStaleInertiaGet() && hashAref(headers, "x-inertia-location") == null) {
      return this.forceRefresh();
    } else {
      return [status, headers, body];
    }
  }

  /** @internal */
  private isExternalRedirect(status: number, headers: Headers): boolean {
    return (
      this.isInertiaRequest() &&
      rtest(this.configuration.convertExternalRedirects) &&
      [301, 302, 303].includes(status) &&
      this.isExternalOrigin(hashAref(headers, "location"))
    );
  }

  /** @internal */
  private isExternalOrigin(location: unknown): boolean {
    try {
      if (isBlank(location)) return false;

      const uri = URI.parse(location as string);
      if (isBlank(uri.host)) return false;

      const scheme = uri.scheme ?? this.request.scheme;
      const port = uri.port ?? (scheme === "https" ? 443 : 80);

      return (
        scheme !== this.request.scheme ||
        uri.host!.toLowerCase() !== this.request.host.toLowerCase() ||
        port !== this.request.port
      );
    } catch (e) {
      if (!(e instanceof URI.InvalidURIError)) throw e;
      return false;
    }
  }

  /** @internal */
  private conflictResponseBang(header: string, headers: Headers, body: Body): RackResponse {
    hashAset(headers, header, hashAref(headers, "location"));
    hashDelete(headers, "location");
    hashDelete(headers, "content-type");
    hashDelete(headers, "content-length");
    if (rbObjRespondTo(body, "close")) (body as unknown as { close(): void }).close();

    return [409, headers, []];
  }

  /** @internal */
  private isFragmentRedirect(status: number, headers: Headers): boolean {
    return (
      this.isInertiaRequest() &&
      rtest(this.configuration.convertFragmentRedirects) &&
      [301, 302, 303].includes(status) &&
      String(hashAref(headers, "location") ?? "").includes("#") &&
      !this.isExternalOrigin(hashAref(headers, "location")) &&
      this.request.headers.get("Purpose") !== "prefetch"
    );
  }

  /** @internal */
  private isKeepInertiaSessionOptions(status: number): boolean {
    return this.isRedirectStatus(status) || this.isStaleInertiaRequest();
  }

  /** @internal */
  private isStaleInertiaRequest(): boolean {
    return this.isInertiaRequest() && this.isVersionStale();
  }

  /** @internal */
  private isRedirectStatus(status: number): boolean {
    return [301, 302, 303, 307, 308].includes(status);
  }

  /** @internal */
  private isRewritableRedirectStatus(status: number): boolean {
    return [301, 302].includes(status);
  }

  /** @internal */
  private isNonGetRedirectableMethod(): boolean {
    return ["PUT", "PATCH", "DELETE"].includes(this.request.requestMethod);
  }

  /** @internal */
  private isInertiaNonPostRedirect(status: number): boolean {
    return (
      this.isInertiaRequest() &&
      this.isRewritableRedirectStatus(status) &&
      this.isNonGetRedirectableMethod()
    );
  }

  /** @internal */
  private isStaleInertiaGet(): boolean {
    return this.request.isGet() && this.isStaleInertiaRequest();
  }

  /** @internal */
  private get request(): Request {
    return (this._request ??= new ActionDispatch.Request(this._env));
  }

  /** @internal */
  private get controller(): Controller | null {
    return (this._env["action_controller.instance"] as Controller | undefined) ?? null;
  }

  /** @internal */
  private clientVersion(): string | null {
    return (this._env["HTTP_X_INERTIA_VERSION"] as string | undefined) ?? null;
  }

  /** @internal */
  private isInertiaRequest(): boolean {
    return this.request.isInertia() && (this.controller == null || this.isInertiaController());
  }

  /** @internal */
  private isInertiaController(): boolean {
    return rbObjRespondTo(this.controller, "inertiaConfiguration");
  }

  /** @internal */
  private isVersionStale(): boolean {
    return this.coerceVersion(this.clientVersion()) !== this.coerceVersion(this.serverVersion());
  }

  /** @internal */
  private serverVersion(): unknown {
    return this.configuration.version ?? null;
  }

  /** @internal */
  private get configuration(): Configuration {
    return (this._configuration ??=
      this.controller?.inertiaConfiguration() ?? InertiaRails.configuration());
  }

  /** @internal */
  private coerceVersion(version: unknown): unknown {
    return typeof this.serverVersion() === "number"
      ? Number.parseFloat(String(version ?? 0)) || 0
      : version;
  }

  /** @internal */
  private async forceRefresh(): Promise<RackResponse> {
    (await this.request.flash).keep();
    await this.request.commitFlash();
    const headers = {
      "X-Inertia-Location": this.request.originalUrl,
      "X-Inertia-Version": String(this.serverVersion() ?? ""),
    };
    return new Response("", 409, headers).finish() as RackResponse;
  }

  /** @internal */
  private copyXsrfToCsrfBang(): void {
    if (this._env["HTTP_X_XSRF_TOKEN"] != null) {
      this._env["HTTP_X_CSRF_TOKEN"] = this._env["HTTP_X_XSRF_TOKEN"];
    }
  }

  /** @internal */
  private isPrecognitionRequest(): boolean {
    return this._env["HTTP_PRECOGNITION"] === "true";
  }

  /** @internal */
  private isPreventPrecognitionWrites(): boolean {
    return (
      this.isPrecognitionRequest() &&
      rtest(InertiaRails.configuration().precognitionPreventWrites) &&
      constDefined(TopLevel, "ActiveRecord")
    );
  }
}

export class Middleware {
  static readonly InertiaRailsRequest = InertiaRailsRequest;

  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  call(env: RackEnv): Promise<RackResponse> {
    return new InertiaRailsRequest(this._app, env).response();
  }
}
