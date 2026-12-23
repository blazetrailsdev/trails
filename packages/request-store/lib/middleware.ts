import { BodyProxy, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { RequestStore } from "./request-store.js";

export class Middleware {
  private app: RackApp | { call: RackApp };

  constructor(app: RackApp | { call: RackApp }) {
    this.app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    let returned = false;
    try {
      RequestStore.beginBang();

      const [status, headers, body] = await (rbProcCall(this.app, env) as Promise<RackResponse>);

      const proxy = new BodyProxy(body, () => {
        RequestStore.endBang();
        RequestStore.clearBang();
      });

      returned = true;

      return [status, headers, proxy];
    } finally {
      if (!returned) {
        RequestStore.endBang();
        RequestStore.clearBang();
      }
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Middleware, null, "RequestStore::Middleware"]]);
