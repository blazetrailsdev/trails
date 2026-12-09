import { Request, Response, Utils, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { filterMap } from "@blazetrails/ruby-compat/enumerable";
import { rbModName, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

import { Base } from "./base.js";

export class CookieTossing extends Base {
  static {
    this.defaultReaction("deny");
  }

  /** @internal */
  protected _sessionKey?: string;

  override async call(env: RackEnv): Promise<RackResponse> {
    const [status, headers, body] = await super.call(env);
    const response = new Response(body, status, headers);
    const request = new Request(env);
    this.removeBadCookies(request, response);
    return response.finish();
  }

  override isAccepts(env: RackEnv): boolean {
    return this.badCookies(env).length === 0;
  }

  removeBadCookies(request: Request, response: Response): void {
    const names = this.badCookies(request.env);
    if (names.length === 0) return;

    const paths = this.cookiePaths(request.path);
    for (const name of names) {
      for (const path of paths) response.setCookie(name, this.emptyCookie(request.host, path));
    }
  }

  redirect(env: RackEnv): RackResponse {
    const request = new Request(env);
    this.warn(env, `attack prevented by ${rbModName(this.constructor)}`);
    return [302, { "content-type": "text/html", location: request.path }, []];
  }

  badCookies(env: RackEnv): string[] {
    const cookies = Utils.parseQuery(env["HTTP_COOKIE"] as string, ";,", (s: string) => s);
    return filterMap(Object.entries(cookies), ([k, v]) =>
      (k === this.sessionKey() && rbFArray(v).length > 1) ||
      (k !== this.sessionKey() && Utils.unescape(k) === this.sessionKey())
        ? k
        : null,
    );
  }

  cookiePaths(path: string): string[] {
    if (rbObjAsString(path).length === 0) path = "/";
    const paths: string[] = [];
    for (const p of new Pathname(path).descend()) paths.push(p.toString());
    return paths;
  }

  emptyCookie(host: string | null, path: string): Record<string, unknown> {
    return { value: "", domain: host, path: path, expires: new Date(0) };
  }

  sessionKey(): string {
    return (this._sessionKey ||= this.options.sessionKey);
  }
}
