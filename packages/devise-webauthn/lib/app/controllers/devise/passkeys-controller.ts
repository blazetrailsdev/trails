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
  passkeys: WebauthnCredentials;
}

export interface PasskeysController
  extends ChallengeStoreAccess, PublicKeyCredentialParam, CredentialProperties {}

export class PasskeysController extends DeviseController {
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
      const passkey = await this.verifyAndSavePasskey(this.publicKeyCredentialParam());

      if (passkey.isPersisted()) {
        await this.setFlashMessageBang("notice", "passkey_created");
      } else {
        await this.setFlashMessageBang("alert", "passkey_verification_failed", {
          scope: "devise.failure",
        });
      }
      if (passkey.isPersisted() && !this.isNavigationalFormat()) {
        await this.head(":created");
      } else {
        await this.respondWithNavigational(
          passkey,
          { location: () => this.afterUpdatePath() },
          rbBlock(() => this.redirectTo(this.afterUpdatePath())),
        );
      }
    } finally {
      await this.challengeStore().consume("passkeyRegistration");
    }
  }

  async destroy(): Promise<void> {
    const passkey = await (this.resource() as Resource).passkeys.find(this.params.get("id"));

    if (await passkey.destroy()) {
      await this.setFlashMessageBang("notice", "passkey_deleted");
    } else {
      await this.setFlashMessageBang("alert", "passkey_deletion_failed", {
        scope: "devise.failure",
      });
    }
    await this.respondWithNavigational(
      passkey,
      rbBlock(() => this.redirectTo(this.afterUpdatePath())),
    );
  }

  /** @internal */
  private async authenticateScopeBang(): Promise<void> {
    const name = camelize(this.resourceName());
    await rbFSend(this, `authenticate${name}Bang`, { force: true });
    this.setResource(await rbFSend(this, `current${name}`));
  }

  /** @internal */
  protected async verifyAndSavePasskey(
    publicKeyCredential: PublicKeyCredentialJSON | null,
  ): Promise<WebauthnCredentialRecord> {
    if (publicKeyCredential == null) return this.passkeyWithVerificationError();

    try {
      const passkeyFromParams = WebAuthn.Credential.fromCreate(publicKeyCredential);
      passkeyFromParams.verify((await this.challengeStore().consume("passkeyRegistration"))!, {
        userVerification: true,
      });

      return await (this.resource() as Resource).passkeys.create({
        name: this.params.get("name"),
        ...this.credentialRecordAttributes(passkeyFromParams, { discoverable: true }),
      });
    } catch (e) {
      if (!(e instanceof WebAuthn.Error)) throw e;
      return this.passkeyWithVerificationError();
    }
  }

  /** @internal */
  private passkeyWithVerificationError(): WebauthnCredentialRecord {
    const passkey = new (constantize("WebauthnCredential") as new () => WebauthnCredentialRecord)();
    passkey.errors.add(
      "base",
      this.findMessage("passkey_verification_failed", { scope: "devise.failure" }) as string,
    );
    return passkey;
  }

  /** @internal */
  protected afterUpdatePath(): string {
    return this.newPasskeyPath(this.resourceName());
  }
}

constSet(Devise, "PasskeysController", PasskeysController);

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "devise/passkeys": DeviseAssigns;
  }
}
