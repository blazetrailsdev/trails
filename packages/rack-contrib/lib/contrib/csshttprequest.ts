import {
  Headers,
  Rack,
  Request,
  type RackApp,
  type RackBody,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { CSSHTTPRequest as Encoder } from "../csshttprequest/csshttprequest.js";

const HEADERS_KLASS = Headers;

export class CSSHTTPRequest {
  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    // eslint-disable-next-line prefer-const -- `headers` is reassigned
    let [status, headers, response] = (await rbProcCall(this._app, env)) as [
      number,
      Headers,
      RackBody,
    ];
    headers = new HEADERS_KLASS().merge(headers);

    if (this.isChrRequest(env)) {
      const encodedResponse = await this.encode(response);
      this.modifyHeadersBang(headers, encodedResponse);
      response = [encodedResponse];
    }
    return [status, headers, response];
  }

  isChrRequest(env: RackEnv): boolean {
    return (env["csshttprequest.chr"] ||=
      /\.chr$/m.test((env["PATH_INFO"] as string | undefined) ?? "") ||
      new Request(env).params["_format"] === "chr") as boolean;
  }

  /** @missingRailsArgs join — PERMANENT */
  async encode(body: RackBody): Promise<string> {
    const ary: string[] = [];
    for await (const part of body)
      ary.push(part instanceof Uint8Array ? strNew(part) : rbObjAsString(part));
    return Encoder.encode(ary.join(""));
  }

  modifyHeadersBang(headers: Headers, encodedResponse: string): null {
    headers.set("Content-Length", String(rbStrBytesize(encodedResponse)));
    headers.set("Content-Type", "text/css");
    return null;
  }
}

Rack.CSSHTTPRequest = CSSHTTPRequest;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    CSSHTTPRequest?: typeof CSSHTTPRequest;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CSSHTTPRequest, null, "Rack::CSSHTTPRequest"]]);
