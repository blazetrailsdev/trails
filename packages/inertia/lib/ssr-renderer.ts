import { ActiveSupportJSON, isPlainObject, Notifications } from "@blazetrails/activesupport";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { excSetupMessage, Exception } from "@blazetrails/ruby-compat/exception";
import { File } from "@blazetrails/ruby-compat/file";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { HTTPSuccess } from "@blazetrails/ruby-compat/net/http/responses";
import type { HTTPResponse } from "@blazetrails/ruby-compat/net/http/response";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { URI } from "@blazetrails/ruby-compat/uri";
import { Trails } from "@blazetrails/trailties";
import { Configuration } from "./configuration.js";
import { SSRError } from "./errors.js";
import { InertiaRails } from "./namespaces.js";
import type { Page } from "./renderer.js";
import { SSR } from "./ssr.js";

type Rendered = { head: string[]; body: string };

export class SSRRenderer {
  /** @internal */
  private _configuration: Configuration;
  /** @internal */
  private _page: Page;
  /** @internal */
  private _cache: unknown;
  /** @internal */
  private _pageJson?: string;
  /** @internal */
  private _viteDevServerUrl?: string | null;

  constructor(
    configuration: Configuration,
    { page, cache = null }: { page: Page; cache?: unknown },
  ) {
    this._configuration = configuration;
    this._page = page;
    this._cache = cache;
  }

  async render(): Promise<Rendered | null> {
    try {
      if (!(await this.isBundleExists())) return null;

      const cacheOptions = await this.cacheOptionsHash();
      if (cacheOptions) {
        return (await InertiaRails.cacheStore().fetch(this.cacheKey(), cacheOptions, () =>
          this.request(),
        )) as Rendered;
      } else {
        return await this.request();
      }
    } catch (e) {
      if (!(e instanceof SSRError)) throw e;
      return await this.handleError(e);
    }
  }

  /**
   * @internal
   * @missingRailsCall to_json — PERMANENT
   */
  private pageJson(): string {
    return (this._pageJson ??= ActiveSupportJSON.encode(this._page));
  }

  /** @internal */
  private async request(): Promise<Rendered> {
    const payload = { url: await this.url(), component: this._page.component };
    return Notifications.instrument("ssr.inertia_rails", payload, async () => {
      const response = await this.postPage();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let body: any = new TextDecoder().decode(response.body as Uint8Array);
      if (!(response instanceof HTTPSuccess)) {
        try {
          body = JSON.parse(body);
        } catch (e) {
          if (!(e instanceof SyntaxError)) throw e;
          body = {};
        }
        if (!rtest(body["error"])) body["error"] = `SSR server returned ${response.code}`;
        throw SSRError.fromResponse(body);
      }

      return JSON.parse(body) as Rendered;
    });
  }

  /** @internal */
  private async postPage(): Promise<HTTPResponse> {
    try {
      const uri = URI.parse(await this.url()) as ReturnType<typeof URI.parse> & {
        requestUri(): string;
      };
      const timeout = this._configuration.ssrTimeout;
      const options = {
        useSsl: uri.scheme === "https",
        openTimeout: timeout,
        readTimeout: timeout,
        writeTimeout: timeout,
      };
      return (await HTTP.start(uri.hostname!, Number(uri.port), options, (http: HTTP) =>
        http.post(uri.requestUri(), this.pageJson(), { "Content-Type": "application/json" }),
      )) as HTTPResponse;
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      throw excSetupMessage(new SSRError((e as Error).message, { type: "connection" }), e);
    }
  }

  /** @internal */
  private async handleError(error: SSRError): Promise<null> {
    Trails.logger!.error(`[inertia-rails] SSR render failed: ${error.message}`);

    if (this._configuration.onSsrError) {
      await this._configuration.onSsrError(error, this._page as unknown as Record<string, unknown>);
    } else if (!rtest(this._configuration.ssrRaiseOnError)) {
      await this.reportError(error);
    }

    if (rtest(this._configuration.ssrRaiseOnError)) throw error;

    return null;
  }

  /**
   * @internal
   * @missingRailsCall new — PERMANENT
   */
  private async reportError(error: SSRError): Promise<void> {
    if (!rbObjRespondTo(Trails, "error")) return;

    const context = {
      component: this._page.component,
      ssrType: error.type,
      ssrHint: error.hint,
      ssrStack: error.stack,
      ssrSourceLocation: error.sourceLocation,
    };
    await Trails.error.report(error, {
      handled: true,
      context: Object.fromEntries(Object.entries(context).filter(([, value]) => value != null)),
      source: "inertia_rails",
    });
  }

  /** @internal */
  private async cacheOptionsHash(): Promise<Record<string, unknown> | null> {
    if ((await this.viteDevServerUrl()) != null) return null;

    const raw = this._cache ?? this._configuration.ssrCache;
    if (raw === true) return {};
    else if (isPlainObject(raw)) return raw;
    return null;
  }

  /** @internal */
  private cacheKey(): string {
    return `inertia_ssr/${Digest.MD5.hexdigest(this.pageJson())}`;
  }

  /** @internal */
  private async url(): Promise<string> {
    const ssrUrl = (this._configuration.ssrUrl as string | null)?.replace(/\/$/, "");
    let devUrl: string | null;
    if (ssrUrl != null && (ssrUrl.endsWith("/render") || ssrUrl.endsWith("/__inertia_ssr"))) {
      return ssrUrl;
    } else if (ssrUrl != null) {
      return `${ssrUrl}/render`;
    } else if ((devUrl = await this.viteDevServerUrl()) != null) {
      return `${devUrl}/__inertia_ssr`;
    } else {
      return `${Configuration.DEFAULT_SSR_URL}/render`;
    }
  }

  /** @internal */
  private async viteDevServerUrl(): Promise<string | null> {
    if (this._viteDevServerUrl !== undefined) return this._viteDevServerUrl;

    return (this._viteDevServerUrl = await SSR.viteDevServerUrl());
  }

  /** @internal */
  private async isBundleExists(): Promise<boolean> {
    if ((await this.viteDevServerUrl()) != null) return true;

    const bundle = this._configuration.ssrBundle as string | string[] | null;
    if (bundle == null) return true;

    for (const path of [bundle].flat()) if (await File.isExistAsync(path)) return true;
    return false;
  }
}
