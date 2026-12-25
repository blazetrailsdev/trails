import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";

export class Backstage {
  static readonly File = File;

  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _file: string;

  constructor(app: RackApp, path: string) {
    this._app = app;
    this._file = File.expandPath(path);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    if (File.isExist(this._file)) {
      const content = File.read(this._file);
      const length = String(rbStrBytesize(content));
      return [503, { "content-type": "text/html", "content-length": length }, [content]];
    } else {
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }
}

Rack.Backstage = Backstage;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Backstage?: typeof Backstage;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Backstage, null, "Rack::Backstage"]]);
