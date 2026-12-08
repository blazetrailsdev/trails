import { Request, type RackEnv } from "@blazetrails/rack";

import { AuthenticityToken } from "./authenticity-token.js";

export class RemoteToken extends AuthenticityToken {
  static {
    this.defaultReaction("deny");
  }

  override isAccepts(env: RackEnv): unknown {
    const accepts = super.isAccepts(env);
    if (accepts != null && accepts !== false) return accepts;
    return this.referrer(env) === new Request(env).host;
  }
}
