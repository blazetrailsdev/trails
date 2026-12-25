import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { GC } from "@blazetrails/ruby-compat/gc";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

export class GarbageCollector {
  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    try {
      return (await rbProcCall(this._app, env)) as RackResponse;
    } finally {
      GC.start();
    }
  }
}

Rack.GarbageCollector = GarbageCollector;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    GarbageCollector?: typeof GarbageCollector;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => GarbageCollector, null, "Rack::GarbageCollector"]]);
