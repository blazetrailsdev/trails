import {
  Rack,
  Static,
  type RackApp,
  type RackEnv,
  type RackResponse,
  type StaticOptions,
} from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

export class TryStatic {
  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _try: string[];
  /** @internal */
  private _static: Static;

  constructor(app: RackApp, options: StaticOptions & { try?: string[] }) {
    this._app = app;
    this._try = ["", ...(options.try ?? [])];
    this._static = new Static(async () => [404, {}, []], options);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const origPath = env["PATH_INFO"] as string;
    let found: RackResponse | null = null;
    for (const path of this._try) {
      const resp = await this._static.call(Object.assign(env, { PATH_INFO: origPath + path }));
      if (!(resp[0] >= 403 && resp[0] <= 405)) {
        found = resp;
        break;
      }
    }
    return (
      found ??
      ((await rbProcCall(this._app, Object.assign(env, { PATH_INFO: origPath }))) as RackResponse)
    );
  }
}

Rack.TryStatic = TryStatic;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    TryStatic?: typeof TryStatic;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TryStatic, null, "Rack::TryStatic"]]);
