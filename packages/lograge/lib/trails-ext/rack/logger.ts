import { LogSubscriber } from "@blazetrails/activesupport";
import { BodyProxy, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import * as Rack from "@blazetrails/trailties/rack/logger";

/** @internal */
rbModDefineMethod(
  Rack.Logger,
  "callApp",
  async function (this: Rack.Logger, ...args: unknown[]): Promise<RackResponse> {
    try {
      const env = args.at(-1) as RackEnv;
      const app = (this as unknown as { app: RackApp | { call: RackApp } }).app;
      const [status, headers, body] = await (rbProcCall(app, env) as Promise<RackResponse>);
      return [status, headers, new BodyProxy(body, () => {})];
    } finally {
      LogSubscriber.flushAllBang();
    }
  },
);

rbModDefineMethod(
  Rack.Logger,
  "beforeDispatch",
  function (this: Rack.Logger, _env: RackEnv): void {},
);
