import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import { Trails } from "../trails.js";

export class SilenceRequest {
  private app: RackApp | { call: RackApp };
  private path: string | RegExp;

  constructor(app: RackApp | { call: RackApp }, { path }: { path: string | RegExp }) {
    this.app = app;
    this.path = path;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    if (rbEqq(this.path, env["PATH_INFO"])) {
      return Trails.logger!.silence(undefined, () =>
        rbProcCall(this.app, env),
      ) as Promise<RackResponse>;
    } else {
      return rbProcCall(this.app, env) as Promise<RackResponse>;
    }
  }
}
