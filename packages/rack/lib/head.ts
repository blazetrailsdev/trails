import type { RackHeaders } from "./index.js";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import type { Method } from "@blazetrails/ruby-compat/method";
import { REQUEST_METHOD, HEAD as HEAD_METHOD } from "./constants.js";
import type { RackApp } from "./mock-request.js";
import { Rack } from "./namespaces.js";

export class Head {
  private app: RackApp | Method;

  constructor(app: RackApp | Method) {
    this.app = app;
  }

  async call(env: Record<string, any>): Promise<[number, RackHeaders, any]> {
    const response = await (rbProcCall(this.app, env) as ReturnType<RackApp>);
    const [, , body] = response;

    if (env[REQUEST_METHOD] === HEAD_METHOD) {
      if (rbObjRespondTo(body, "close")) await body.close();
      response[2] = [];
    }

    return response;
  }
}

Rack.Head = Head;
