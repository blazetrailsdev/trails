import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";

export class LighttpdScriptNameFix {
  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    env["PATH_INFO"] = rbObjAsString(env["SCRIPT_NAME"]) + rbObjAsString(env["PATH_INFO"]);
    env["SCRIPT_NAME"] = "";
    return (await rbProcCall(this._app, env)) as RackResponse;
  }
}

Rack.LighttpdScriptNameFix = LighttpdScriptNameFix;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    LighttpdScriptNameFix?: typeof LighttpdScriptNameFix;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LighttpdScriptNameFix, null, "Rack::LighttpdScriptNameFix"]]);
