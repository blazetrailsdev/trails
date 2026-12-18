import { AbstractController, ActionController, ActionDispatch } from "@blazetrails/actionpack";
import type { RackEnv } from "@blazetrails/rack";
import { delegate, include } from "@blazetrails/activesupport";
import { rbObjDup } from "@blazetrails/ruby-compat/include";

export interface TokenVerifier {
  /** @internal */
  isVerifiedRequest(): Promise<boolean>;
}

export class TokenVerifier {
  static config() {
    return ActionController.Base.config();
  }

  /** @inlinedFrom ActionController::RequestForgeryProtection#initialize rails/v8.1.4.1/actionpack/lib/action_controller/metal/request_forgery_protection.rb:373-376 */
  constructor() {
    this._markedForSameOriginVerification = null;
  }

  config() {
    return (this.constructor as typeof TokenVerifier).config();
  }

  async call(env: RackEnv): Promise<void> {
    return rbObjDup(this)._call(env);
  }

  async _call(env: RackEnv): Promise<void> {
    this.request = new ActionDispatch.Request({ ...env });

    if (!(await this.isVerifiedRequest())) {
      throw new ActionController.InvalidAuthenticityToken();
    }
  }

  /** @internal */
  declare _markedForSameOriginVerification: boolean | null;

  /** @internal */
  declare request: InstanceType<typeof ActionDispatch.Request>;
}

include(TokenVerifier, AbstractController.Helpers);
include(TokenVerifier, AbstractController.Callbacks);
include(TokenVerifier, ActionController.RequestForgeryProtection);

delegate.call(TokenVerifier.prototype, "params", "session", { to: "request" });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TokenVerifier, null, "OmniAuth::TrailsCsrfProtection::TokenVerifier"]]);
