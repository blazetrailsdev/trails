import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

export class BounceFavicon {
  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    if (env["PATH_INFO"] === "/favicon.ico") {
      return [404, { "content-type": "text/html", "content-length": "0" }, []];
    } else {
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }
}

Rack.BounceFavicon = BounceFavicon;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    BounceFavicon?: typeof BounceFavicon;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => BounceFavicon, null, "Rack::BounceFavicon"]]);
