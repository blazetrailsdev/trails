import { rbProcCall } from "@blazetrails/ruby-compat/object";

type Env = Record<string, unknown>;

export class PhonySession {
  /** @internal */
  declare app: unknown;
  /** @internal */
  declare session: unknown;

  constructor(app: unknown) {
    this.app = app;
  }

  call(env: Env): unknown {
    this.session ??= env["rack.session"] ?? {};
    env["rack.session"] = this.session;
    return rbProcCall(this.app, env);
  }
}
