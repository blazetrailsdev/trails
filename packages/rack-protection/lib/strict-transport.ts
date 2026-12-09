import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";

import { Base } from "./base.js";

export class StrictTransport extends Base {
  static {
    this.defaultOptions({ maxAge: 31_536_000, includeSubdomains: false, preload: false });
  }

  /** @internal */
  protected _strictTransport?: string;

  strictTransport(): string {
    return (this._strictTransport ||= (() => {
      let strictTransport = `max-age=${rbObjAsString(this.options.maxAge)}`;
      const includeSubdomains = this.options.includeSubdomains;
      if (includeSubdomains != null && includeSubdomains !== false) {
        strictTransport += "; includeSubDomains";
      }
      const preload = this.options.preload;
      if (preload != null && preload !== false) strictTransport += "; preload";
      return strictTransport;
    })());
  }

  override async call(env: RackEnv): Promise<RackResponse> {
    const [status, headers, body] = (await rbProcCall(this.app, env)) as RackResponse;
    const current = hashAref(headers, "strict-transport-security");
    if (current == null || current === false) {
      hashAset(headers, "strict-transport-security", this.strictTransport());
    }
    return [status, headers, body];
  }
}
