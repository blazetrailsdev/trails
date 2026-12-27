import { RemoteIp } from "@blazetrails/actionpack";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import { constSet, rbProcCall, TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

export class DropForwardedHeader {
  private app: RackApp;

  constructor(app: RackApp) {
    this.app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    delete env["HTTP_FORWARDED"];
    return (await rbProcCall(this.app, env)) as RackResponse;
  }
}

constSet(TopLevel, "DropForwardedHeader", DropForwardedHeader);

Trails.application.config.middleware.insertBefore(RemoteIp, DropForwardedHeader);
