import { isPresent, presence } from "@blazetrails/activesupport";
import { Request, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import type { App } from "./app.js";
import type { DevServer } from "./dev-server.js";

type Response = Awaited<ReturnType<DevServer["get"]>>;
type Body = string | Uint8Array;

export class DevServerProxy {
  static readonly ALLOWED_VERBS: readonly string[] = Object.freeze(["GET", "HEAD", "OPTIONS"]);
  static readonly SKIPPED_HEADERS: readonly string[] = Object.freeze([
    "connection",
    "content-encoding",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
  ]);

  private readonly app: Pick<App, "devServer">;

  constructor(app: Pick<App, "devServer">) {
    this.app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);

    if (!DevServerProxy.ALLOWED_VERBS.includes(request.requestMethod)) {
      return this.methodNotAllowed();
    }

    return this.rackResponse(await this.proxy(request));
  }

  /** @internal */
  private devServer(): DevServer {
    return this.app.devServer();
  }

  /** @internal */
  private async proxy(request: Request): Promise<Response> {
    const path = this.pathFor(request);
    const headers = { "accept-encoding": "identity" };

    switch (request.requestMethod) {
      case "HEAD":
        return this.devServer().head(path, headers);
      case "OPTIONS":
        return this.devServer().optionsRequest(path, headers);
      default:
        return this.devServer().get(path, headers);
    }
  }

  /** @internal */
  private pathFor(request: Request): string {
    const path = presence(request.pathInfo) ?? "/";
    const query = request.queryString;

    if (isPresent(query)) {
      return `${path}?${query}`;
    } else {
      return path;
    }
  }

  /** @internal */
  private rackResponse(response: Response): RackResponse {
    const body = (response.body ?? "") as Body;

    return [
      Number(toI(response.code)),
      this.responseHeaders(response, body),
      [body],
    ] as RackResponse;
  }

  /** @internal */
  private responseHeaders(response: Response, body: Body): Record<string, string> {
    const headers: Record<string, string> = {};

    response.eachHeader((name: string, value: string) => {
      if (!DevServerProxy.SKIPPED_HEADERS.includes(name.toLowerCase())) {
        headers[name.toLowerCase()] = value;
      }
    });

    headers["content-length"] ??= String(rbStrBytesize(body));

    return headers;
  }

  /** @internal */
  private methodNotAllowed(): RackResponse {
    const body = "Method Not Allowed";

    return [
      405,
      {
        allow: DevServerProxy.ALLOWED_VERBS.join(", "),
        "content-type": "text/plain",
        "content-length": String(rbStrBytesize(body)),
      },
      [body],
    ] as RackResponse;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => DevServerProxy, null, "EmberCli::DevServerProxy"]]);
