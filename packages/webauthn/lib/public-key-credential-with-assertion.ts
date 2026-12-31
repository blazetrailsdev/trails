import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { URI } from "@blazetrails/ruby-compat/uri";
import { AuthenticatorAssertionResponse } from "./authenticator-assertion-response.js";
import { WebAuthn } from "./namespaces.js";
import { PublicKeyCredential } from "./public-key-credential.js";

export class PublicKeyCredentialWithAssertion extends PublicKeyCredential<AuthenticatorAssertionResponse> {
  static responseClass(): typeof AuthenticatorAssertionResponse {
    return AuthenticatorAssertionResponse;
  }

  override verify(
    challenge: string,
    {
      publicKey,
      signCount,
      userPresence = null,
      userVerification = null,
    }: {
      publicKey: string;
      signCount: number | bigint | null;
      userPresence?: boolean | null;
      userVerification?: boolean | null;
    },
  ): true {
    super.verify(challenge);

    this.response.verify(this.encoder().decode(challenge), null, {
      publicKey: this.encoder().decode(publicKey),
      signCount,
      userPresence,
      userVerification,
      rpId: this.appidExtensionOutput() ? this.appid() : null,
    });

    return true;
  }

  userHandle(): string | null {
    const rawUserHandle = this.rawUserHandle();
    if (rawUserHandle != null) {
      return this.encoder().encode(rawUserHandle);
    }
    return null;
  }

  rawUserHandle(): Uint8Array | null {
    return this.response.userHandle;
  }

  /** @internal */
  private appidExtensionOutput(): boolean {
    if (this.clientExtensionOutputs == null) return false;

    const output = this.clientExtensionOutputs["appid"];
    return output != null && output !== false;
  }

  /** @internal */
  private appid(): string {
    const { legacyU2fAppid } = this.relyingParty;
    if (legacyU2fAppid == null) throw new RuntimeError("Unspecified legacy U2F AppID");
    return URI.parse(legacyU2fAppid).toString();
  }
}

WebAuthn.PublicKeyCredentialWithAssertion = PublicKeyCredentialWithAssertion;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => PublicKeyCredentialWithAssertion, null, "WebAuthn::PublicKeyCredentialWithAssertion"],
]);
