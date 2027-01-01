import { isBlank } from "@blazetrails/activesupport";
import { DeviseController } from "@blazetrails/devise/app/controllers/devise-controller.js";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { WebAuthn } from "@blazetrails/webauthn";
import type { WebauthnCredentials } from "../../../models/webauthn-credential-authenticatable.js";
import { Devise } from "../../../namespaces.js";
import { ChallengeStoreAccess } from "../../../webauthn/challenge-store-access.js";
import { PendingTwoFactorSignIn } from "../../../webauthn/pending-two-factor-sign-in.js";

interface Resource {
  webauthnCredentials: WebauthnCredentials;
}

export interface SecurityKeyAuthenticationOptionsController
  extends ChallengeStoreAccess, PendingTwoFactorSignIn {}

export class SecurityKeyAuthenticationOptionsController extends DeviseController {
  static {
    include(this, ChallengeStoreAccess);
    include(this, PendingTwoFactorSignIn);

    if (rbObjRespondTo(this, "skipForgeryProtection")) this.skipForgeryProtection();

    this.beforeAction(":setResource");
  }

  /** @internal */
  declare protected _resource?: Resource;

  async create(): Promise<void> {
    const securityKeyAuthenticationOptions = WebAuthn.Credential.optionsForGet({
      allow: (await this._resource!.webauthnCredentials.pluck("external_id")) as string[],
      userVerification: "discouraged",
    });

    await this.challengeStore().write(
      "twoFactorAuthentication",
      securityKeyAuthenticationOptions.challenge(),
    );

    await this.render({ json: securityKeyAuthenticationOptions });
  }

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  protected override async setResource(newResource?: unknown): Promise<unknown> {
    if (newResource !== undefined && typeof newResource !== "function")
      return super.setResource(newResource);
    const signInAttempt = await this.twoFactorSignInAttemptFor(this.resourceName());
    if (isBlank(signInAttempt))
      kernelThrow("warden", { scope: this.resourceName(), message: ":sign_in_not_initiated" });

    return (this._resource = await (
      this.resourceClass() as { find(id: unknown): Promise<Resource> }
    ).find(signInAttempt!["id"]));
  }
}

constSet(
  Devise,
  "SecurityKeyAuthenticationOptionsController",
  SecurityKeyAuthenticationOptionsController,
);
