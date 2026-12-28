import {
  Rack,
  Request,
  Response,
  type RackApp,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { eachPair, Hash } from "@blazetrails/ruby-compat/hash";
import { isPlainHash, rbProcCall } from "@blazetrails/ruby-compat/object";

export class CookieJar extends Hash<string, unknown> {
  /** @internal */
  private _setCookies: Map<string, Record<string, unknown>>;
  /** @internal */
  private _deleteCookies: Map<string, Record<string, unknown>>;

  constructor(cookies: Record<string, string> | Map<string, string>) {
    super();
    this._setCookies = new Map();
    this._deleteCookies = new Map();
    eachPair(cookies, (key, value) => {
      super.set(key, value);
    });
  }

  override get(name: string): unknown {
    return super.get(String(name));
  }

  override set(key: string, options: unknown): this {
    if (!isPlainHash(options)) {
      options = { value: options };
    }

    const opts = options as Record<string, unknown>;
    opts.path ??= "/";
    this._setCookies.set(key, opts);
    return super.set(String(key), opts.value);
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  override delete(key: string, options: Record<string, unknown> = {}): unknown {
    options.path ??= "/";
    this._deleteCookies.set(key, options);
    return super.delete(String(key));
  }

  finishBang(resp: Response): void {
    this._setCookies.forEach((v, k) => resp.setCookie(k, v));
    this._deleteCookies.forEach((v, k) => resp.deleteCookie(k, v));
  }
}

export class Cookies {
  static readonly CookieJar = CookieJar;

  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const req = new Request(env);
    const cookies = (env["rack.cookies"] = new CookieJar(req.cookies));
    const [status, headers, body] = (await rbProcCall(this._app, env)) as RackResponse;
    const resp = new Response(body, status, headers);
    cookies.finishBang(resp);
    return resp.toA();
  }
}

Rack.Cookies = Cookies;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Cookies?: typeof Cookies;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Cookies, null, "Rack::Cookies"],
  [() => CookieJar, null, "Rack::Cookies::CookieJar"],
]);
