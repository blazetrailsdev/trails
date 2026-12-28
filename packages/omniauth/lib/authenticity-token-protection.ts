import type { RackEnv } from "@blazetrails/rack";
import { AuthenticityToken } from "@blazetrails/rack-protection";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { OmniAuth } from "./omniauth.js";

export class AuthenticityError extends StandardError {}

export class AuthenticityTokenProtection extends AuthenticityToken {
  constructor(options: Record<string, unknown> = {}) {
    super(null, options);
  }

  static call(env: RackEnv): Promise<unknown> {
    return new this().callBang(env);
  }

  async callBang(env: RackEnv): Promise<unknown> {
    const accepts = await this.isAccepts(env);
    if (accepts != null && accepts !== false) return null;

    await this.instrument(env);
    return this.react(env);
  }

  declare call: AuthenticityToken["call"];

  /** @internal */
  override deny(_env: RackEnv): never {
    OmniAuth.logger().warn(`Attack prevented by ${rbModName(this.constructor)}`);
    throw new AuthenticityError(fetch<string>(this.options, "message"));
  }

  /** @internal */
  declare defaultReaction: AuthenticityTokenProtection["deny"];
}

AuthenticityTokenProtection.prototype.call = AuthenticityTokenProtection.prototype
  .callBang as AuthenticityToken["call"];
AuthenticityTokenProtection.prototype.defaultReaction = AuthenticityTokenProtection.prototype.deny;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AuthenticityError, null, "OmniAuth::AuthenticityError"],
  [() => AuthenticityTokenProtection, null, "OmniAuth::AuthenticityTokenProtection"],
]);
