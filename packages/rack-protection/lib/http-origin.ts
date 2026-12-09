import { Request, type RackEnv } from "@blazetrails/rack";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

import { Base } from "./base.js";

export class HttpOrigin extends Base {
  static DEFAULT_PORTS: Record<string, number> = { http: 80, https: 443, coffee: 80 };

  static {
    this.defaultReaction("deny");
    this.defaultOptions({ allowIf: null });
  }

  baseUrl(env: RackEnv): string {
    const request = new Request(env);
    const port =
      request.port === HttpOrigin.DEFAULT_PORTS[request.scheme] ? null : `:${request.port}`;
    return `${request.scheme}://${request.host}${port ?? ""}`;
  }

  override async isAccepts(env: RackEnv): Promise<boolean> {
    if (this.isSafe(env)) return true;
    const origin = env["HTTP_ORIGIN"];
    if (origin == null || origin === false) return true;
    if (this.baseUrl(env) === origin) return true;
    if (this.options.allowIf != null) {
      const allowed = await rbProcCall(this.options.allowIf, env);
      if (allowed != null && allowed !== false) return true;
    }

    const permittedOrigins = this.options.permittedOrigins;
    return rbFArray(permittedOrigins).includes(origin);
  }
}
