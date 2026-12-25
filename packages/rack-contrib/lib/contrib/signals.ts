import {
  Rack,
  type RackApp,
  type RackBody,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { trap } from "@blazetrails/ruby-compat/process-adapter";

type Handler = (signal: number) => unknown;

export class BodyWithCallback {
  /** @internal */
  private _body: RackBody;
  /** @internal */
  private _callback: () => unknown;

  constructor(body: RackBody, callback: () => unknown) {
    [this._body, this._callback] = [body, callback];
  }

  async each(block: (chunk: string | Uint8Array) => unknown): Promise<unknown> {
    for await (const chunk of this._body) await block(chunk);
    return this._callback();
  }

  /** @noRailsEquivalent PERMANENT */
  async *[Symbol.asyncIterator](): AsyncGenerator<string | Uint8Array> {
    yield* this._body;
    await this._callback();
  }

  async close(): Promise<void> {
    if (rbObjRespondTo(this._body, "close")) {
      await (this._body as unknown as { close(): unknown }).close();
    }
  }
}

export class Signals {
  static readonly BodyWithCallback = BodyWithCallback;

  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _processing: boolean;
  /** @internal */
  private _whenReady: (() => unknown) | null;

  constructor(app: RackApp, block: (this: Signals, signals: Signals) => void) {
    this._app = app;
    this._processing = false;
    this._whenReady = null;
    block.call(this, this);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    let response: RackResponse;
    try {
      [this._processing, this._whenReady] = [true, null];
      const [status, headers, appBody] = (await rbProcCall(this._app, env)) as RackResponse;
      let body = appBody;

      const handler = this._whenReady as (() => unknown) | null;
      if (handler != null) {
        body = new BodyWithCallback(body, handler);
        this._whenReady = null;
      }
      response = [status, headers, body];
    } finally {
      this._processing = false;
    }

    return response;
  }

  trapWhenReady(signal: number | string, handler: Handler): ReturnType<typeof trap> {
    const whenReadyHandler = (signal: number): void => {
      if (this._processing) {
        this._whenReady = () => handler(signal);
      } else {
        handler(signal);
      }
    };
    return trap(signal, whenReadyHandler);
  }
}

Rack.Signals = Signals;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Signals?: typeof Signals;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Signals, null, "Rack::Signals"],
  [() => BodyWithCallback, null, "Rack::Signals::BodyWithCallback"],
]);
