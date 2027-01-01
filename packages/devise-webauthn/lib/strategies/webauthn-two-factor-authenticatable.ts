import { isBlank, isPresent } from "@blazetrails/activesupport";
import "@blazetrails/devise";
import { Base } from "@blazetrails/devise/strategies/base.js";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Mapping } from "@blazetrails/devise/mapping.js";
import { Strategies } from "@blazetrails/warden";
import { WebAuthn, type PublicKeyCredentialWithAssertion } from "@blazetrails/webauthn";
import type {
  WebauthnCredentialRecord,
  WebauthnCredentials,
} from "../models/webauthn-credential-authenticatable.js";
import { Devise } from "../namespaces.js";
import { ChallengeStoreAccess } from "../webauthn/challenge-store-access.js";
import { PendingTwoFactorSignIn } from "../webauthn/pending-two-factor-sign-in.js";
import { PublicKeyCredentialParam } from "../webauthn/public-key-credential-param.js";

interface Resource {
  webauthn_id: string | null;
  webauthnCredentials: WebauthnCredentials;
  rememberMe?: unknown;
}

interface WebauthnTwoFactorAuthenticatableModel {
  skipSessionStorage: string[];
  findBy(conditions: { id: unknown }): Promise<Resource | null>;
}

export interface WebauthnTwoFactorAuthenticatable
  extends ChallengeStoreAccess, PublicKeyCredentialParam, PendingTwoFactorSignIn {}

export class WebauthnTwoFactorAuthenticatable extends Base {
  static {
    include(this, ChallengeStoreAccess);
    include(this, PublicKeyCredentialParam);
    include(this, PendingTwoFactorSignIn);
  }

  override async isValid(): Promise<boolean> {
    return (
      isPresent(this.publicKeyCredentialParam()) &&
      isPresent(await this.twoFactorSignInAttemptFor(this.scope!)) &&
      (await this.challengeStore().isPending("twoFactorAuthentication"))
    );
  }

  override isStore(): boolean {
    const to = this.mapping().to as Mapping["to"] & WebauthnTwoFactorAuthenticatableModel;
    return super.isStore() && !to.skipSessionStorage.includes("paramsAuth");
  }

  async authenticateBang(): Promise<void> {
    try {
      const expectedChallenge = await this.challengeStore().consume("twoFactorAuthentication");
      const credentialFromParams = WebAuthn.Credential.fromGet(this.publicKeyCredentialParam()!);
      const signInAttempt = (await this.twoFactorSignInAttemptFor(this.scope!))!;
      const resource = await this.resourceClass().findBy({ id: signInAttempt["id"] });
      const storedCredential = await resource?.webauthnCredentials.findBy({
        external_id: credentialFromParams.id,
      });

      if (isBlank(storedCredential)) return void this.failBang(":webauthn_credential_not_found");
      if (this.isUserHandleMismatch(credentialFromParams, resource!)) {
        return void this.failBang(":webauthn_credential_verification_failed");
      }

      await this.verifyCredential(credentialFromParams, storedCredential!, expectedChallenge);

      if (rbObjRespondTo(resource, "rememberMe="))
        resource!.rememberMe = signInAttempt["remember_me"];
      this.successBang(resource);

      await this.clearTwoFactorSignInAttempt(this.scope!);
    } catch (e) {
      if (!(e instanceof WebAuthn.Error)) throw e;
      this.failBang(":webauthn_credential_verification_failed");
    }
  }

  /** @internal */
  private async verifyCredential(
    credentialFromParams: PublicKeyCredentialWithAssertion,
    storedCredential: WebauthnCredentialRecord,
    expectedChallenge: string | null,
  ): Promise<void> {
    credentialFromParams.verify(expectedChallenge!, {
      publicKey: storedCredential.public_key,
      signCount: storedCredential.sign_count,
    });

    await storedCredential.updateBang({ sign_count: credentialFromParams.signCount() });
  }

  /** @internal */
  private isUserHandleMismatch(
    credentialFromParams: PublicKeyCredentialWithAssertion,
    resource: Resource,
  ): boolean {
    return (
      isPresent(credentialFromParams.userHandle()) &&
      credentialFromParams.userHandle() !== resource.webauthn_id
    );
  }

  /** @internal */
  private resourceClass(): WebauthnTwoFactorAuthenticatableModel {
    return this.mapping().to as Mapping["to"] & WebauthnTwoFactorAuthenticatableModel;
  }
}

constSet(Devise.Strategies, "WebauthnTwoFactorAuthenticatable", WebauthnTwoFactorAuthenticatable);

Strategies.add("webauthnTwoFactorAuthenticatable", WebauthnTwoFactorAuthenticatable);
