import { Rack, Request, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

export class TimeZone {
  static readonly Javascript = `    function setTimezoneCookie() {
      var offset = (new Date()).getTimezoneOffset()
      var date = new Date();
      date.setTime(date.getTime()+3600000);
      document.cookie = "utc_offset="+offset+"; expires="+date.toGMTString();+"; path=/";
    }
`;

  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);
    const utcOffset = hashAref(request.cookies, "utc_offset");
    if (utcOffset != null) {
      env["rack.timezone.utc_offset"] = 0 - Number(toI(utcOffset)) * 60;
    }

    return (await rbProcCall(this._app, env)) as RackResponse;
  }
}

Rack.TimeZone = TimeZone;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    TimeZone?: typeof TimeZone;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TimeZone, null, "Rack::TimeZone"]]);
