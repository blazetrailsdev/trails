import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";

import { Base } from "./base.js";

export class XSSHeader extends Base {
  static {
    this.defaultOptions({ xssMode: "block", nosniff: true });
  }

  override async call(env: RackEnv): Promise<RackResponse> {
    const [status, headers, body] = (await rbProcCall(this.app, env)) as RackResponse;
    if (this.isHtml(headers)) {
      const protection = hashAref(headers, "x-xss-protection");
      if (protection == null || protection === false) {
        hashAset(headers, "x-xss-protection", `1; mode=${rbObjAsString(this.options.xssMode)}`);
      }
    }
    const nosniff = this.options.nosniff;
    if (nosniff != null && nosniff !== false) {
      const contentTypeOptions = hashAref(headers, "x-content-type-options");
      if (contentTypeOptions == null || contentTypeOptions === false) {
        hashAset(headers, "x-content-type-options", "nosniff");
      }
    }
    return [status, headers, body];
  }
}
