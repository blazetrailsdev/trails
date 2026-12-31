import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { CredentialOptions } from "./credential-options.js";
import { WebAuthn } from "./namespaces.js";

export interface CredentialRequestOptionsHash {
  challenge: Uint8Array;
  timeout: number;
  allowCredentials: object[];
  extensions?: object;
  userVerification?: string;
}

export function credentialRequestOptions(): CredentialRequestOptionsHash {
  warn(
    "DEPRECATION WARNING: `WebAuthn.credential_request_options` is deprecated." +
      " Please use `WebAuthn::Credential.options_for_get` instead.",
  );

  return new CredentialRequestOptions().toH();
}

export class CredentialRequestOptions extends CredentialOptions {
  allowCredentials: object[];
  extensions: object | null;
  userVerification: string | null;

  constructor({
    allowCredentials = [],
    extensions = null,
    userVerification = null,
  }: {
    allowCredentials?: object[];
    extensions?: object | null;
    userVerification?: string | null;
  } = {}) {
    super();

    this.allowCredentials = allowCredentials;
    this.extensions = extensions;
    this.userVerification = userVerification;
  }

  toH(): CredentialRequestOptionsHash {
    const options: CredentialRequestOptionsHash = {
      challenge: this.challenge(),
      timeout: this.timeout(),
      allowCredentials: this.allowCredentials,
    };

    if (this.extensions != null) {
      options.extensions = this.extensions;
    }

    if (this.userVerification != null) {
      options.userVerification = this.userVerification;
    }

    return options;
  }
}

WebAuthn.CredentialRequestOptions = CredentialRequestOptions;
WebAuthn.credentialRequestOptions = credentialRequestOptions;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CredentialRequestOptions, null, "WebAuthn::CredentialRequestOptions"]]);
