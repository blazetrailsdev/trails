import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

import { Base } from "./base.js";

export class FrameOptions extends Base {
  static {
    this.defaultOptions({ frameOptions: ":sameorigin" });
  }

  /** @internal */
  protected _frameOptions?: string;

  frameOptions(): string {
    return (this._frameOptions ||= (() => {
      let frameOptions = this.options.frameOptions;
      if (isSymbol(frameOptions)) frameOptions = symbolToS(this.options.frameOptions).toUpperCase();
      return frameOptions as string;
    })());
  }

  override async call(env: RackEnv): Promise<RackResponse> {
    const [status, headers, body] = (await rbProcCall(this.app, env)) as RackResponse;
    if (this.isHtml(headers)) {
      const current = hashAref(headers, "x-frame-options");
      if (current == null || current === false) {
        hashAset(headers, "x-frame-options", this.frameOptions());
      }
    }
    return [status, headers, body];
  }
}
