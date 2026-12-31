import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { WebAuthn } from "./namespaces.js";

export class CredentialOptions {
  static readonly CHALLENGE_LENGTH = 32;

  private _challenge?: Uint8Array;

  challenge(): Uint8Array {
    return (this._challenge ??= SecureRandom.randomBytes(CredentialOptions.CHALLENGE_LENGTH));
  }

  timeout(): number {
    return WebAuthn.configuration().credentialOptionsTimeout;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CredentialOptions, null, "WebAuthn::CredentialOptions"]]);
