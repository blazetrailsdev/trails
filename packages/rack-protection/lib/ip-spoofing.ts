import type { RackEnv } from "@blazetrails/rack";
import { strip } from "@blazetrails/ruby-compat/string/method-table";

import { stringSplit } from "@blazetrails/ruby-compat/string/split";

import { Base } from "./base.js";

export class IPSpoofing extends Base {
  static {
    this.defaultReaction("deny");
  }

  override isAccepts(env: RackEnv): boolean {
    if (!("HTTP_X_FORWARDED_FOR" in env)) return true;

    const ips = stringSplit(env["HTTP_X_FORWARDED_FOR"] as string, ",").map((ip) => strip(ip));
    if ("HTTP_CLIENT_IP" in env && !ips.includes(env["HTTP_CLIENT_IP"] as string)) return false;
    if ("HTTP_X_REAL_IP" in env && !ips.includes(env["HTTP_X_REAL_IP"] as string)) return false;

    return true;
  }
}
