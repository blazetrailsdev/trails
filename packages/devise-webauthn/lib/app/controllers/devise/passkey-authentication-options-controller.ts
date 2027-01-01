import { DeviseController } from "@blazetrails/devise/app/controllers/devise-controller.js";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { WebAuthn } from "@blazetrails/webauthn";
import { Devise } from "../../../namespaces.js";
import { ChallengeStoreAccess } from "../../../webauthn/challenge-store-access.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface PasskeyAuthenticationOptionsController extends ChallengeStoreAccess {}

export class PasskeyAuthenticationOptionsController extends DeviseController {
  static {
    include(this, ChallengeStoreAccess);

    if (rbObjRespondTo(this, "skipForgeryProtection")) this.skipForgeryProtection();
  }

  async create(): Promise<void> {
    const passkeyOptions = WebAuthn.Credential.optionsForGet({
      userVerification: "required",
    });

    await this.challengeStore().write("passkeyAuthentication", passkeyOptions.challenge());

    await this.render({ json: passkeyOptions });
  }
}

constSet(Devise, "PasskeyAuthenticationOptionsController", PasskeyAuthenticationOptionsController);
