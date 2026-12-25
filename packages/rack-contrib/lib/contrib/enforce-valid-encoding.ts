import { Rack, Utils, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";
import { bytes, strNew } from "@blazetrails/ruby-compat/string/bytes";
import { isAsciiOnly, isValidEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

export class EnforceValidEncoding {
  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  /** @missingRailsArgs valid_encoding? — PERMANENT */
  async call(env: RackEnv): Promise<RackResponse> {
    const fullPath = strNew([
      ...b(Object.hasOwn(env, "PATH_INFO") ? (env["PATH_INFO"] as string) : ""),
      ...b(Object.hasOwn(env, "QUERY_STRING") ? (env["QUERY_STRING"] as string) : ""),
    ]);
    if (
      isAsciiOnly(fullPath) &&
      isValidEncoding(Uint8Array.from(bytes(Utils.unescape(fullPath))), "UTF-8")
    ) {
      return (await rbProcCall(this._app, env)) as RackResponse;
    } else {
      return [400, { "content-type": "text/plain" }, ["Bad Request"]];
    }
  }
}

Rack.EnforceValidEncoding = EnforceValidEncoding;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    EnforceValidEncoding?: typeof EnforceValidEncoding;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EnforceValidEncoding, null, "Rack::EnforceValidEncoding"]]);
