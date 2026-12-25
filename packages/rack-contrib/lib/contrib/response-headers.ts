import { Headers, Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

const HEADERS_KLASS = Headers;

export class ResponseHeaders {
  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _block: (headers: Headers) => unknown;

  constructor(app: RackApp, block: (headers: Headers) => unknown) {
    this._app = app;
    this._block = block;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const response = (await rbProcCall(this._app, env)) as RackResponse;
    const headers = new HEADERS_KLASS().merge(response[1] as Headers);
    await this._block(headers);
    response[1] = headers;
    return response;
  }
}

Rack.ResponseHeaders = ResponseHeaders;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    ResponseHeaders?: typeof ResponseHeaders;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ResponseHeaders, null, "Rack::ResponseHeaders"]]);
