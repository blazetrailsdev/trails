import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbProgname, setArg0 } from "@blazetrails/ruby-compat/process-adapter";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";

export class ProcTitle {
  static readonly F = File;
  static readonly PROGNAME = ProcTitle.F.basename(rbProgname());

  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _appname: string;
  /** @internal */
  private _requests: number;

  constructor(app: RackApp) {
    this._app = app;
    this._appname =
      stringSplit(Dir.pwd(), "/")
        .reverse()
        .find((name) => !/^(\d+|current|releases)$/m.test(name)) ?? ProcTitle.PROGNAME;
    this._requests = 0;
    setArg0(`${ProcTitle.PROGNAME} [${this._appname}] init ...`);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const port = env["SERVER_PORT"];
    const [meth, path] = [env["REQUEST_METHOD"], env["PATH_INFO"]];
    this._requests += 1;
    setArg0(
      `${ProcTitle.PROGNAME} [${this._appname}/${rbObjAsString(port)}] (${this._requests}) ` +
        `${rbObjAsString(meth)} ${rbObjAsString(path)}`,
    );

    return (await rbProcCall(this._app, env)) as RackResponse;
  }
}

Rack.ProcTitle = ProcTitle;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    ProcTitle?: typeof ProcTitle;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ProcTitle, null, "Rack::ProcTitle"]]);
