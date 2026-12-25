import {
  Headers,
  Rack,
  type RackApp,
  type RackBody,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

const HEADERS_KLASS = Headers;

export class CommonCookies {
  static readonly DOMAIN_REGEXP = /([^.]*)\.([^.]*|..\...|...\...|..\....)$/m;
  static readonly LOCALHOST_OR_IP_REGEXP = /^([\d.]+|localhost)$/m;
  static readonly PORT = /:\d+$/m;

  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    // eslint-disable-next-line prefer-const -- `headers` is reassigned
    let [status, headers, body] = (await rbProcCall(this._app, env)) as [number, Headers, RackBody];
    headers = new HEADERS_KLASS().merge(headers);

    const host = (env["HTTP_HOST"] as string).replace(CommonCookies.PORT, "");
    this.shareCookie(headers, host);

    return [status, headers, body];
  }

  /** @internal */
  protected domain(host: string): string {
    const m = CommonCookies.DOMAIN_REGEXP.exec(host);
    return `.${m?.[1] ?? ""}.${m?.[2] ?? ""}`;
  }

  /** @internal */
  protected shareCookie(headers: Headers, host: string): void {
    if (!CommonCookies.LOCALHOST_OR_IP_REGEXP.test(host) && headers.get("Set-Cookie") != null) {
      headers.set("Set-Cookie", this.commonCookie(headers, host));
    }
  }

  /** @internal */
  protected cookie(headers: Headers): string {
    const cookies = headers.get("Set-Cookie") as unknown as string | string[];
    return Array.isArray(cookies) ? cookies.join("\n") : cookies;
  }

  /** @internal */
  protected commonCookie(headers: Headers, host: string): string {
    return this.cookie(headers)
      .replace(/; domain=[^;]*/g, "")
      .replace(/$/gm, () => `; domain=${this.domain(host)}`);
  }
}

Rack.CommonCookies = CommonCookies;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    CommonCookies?: typeof CommonCookies;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CommonCookies, null, "Rack::CommonCookies"]]);
