import { camelize, constantize } from "@blazetrails/activesupport";
import {
  DeviseController,
  type DeviseAssigns,
} from "@blazetrails/devise/app/controllers/devise-controller.js";
import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { WebAuthn } from "@blazetrails/webauthn";
import type {
  WebauthnCredentialRecord,
  WebauthnCredentials,
} from "../../../models/webauthn-credential-authenticatable.js";
import { Devise } from "../../../namespaces.js";
import { ChallengeStoreAccess } from "../../../webauthn/challenge-store-access.js";
import { CredentialProperties } from "../../../webauthn/credential-properties.js";
import {
  PublicKeyCredentialParam,
  type PublicKeyCredentialJSON,
} from "../../../webauthn/public-key-credential-param.js";

interface Resource {
  secondFactorWebauthnCredentials: WebauthnCredentials;
}

export interface SecondFactorWebauthnCredentialsController
  extends ChallengeStoreAccess, PublicKeyCredentialParam, CredentialProperties {}

export class SecondFactorWebauthnCredentialsController extends DeviseController {
  static {
    include(this, ChallengeStoreAccess);
    include(this, PublicKeyCredentialParam);
    include(this, CredentialProperties);

    this.beforeAction(":authenticateScopeBang");
  }

  new(): unknown {
    return null;
  }

  async create(): Promise<void> {
    try {
      const securityKey = await this.verifyAndSaveSecurityKey(this.publicKeyCredentialParam());

      if (securityKey.isPersisted()) {
        await this.setFlashMessageBang("notice", "security_key_created");
      } else {
        await this.setFlashMessageBang("alert", "webauthn_credential_verification_failed", {
          scope: "devise.failure",
        });
      }
      if (securityKey.isPersisted() && !this.isNavigationalFormat()) {
        await this.head(":created");
      } else {
        await this.respondWithNavigational(
          securityKey,
          { location: () => this.afterCreatePath() },
          rbBlock(() => this.redirectTo(this.afterCreatePath())),
        );
      }
    } finally {
      await this.challengeStore().consume("securityKeyRegistration");
    }
  }

  async update(): Promise<void> {
    const securityKey = await (this.resource() as Resource).secondFactorWebauthnCredentials.find(
      this.params.get("id"),
    );

    if (
      this.isPromotable(securityKey) &&
      (await securityKey.update({ authentication_factor: 0 }))
    ) {
      await this.setFlashMessageBang("notice", "security_key_promoted");
    } else {
      this.addSecurityKeyPromotionError(securityKey);
      await this.setFlashMessageBang("alert", "security_key_promotion_failed", {
        scope: "devise.failure",
      });
    }
    await this.respondWithNavigational(
      securityKey,
      rbBlock(() => this.redirectTo(this.afterUpdatePath())),
    );
  }

  async destroy(): Promise<void> {
    const securityKey = await (this.resource() as Resource).secondFactorWebauthnCredentials.find(
      this.params.get("id"),
    );

    if (await securityKey.destroy()) {
      await this.setFlashMessageBang("notice", "security_key_deleted");
    } else {
      await this.setFlashMessageBang("alert", "security_key_deletion_failed", {
        scope: "devise.failure",
      });
    }
    await this.respondWithNavigational(
      securityKey,
      rbBlock(() => this.redirectTo(this.afterDestroyPath())),
    );
  }

  /** @internal */
  private async authenticateScopeBang(): Promise<void> {
    const name = camelize(this.resourceName());
    await rbFSend(this, `authenticate${name}Bang`, { force: true });
    this.setResource(await rbFSend(this, `current${name}`));
  }

  /** @internal */
  protected async verifyAndSaveSecurityKey(
    publicKeyCredential: PublicKeyCredentialJSON | null,
  ): Promise<WebauthnCredentialRecord> {
    if (publicKeyCredential == null) return this.securityKeyWithVerificationError();

    try {
      const securityKeyFromParams = WebAuthn.Credential.fromCreate(publicKeyCredential);
      securityKeyFromParams.verify(
        (await this.challengeStore().consume("securityKeyRegistration"))!,
      );

      return await (this.resource() as Resource).secondFactorWebauthnCredentials.create({
        name: this.params.get("name"),
        ...this.credentialRecordAttributes(securityKeyFromParams),
      });
    } catch (e) {
      if (!(e instanceof WebAuthn.Error)) throw e;
      return this.securityKeyWithVerificationError();
    }
  }

  /** @internal */
  private isPromotable(securityKey: WebauthnCredentialRecord): boolean {
    return securityKey.hasDiscoverable && securityKey.hasUv_initialized;
  }

  /** @internal */
  private addSecurityKeyPromotionError(securityKey: WebauthnCredentialRecord): void {
    securityKey.errors.add(
      "base",
      this.findMessage("security_key_promotion_failed", { scope: "devise.failure" }) as string,
    );
  }

  /** @internal */
  private securityKeyWithVerificationError(): WebauthnCredentialRecord {
    const securityKey = new (
      constantize("WebauthnCredential") as new () => WebauthnCredentialRecord
    )();
    securityKey.errors.add(
      "base",
      this.findMessage("webauthn_credential_verification_failed", {
        scope: "devise.failure",
      }) as string,
    );
    return securityKey;
  }

  /** @internal */
  protected afterCreatePath(): string {
    return this.newSecondFactorWebauthnCredentialPath(this.resourceName());
  }

  /** @internal */
  protected afterUpdatePath(): string {
    return this.request.referer ?? this.newSecondFactorWebauthnCredentialPath(this.resourceName());
  }

  /** @internal */
  protected afterDestroyPath(): string {
    return this.newSecondFactorWebauthnCredentialPath(this.resourceName());
  }
}

constSet(
  Devise,
  "SecondFactorWebauthnCredentialsController",
  SecondFactorWebauthnCredentialsController,
);

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "devise/second-factor-webauthn-credentials": DeviseAssigns;
  }
}
