import type { ActionDispatch } from "@blazetrails/actionpack";
import type { Mapping } from "@blazetrails/devise/mapping.js";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Devise } from "../namespaces.js";
import { TwoFactorToken, type SignInAttempt } from "./two-factor-token.js";

type Request = InstanceType<typeof ActionDispatch.Request>;
type Host = PendingTwoFactorSignIn & { request: object };

export class PendingTwoFactorSignIn {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  _twoFactorSignInAttempts?: Record<string, SignInAttempt | null> | null;

  /** @internal */
  async startTwoFactorSignInAttemptFor(
    this: Host,
    resource: { id: unknown },
    { scope, rememberMe }: { scope: string; rememberMe: boolean },
  ): Promise<string> {
    const token = TwoFactorToken.generate(resource, { scope, rememberMe });
    if (this.isTwoFactorTokenStoredInSession(scope))
      await (this.request as Request).session.set("two_factor_token", token);
    return token;
  }

  /** @internal */
  async twoFactorSignInAttemptFor(this: Host, scope: string): Promise<SignInAttempt | null> {
    this._twoFactorSignInAttempts ??= {};
    if (Object.hasOwn(this._twoFactorSignInAttempts, scope))
      return this._twoFactorSignInAttempts[scope];

    return (this._twoFactorSignInAttempts[scope] = TwoFactorToken.read(
      await this.receivedTwoFactorToken(scope),
      { scope },
    ));
  }

  /** @internal */
  async clearTwoFactorSignInAttempt(this: Host, scope: string): Promise<void> {
    this._twoFactorSignInAttempts = null;
    if (this.isTwoFactorTokenStoredInSession(scope))
      await (this.request as Request).session.delete("two_factor_token");
  }

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  async receivedTwoFactorToken(this: Host, scope: string): Promise<unknown> {
    if (this.isTwoFactorTokenStoredInSession(scope)) {
      return await (this.request as Request).session.get("two_factor_token");
    } else {
      return (this.request as Request).requestParameters["twoFactorToken"];
    }
  }

  /** @internal */
  isTwoFactorTokenStoredInSession(this: Host, scope: string): boolean {
    return (
      !rtest((this.request as Request).env["devise.skip_storage"]) &&
      !(
        Devise.mappings[scope].to as Mapping["to"] & { skipSessionStorage: string[] }
      ).skipSessionStorage.includes("paramsAuth")
    );
  }
}

constSet(Devise.Webauthn, "PendingTwoFactorSignIn", PendingTwoFactorSignIn);
