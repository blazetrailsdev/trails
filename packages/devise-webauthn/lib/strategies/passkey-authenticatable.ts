import { isBlank, isPlainObject, isPresent } from "@blazetrails/activesupport";
import "@blazetrails/devise";
import { Base } from "@blazetrails/devise/strategies/base.js";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import type { Mapping } from "@blazetrails/devise/mapping.js";
import { Strategies } from "@blazetrails/warden";
import { WebAuthn, type PublicKeyCredentialWithAssertion } from "@blazetrails/webauthn";
import type {
  WebauthnCredentialRecord,
  WebauthnCredentials,
} from "../models/webauthn-credential-authenticatable.js";
import { Devise } from "../namespaces.js";
import { ChallengeStoreAccess } from "../webauthn/challenge-store-access.js";
import { PublicKeyCredentialParam } from "../webauthn/public-key-credential-param.js";

interface Resource {
  passkeys: WebauthnCredentials;
  rememberMe?: unknown;
}

interface PasskeyAuthenticatableModel {
  skipSessionStorage: string[];
  findBy(conditions: { webauthn_id: string | null }): Promise<Resource | null>;
}

export interface PasskeyAuthenticatable extends ChallengeStoreAccess, PublicKeyCredentialParam {}

export class PasskeyAuthenticatable extends Base {
  static {
    include(this, ChallengeStoreAccess);
    include(this, PublicKeyCredentialParam);
  }

  override async isValid(): Promise<boolean> {
    return (
      rtest(this.env["devise.allow_params_authentication"]) &&
      isPresent(this.publicKeyCredentialParam()) &&
      (await this.challengeStore().isPending("passkeyAuthentication"))
    );
  }

  override isStore(): boolean {
    const to = this.mapping().to as Mapping["to"] & PasskeyAuthenticatableModel;
    return super.isStore() && !to.skipSessionStorage.includes("paramsAuth");
  }

  async authenticateBang(): Promise<void> {
    try {
      const expectedChallenge = await this.challengeStore().consume("passkeyAuthentication");
      const passkeyFromParams = WebAuthn.Credential.fromGet(this.publicKeyCredentialParam()!);

      if (passkeyFromParams.userHandle() == null) return void this.failBang(":passkey_not_found");

      const resource = await this.resourceClass().findBy({
        webauthn_id: passkeyFromParams.userHandle(),
      });
      const storedPasskey = await resource?.passkeys.findBy({ external_id: passkeyFromParams.id });

      if (isBlank(storedPasskey)) return void this.failBang(":passkey_not_found");

      await this.verifyPasskeys(passkeyFromParams, storedPasskey!, expectedChallenge);

      this.rememberMe(resource!);
      this.successBang(resource);
    } catch (e) {
      if (!(e instanceof WebAuthn.Error)) throw e;
      this.failBang(":passkey_verification_failed");
    }
  }

  /** @internal */
  private async verifyPasskeys(
    passkeyFromParams: PublicKeyCredentialWithAssertion,
    storedPasskey: WebauthnCredentialRecord,
    expectedChallenge: string | null,
  ): Promise<void> {
    passkeyFromParams.verify(expectedChallenge!, {
      publicKey: storedPasskey.public_key,
      signCount: storedPasskey.sign_count,
      userVerification: true,
    });

    await storedPasskey.updateBang({ sign_count: passkeyFromParams.signCount() });
  }

  /** @internal */
  private rememberMe(resource: Resource): void {
    if (rbObjRespondTo(resource, "rememberMe=")) resource.rememberMe = this.isRememberMe();
  }

  /** @internal */
  private isRememberMe(): boolean {
    return (
      isPlainObject(this.paramsAuthHash()) &&
      Devise.TRUE_VALUES.includes(this.paramsAuthHash()!.rememberMe)
    );
  }

  /** @internal */
  private paramsAuthHash(): Record<string, unknown> | undefined {
    return this.params()[this.scope!] as Record<string, unknown> | undefined;
  }

  /** @internal */
  private resourceClass(): PasskeyAuthenticatableModel {
    return this.mapping().to as Mapping["to"] & PasskeyAuthenticatableModel;
  }
}

constSet(Devise.Strategies, "PasskeyAuthenticatable", PasskeyAuthenticatable);

Strategies.add("passkeyAuthenticatable", PasskeyAuthenticatable);
