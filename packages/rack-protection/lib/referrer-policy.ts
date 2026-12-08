import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

import { Base } from "./base.js";

export class ReferrerPolicy extends Base {
  static {
    this.defaultOptions({ referrerPolicy: "strict-origin-when-cross-origin" });
  }

  override async call(env: RackEnv): Promise<RackResponse> {
    const [status, headers, body] = (await rbProcCall(this.app, env)) as RackResponse;
    const current = hashAref(headers, "referrer-policy");
    if (current == null || current === false) {
      hashAset(headers, "referrer-policy", this.options.referrerPolicy);
    }
    return [status, headers, body];
  }
}
