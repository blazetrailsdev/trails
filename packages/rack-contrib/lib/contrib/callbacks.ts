import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

type Middleware = new (...args: never[]) => { call(arg: never): unknown };
type Block = (...args: never[]) => unknown;

export class Callbacks {
  /** @internal */
  private _before: object[];
  /** @internal */
  private _after: object[];
  /** @internal */
  private _app: RackApp | null = null;

  constructor(block?: (this: Callbacks, callbacks: Callbacks) => void) {
    this._before = [];
    this._after = [];
    if (block !== undefined) block.call(this, this);
  }

  before(middleware: Middleware, ...args: unknown[] | [...unknown[], Block]): object[] {
    const block = rbBlockGivenP(args[args.length - 1]) ? args.pop() : undefined;
    if (block !== undefined) {
      this._before.push(new middleware(...(args as never[]), block as never));
    } else {
      this._before.push(new middleware(...(args as never[])));
    }
    return this._before;
  }

  after(middleware: Middleware, ...args: unknown[] | [...unknown[], Block]): object[] {
    const block = rbBlockGivenP(args[args.length - 1]) ? args.pop() : undefined;
    if (block !== undefined) {
      this._after.push(new middleware(...(args as never[]), block as never));
    } else {
      this._after.push(new middleware(...(args as never[])));
    }
    return this._after;
  }

  run(app: RackApp): RackApp {
    return (this._app = app);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    for (const c of this._before) await rbProcCall(c, env);

    const response = (await rbProcCall(this._app, env)) as RackResponse;

    let r = response;
    for (const c of this._after) r = (await rbProcCall(c, r)) as RackResponse;
    return r;
  }
}

Rack.Callbacks = Callbacks;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Callbacks?: typeof Callbacks;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Callbacks, null, "Rack::Callbacks"]]);
