import { Request, type RackEnv } from "@blazetrails/rack";

import { Base } from "./base.js";

export class RemoteReferrer extends Base {
  static {
    this.defaultReaction("deny");
  }

  override isAccepts(env: RackEnv): boolean {
    return this.isSafe(env) || this.referrer(env) === new Request(env).host;
  }
}
