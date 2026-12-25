import {
  Headers,
  Rack,
  Request,
  STATUS_WITH_NO_ENTITY_BODY,
  type RackApp,
  type RackBody,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { rbObjAsString, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";

const HEADERS_KLASS = Headers;

export class JSONP {
  static readonly VALID_CALLBACK = /^[a-zA-Z_$](?:\.?[\w$])*$/;

  static readonly U2028 = "\u2028";
  static readonly U2029 = "\u2029";

  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  /** @missingRailsArgs reduce — PERMANENT */
  async call(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);

    // eslint-disable-next-line prefer-const -- `headers` is reassigned
    let [status, headers, response] = (await rbProcCall(this._app, env)) as [
      number,
      Headers,
      RackBody,
    ];

    if (STATUS_WITH_NO_ENTITY_BODY[status]) {
      return [status, headers, response];
    }

    headers = new HEADERS_KLASS().merge(headers);

    if (this.isJson(headers) && this.hasCallback(request)) {
      const callback = request.params["callback"];
      if (!this.isValidCallback(callback)) return this.badRequest();

      const body = await this.pad(callback, response);
      response = body;

      headers.set("Content-Type", headers.get("Content-Type")!.replaceAll("json", "javascript"));

      if (headers.get("Content-Length") != null) {
        const length = body.map((s) => rbStrBytesize(s)).reduce((a, b) => a + b, 0);
        headers.set("Content-Length", String(length));
      }
    }

    return [status, headers, response];
  }

  /** @internal */
  protected isJson(headers: Headers): boolean {
    return (
      headers.hasKey("Content-Type") && headers.get("Content-Type")!.includes("application/json")
    );
  }

  /** @internal */
  protected hasCallback(request: Request): boolean {
    return (
      Object.hasOwn(request.params, "callback") &&
      rbObjAsString(request.params["callback"]).length !== 0
    );
  }

  /** @internal */
  protected isValidCallback(callback: unknown): callback is string {
    return typeof callback === "string" && JSONP.VALID_CALLBACK.test(callback);
  }

  /**
   * @internal
   * @missingRailsArgs join — PERMANENT
   */
  protected async pad(callback: string, response: RackBody): Promise<string[]> {
    const parts: (string | Uint8Array)[] = [];
    for await (const part of response) parts.push(part);
    const body = parts
      .map((s) =>
        (typeof s === "string" ? s : strNew(s))
          .replaceAll(JSONP.U2028, "\\u2028")
          .replaceAll(JSONP.U2029, "\\u2029"),
      )
      .join("");

    if (rbObjRespondTo(response, "close")) {
      await (response as unknown as { close(): unknown }).close();
    }

    return [`/**/${callback}(${body})`];
  }

  /** @internal */
  protected badRequest(body = "Bad Request"): RackResponse {
    return [
      400,
      { "content-type": "text/plain", "content-length": String(rbStrBytesize(body)) },
      [body],
    ];
  }
}

Rack.JSONP = JSONP;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    JSONP?: typeof JSONP;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => JSONP, null, "Rack::JSONP"]]);
