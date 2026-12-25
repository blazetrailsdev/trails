import {
  Headers,
  Rack,
  unescape,
  type RackApp,
  type RackBody,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";

type AbsoluteProc = (env: RackEnv, res: RackResponse) => unknown;

export class RelativeRedirect {
  static readonly SCHEME_MAP: Record<string, string> = { http: "80", https: "443" };
  static readonly DEFAULT_ABSOLUTE_PROC: AbsoluteProc = (env, _res) => {
    const port = env["SERVER_PORT"];
    const scheme = env["rack.url_scheme"] as string;
    return `${scheme}://${rbObjAsString(env["SERVER_NAME"])}${
      RelativeRedirect.SCHEME_MAP[scheme] === port ? "" : `:${rbObjAsString(port)}`
    }`;
  };

  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _absoluteProc: AbsoluteProc;

  constructor(app: RackApp, block?: AbsoluteProc) {
    this._app = app;
    this._absoluteProc = block ?? RelativeRedirect.DEFAULT_ABSOLUTE_PROC;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    // eslint-disable-next-line prefer-const -- `headers` is reassigned
    let [status, headers, body] = (await rbProcCall(this._app, env)) as [number, Headers, RackBody];
    const headersKlass = Headers;
    headers = new headersKlass().merge(headers);

    let loc: string | undefined;
    if (
      [301, 302, 303, 307, 308].includes(status) &&
      (loc = headers.get("Location")) != null &&
      !/^https?:\/\//.test(loc)
    ) {
      const absolute = rbObjAsString(await this._absoluteProc(env, [status, headers, body]));
      headers.set(
        "Location",
        /^\//.test(loc)
          ? `${absolute}${loc}`
          : `${absolute}${File.dirname(unescape(env["PATH_INFO"] as string))}/${loc}`,
      );
    }

    return [status, headers, body];
  }
}

Rack.RelativeRedirect = RelativeRedirect;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    RelativeRedirect?: typeof RelativeRedirect;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RelativeRedirect, null, "Rack::RelativeRedirect"]]);
