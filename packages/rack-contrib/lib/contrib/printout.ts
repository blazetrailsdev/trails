import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { rbInspect, rbProcCall } from "@blazetrails/ruby-compat/object";

export class Printout {
  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    STDOUT.puts("**********\n Environment\n **************");
    STDOUT.puts(rbInspect(env));

    STDOUT.puts("**********\n Response\n **************");
    const response = (await rbProcCall(this._app, env)) as RackResponse;
    STDOUT.puts(rbInspect(response));

    STDOUT.puts("**********\n Response contents\n **************");
    for await (const chunk of response[2]) {
      STDOUT.puts(chunk);
    }
    STDOUT.puts("\n \n");
    return response;
  }
}

Rack.Printout = Printout;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Printout?: typeof Printout;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Printout, null, "Rack::Printout"]]);
