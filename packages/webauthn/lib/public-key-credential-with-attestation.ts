import { AuthenticatorAttestationResponse } from "./authenticator-attestation-response.js";
import { WebAuthn } from "./namespaces.js";
import { PublicKeyCredential } from "./public-key-credential.js";

export class PublicKeyCredentialWithAttestation extends PublicKeyCredential<AuthenticatorAttestationResponse> {
  static responseClass(): typeof AuthenticatorAttestationResponse {
    return AuthenticatorAttestationResponse;
  }

  override verify(
    challenge: string,
    {
      userPresence = null,
      userVerification = null,
    }: { userPresence?: boolean | null; userVerification?: boolean | null } = {},
  ): true {
    super.verify(challenge);

    this.response.verify(this.encoder().decode(challenge), null, {
      userPresence,
      userVerification,
    });

    return true;
  }

  publicKey(): string | null {
    const rawPublicKey = this.rawPublicKey();
    if (rawPublicKey != null) {
      return this.encoder().encode(rawPublicKey);
    }
    return null;
  }

  rawPublicKey(): Uint8Array | null {
    return this.response?.authenticatorData()?.credential()?.publicKey ?? null;
  }
}

WebAuthn.PublicKeyCredentialWithAttestation = PublicKeyCredentialWithAttestation;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => PublicKeyCredentialWithAttestation, null, "WebAuthn::PublicKeyCredentialWithAttestation"],
]);
