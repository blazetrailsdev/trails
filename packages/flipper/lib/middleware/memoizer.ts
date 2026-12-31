import {
  Request,
  type RackApp,
  type RackEnv,
  type RackMiddleware,
  type RackResponse,
} from "@blazetrails/rack";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbObjRespondTo, rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { DSL } from "../dsl.js";
import type { FlipperInstance } from "./setup-env.js";

export type Preload = boolean | readonly string[] | null;

export interface MemoizerOptions {
  preload?: Preload | ((request: Request) => Preload | undefined | Promise<Preload | undefined>);
  if?: ((request: Request) => unknown) | null;
  unless?: ((request: Request) => unknown) | null;
  envKey?: string;
}

export class Memoizer {
  /** @internal */
  private _app: RackApp | RackMiddleware;
  /** @internal */
  private _opts: MemoizerOptions;
  /** @internal */
  private _envKey: string;

  constructor(app: RackApp | RackMiddleware, opts: MemoizerOptions = {}) {
    if (opts instanceof DSL || typeof opts === "function") {
      throw new RuntimeError(
        "Flipper::Middleware::Memoizer no longer initializes with a flipper instance or block. Read more at: https://git.io/vSo31.",
      );
    }

    this._app = app;
    this._opts = opts;
    this._envKey = Object.hasOwn(opts, "envKey") ? opts.envKey! : "flipper";
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);

    if (await this.isMemoize(request)) {
      return await this.memoizedCall(request);
    } else {
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }

  /** @internal */
  private async isMemoize(request: Request): Promise<boolean> {
    if (this._opts.if) {
      const result = await rbProcCall(this._opts.if, request);
      return result != null && result !== false;
    } else if (this._opts.unless) {
      const result = await rbProcCall(this._opts.unless, request);
      return !(result != null && result !== false);
    } else {
      return true;
    }
  }

  /** @internal */
  private async memoizedCall(request: Request): Promise<RackResponse> {
    const flipper = fetch(
      request.env,
      this._envKey,
      block(() => TopLevel.Flipper!),
    ) as FlipperInstance;

    if (flipper.isMemoizing()) {
      warn(
        "Flipper::Middleware::Memoizer appears to be running twice. Read how to resolve this at https://github.com/flippercloud/flipper/pull/523",
      );
      return (await rbProcCall(this._app, request.env)) as RackResponse;
    }

    try {
      flipper.memoize = true;

      let preload: Preload | undefined;
      if (!flipper.isPreload()) {
        preload = false;
      } else if (rbObjRespondTo(this._opts.preload, "call")) {
        preload = (await rbProcCall(this._opts.preload, request)) as Preload | undefined;
      } else {
        preload = this._opts.preload as Preload | undefined;
      }

      if (preload === true) await flipper.preloadAll();
      else if (Array.isArray(preload)) await flipper.preload(preload as readonly string[]);

      return (await rbProcCall(this._app, request.env)) as RackResponse;
    } finally {
      flipper.memoize = false;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Memoizer, null, "Flipper::Middleware::Memoizer"]]);
