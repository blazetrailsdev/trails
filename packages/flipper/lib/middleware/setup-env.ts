import type { RackApp, RackEnv, RackMiddleware, RackResponse } from "@blazetrails/rack";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo, rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import type { DSL } from "../dsl.js";
import type { Flipper } from "../flipper.js";
import type { NamedProxy } from "../named-proxy.js";

export type FlipperInstance = DSL | NamedProxy | typeof Flipper;

export class SetupEnv {
  /** @internal */
  private _app: RackApp | RackMiddleware;
  /** @internal */
  private _envKey: string;
  /** @internal */
  private _flipperBlock?: () => FlipperInstance;
  /** @internal */
  private _flipper?: FlipperInstance;

  constructor(
    app: RackApp | RackMiddleware,
    flipperOrBlock: FlipperInstance | (() => FlipperInstance) | null = null,
    options: { envKey?: string } = {},
  ) {
    this._app = app;
    this._envKey = Object.hasOwn(options, "envKey") ? options.envKey! : "flipper";

    if (flipperOrBlock !== TopLevel.Flipper && rbObjRespondTo(flipperOrBlock, "call")) {
      this._flipperBlock = flipperOrBlock as () => FlipperInstance;
    } else {
      this._flipper = (flipperOrBlock as FlipperInstance | null) ?? TopLevel.Flipper!;
    }
  }

  async call(env: RackEnv): Promise<RackResponse> {
    return await rbObjDup(this).callBang(env);
  }

  async callBang(env: RackEnv): Promise<RackResponse> {
    env[this._envKey] ??= this.flipper;
    return (await rbProcCall(this._app, env)) as RackResponse;
  }

  /** @internal */
  private get flipper(): FlipperInstance {
    return (this._flipper ??= rbProcCall(this._flipperBlock!) as FlipperInstance);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SetupEnv, null, "Flipper::Middleware::SetupEnv"]]);
