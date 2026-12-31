import { CBOR } from "@blazetrails/cbor";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { from } from "./attestation-statement.js";
import type { AttestationResult, Base } from "./attestation-statement/base.js";
import { AuthenticatorData } from "./authenticator-data.js";
import type { Credential } from "./authenticator-data/attested-credential-data.js";
import { WebAuthn } from "./namespaces.js";
import type { RelyingParty } from "./relying-party.js";

export class AttestationObject {
  static deserialize(attestationObject: Uint8Array, relyingParty: RelyingParty): AttestationObject {
    return this.fromMap(CBOR.decode(attestationObject) as object, relyingParty);
  }

  static fromMap(map: object, relyingParty: RelyingParty): AttestationObject {
    return new this({
      authenticatorData: AuthenticatorData.deserialize(hashAref(map, "authData") as Uint8Array),
      attestationStatement: from(
        hashAref(map, "fmt") as string,
        hashAref(map, "attStmt") as object,
        { relyingParty },
      ),
    });
  }

  readonly authenticatorData: AuthenticatorData;
  readonly attestationStatement: Base;
  readonly relyingParty: RelyingParty | null = null;

  constructor({
    authenticatorData,
    attestationStatement,
  }: {
    authenticatorData: AuthenticatorData;
    attestationStatement: Base;
  }) {
    this.authenticatorData = authenticatorData;
    this.attestationStatement = attestationStatement;
  }

  isValidAttestedCredential(): boolean {
    return (
      this.authenticatorData.isAttestedCredentialDataIncluded() &&
      this.authenticatorData.attestedCredentialData().isValid()
    );
  }

  isValidAttestationStatement(clientDataHash: Uint8Array): AttestationResult {
    return this.attestationStatement.isValid(this.authenticatorData, clientDataHash);
  }

  credential(): Credential | null {
    return this.authenticatorData.credential();
  }

  aaguid(): string | null {
    return this.authenticatorData.aaguid();
  }

  attestationCertificateKeyId(): string | null {
    return this.attestationStatement.attestationCertificateKeyId();
  }
}

WebAuthn.AttestationObject = AttestationObject;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AttestationObject, null, "WebAuthn::AttestationObject"]]);
