import { RemoteIp } from "@blazetrails/actionpack";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import { constSet, rbProcCall, TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

// Thruster passes the client address in X-Forwarded-For, never in Forwarded, so
// a Forwarded header comes from the client. RemoteIp would trust it or, when it
// disagrees with X-Forwarded-For, raise IpSpoofAttackError and answer with a 500.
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
