import { rbProcCall } from "@blazetrails/ruby-compat/object";

type Env = Record<string, unknown>;

export class PhonySession {
  /** @internal */
  _app: unknown;
  /** @internal */
  _session: unknown;

  constructor(app: unknown) {
    this._app = app;
  }

  call(env: Env): unknown {
    this._session ??= env["rack.session"] ?? {};
    env["rack.session"] = this._session;
    return rbProcCall(this._app, env);
  }
}
