import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class TokenValidationError extends StandardError {
  readonly errorReason: string;

  constructor(msg: string) {
    super(msg);
    this.errorReason = msg;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TokenValidationError, null, "OmniAuth::Auth0::TokenValidationError"]]);
