import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

export class Evil {
  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    return (await kernelCatch(":response", () => rbProcCall(this._app, env))) as RackResponse;
  }
}

Rack.Evil = Evil;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Evil?: typeof Evil;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Evil, null, "Rack::Evil"]]);
