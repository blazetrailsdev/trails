import { Rack, Request, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";

type Mapping = [host: string | null, location: string, match: RegExp, ipmasks: IPAddr[]];

export class Access {
  readonly options: Record<string, unknown> | null = null;
  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _mapping: Mapping[];

  constructor(app: RackApp, options: Record<string, (string | IPAddr)[]> = {}) {
    this._app = app;
    const mapping = Object.keys(options).length === 0 ? { "/": ["127.0.0.1"] } : options;
    this._mapping = this.remap(mapping);
  }

  remap(mapping: Record<string, (string | IPAddr)[]>): Mapping[] {
    return sortBy(
      Object.entries(mapping).map(([location, ipmasks]): Mapping => {
        let host: string | null;
        const m = /^https?:\/\/(.*?)(\/.*)/.exec(location);
        if (m) {
          [host, location] = [m[1], m[2]];
        } else {
          host = null;
        }

        if (location[0] !== "/") {
          throw new ArgumentError("paths need to start with /");
        }
        location = chomp(location, "/");
        const match = new RegExp(`^${regexpEscape(location).replaceAll("/", "/+")}(.*)`, "m");

        ipmasks.forEach((ipmask, i) => {
          ipmasks[i] = ipmask instanceof IPAddr ? ipmask : new IPAddr(ipmask);
        });
        return [host, location, match, ipmasks as IPAddr[]];
      }),
      ([h, l]) => [h != null ? -h.length : -Infinity, -l.length],
    );
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);
    const ipmasks = this.ipmasksForPath(env);
    if (!this.isIpAuthorized(request, ipmasks)) return this.forbiddenBang();
    const [status, headers, body] = (await rbProcCall(this._app, env)) as RackResponse;
    return [status, headers, body];
  }

  ipmasksForPath(env: RackEnv): IPAddr[] | null {
    const path = (env["PATH_INFO"] as string | undefined) ?? "";
    const [hHost, sName, sPort] = ["HTTP_HOST", "SERVER_NAME", "SERVER_PORT"].map(
      (key) => (env[key] as string | undefined) ?? null,
    );
    for (const [host, , match, ipmasks] of this._mapping) {
      if (!(
        hHost === host ||
        sName === host ||
        (host == null && (hHost === sName || hHost === `${sName}:${sPort}`))
      ))
        continue;
      const rest = match.exec(path)?.[1];
      if (rest == null) continue;
      if (!(rest === "" || rest[0] === "/")) continue;

      return ipmasks;
    }
    return null;
  }

  forbiddenBang(): RackResponse {
    return [403, { "content-type": "text/html", "content-length": "0" }, []];
  }

  isIpAuthorized(request: Request, ipmasks: IPAddr[] | null): boolean {
    if (ipmasks == null) return true;

    return ipmasks.some((ipMask) => ipMask.includes(new IPAddr(request.ip!)));
  }
}

Rack.Access = Access;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Access?: typeof Access;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Access, null, "Rack::Access"]]);
