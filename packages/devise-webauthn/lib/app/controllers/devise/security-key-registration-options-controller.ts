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
  webauthnCredentials: WebauthnCredentials;
  webauthnUserName(): string;
  ensureWebauthnIdBang(): Promise<string>;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SecurityKeyRegistrationOptionsController extends ChallengeStoreAccess {}

export class SecurityKeyRegistrationOptionsController extends DeviseController {
  static {
    include(this, ChallengeStoreAccess);

    if (rbObjRespondTo(this, "skipForgeryProtection")) this.skipForgeryProtection();

    this.beforeAction(":authenticateScopeBang");
    this.beforeAction(":ensureWebauthnIdBang");
  }

  async create(): Promise<void> {
    const resource = this.resource() as Resource;
    const createSecurityKeyOptions = WebAuthn.Credential.optionsForCreate({
      user: {
        id: resource.webauthn_id,
        name: resource.webauthnUserName(),
      },
      exclude: (await resource.webauthnCredentials.pluck("external_id")) as string[],
      authenticatorSelection: {
        residentKey: "discouraged",
        userVerification: "preferred",
      },
      extensions: { credProps: true },
    });

    await this.challengeStore().write(
      "securityKeyRegistration",
      createSecurityKeyOptions.challenge(),
    );

    await this.render({ json: createSecurityKeyOptions });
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

constSet(
  Devise,
  "SecurityKeyRegistrationOptionsController",
  SecurityKeyRegistrationOptionsController,
);
