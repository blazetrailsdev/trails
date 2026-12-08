import type { RackEnv } from "@blazetrails/rack";

import { AuthenticityToken } from "./authenticity-token.js";

export class FormToken extends AuthenticityToken {
  override async isAccepts(env: RackEnv): Promise<unknown> {
    return env["HTTP_X_REQUESTED_WITH"] === "XMLHttpRequest" || super.isAccepts(env);
  }
}
