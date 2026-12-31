import { camelize } from "@blazetrails/activesupport";
import { DeviseController } from "@blazetrails/devise/app/controllers/devise-controller.js";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { WebAuthn } from "@blazetrails/webauthn";
import type { WebauthnCredentials } from "../../../models/webauthn-credential-authenticatable.js";
import { Devise } from "../../../namespaces.js";
import { ChallengeStoreAccess } from "../../../webauthn/challenge-store-access.js";

interface Resource {
  webauthn_id: string;
  passkeys: WebauthnCredentials;
  webauthnUserName(): string;
  ensureWebauthnIdBang(): Promise<string>;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface PasskeyRegistrationOptionsController extends ChallengeStoreAccess {}

export class PasskeyRegistrationOptionsController extends DeviseController {
  static {
    include(this, ChallengeStoreAccess);

    if (rbObjRespondTo(this, "skipForgeryProtection")) this.skipForgeryProtection();

    this.beforeAction(":authenticateScopeBang");
    this.beforeAction(":ensureWebauthnIdBang");
  }

  async create(): Promise<void> {
    const resource = this.resource() as Resource;
    const passkeyOptions = WebAuthn.Credential.optionsForCreate({
      user: {
        id: resource.webauthn_id,
        name: resource.webauthnUserName(),
      },
      exclude: (await resource.passkeys.pluck("external_id")) as string[],
      authenticatorSelection: {
        residentKey: "required",
        requireResidentKey: true,
        userVerification: "required",
      },
    });

    await this.challengeStore().write("passkeyRegistration", passkeyOptions.challenge());

    await this.render({ json: passkeyOptions });
  }

  /** @internal */
  private async authenticateScopeBang(): Promise<void> {
    const name = camelize(this.resourceName());
    await rbFSend(this, `authenticate${name}Bang`, { force: true });
    this.setResource(await rbFSend(this, `current${name}`));
  }

  /** @internal */
  private async ensureWebauthnIdBang(): Promise<void> {
    await (this.resource() as Resource).ensureWebauthnIdBang();
  }
}

constSet(Devise, "PasskeyRegistrationOptionsController", PasskeyRegistrationOptionsController);
