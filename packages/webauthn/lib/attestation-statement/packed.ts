import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type { AuthenticatorData } from "../authenticator-data.js";
import type { Credential } from "../authenticator-data/attested-credential-data.js";
import { COSE } from "../cose.js";
import {
  ATTESTATION_TYPE_BASIC_OR_ATTCA,
  ATTESTATION_TYPE_SELF,
  Base,
  type AttestationResult,
} from "./base.js";
import { AttestationStatement } from "./namespaces.js";

export class Packed extends Base {
  override isValid(
    authenticatorData: AuthenticatorData,
    clientDataHash: Uint8Array,
  ): AttestationResult {
    return (
      this.isValidFormat() &&
      this.isValidAlgorithm(authenticatorData.credential()!) &&
      this.isValidEcPublicKeys(authenticatorData.credential()!) &&
      this.isMeetCertificateRequirement() &&
      this.isMatchingAaguid(authenticatorData.attestedCredentialData().rawAaguid) &&
      this.isValidSignature(authenticatorData, clientDataHash) &&
      this.isTrustworthy({ aaguid: authenticatorData.aaguid() }) && [
        this.attestationType(),
        this.attestationTrustPath(),
      ]
    );
  }

  /** @internal */
  private isValidAlgorithm(credential: Credential): boolean {
    return (
      !this.isSelfAttestation() ||
      this.algorithm() === COSE.Key.deserialize(credential.publicKey).alg
    );
  }

  /** @internal */
  private isSelfAttestation(): boolean {
    return this.rawCertificates() == null;
  }

  /** @internal */
  private isValidFormat(): boolean {
    return this.algorithm() != null && this.signature() != null;
  }

  /** @internal */
  private isValidEcPublicKeys(credential: Credential): boolean {
    return (
      this.certificates()?.map((certificate) => certificate.publicKey!) ?? [
        credential.publicKeyObject(),
      ]
    )
      .filter((pkey) => pkey instanceof OpenSSL.PKey.EC)
      .every((pkey) => pkey.checkKey());
  }

  /** @internal */
  private isMeetCertificateRequirement(): boolean {
    const attestationCertificate = this.attestationCertificate();
    if (attestationCertificate) {
      const subject = attestationCertificate.subject.toA();

      return (
        attestationCertificate.version === 2 &&
        subject.find(([name]) => name === "OU")?.[1] === "Authenticator Attestation" &&
        attestationCertificate.findExtension("basicConstraints")?.value === "CA:FALSE"
      );
    } else {
      return true;
    }
  }

  /** @internal */
  protected attestationType(): string {
    if (this.attestationTrustPath()) {
      return ATTESTATION_TYPE_BASIC_OR_ATTCA;
    } else {
      return ATTESTATION_TYPE_SELF;
    }
  }

  /** @internal */
  protected override isValidSignature(
    authenticatorData: AuthenticatorData,
    clientDataHash: Uint8Array,
  ): boolean {
    return super.isValidSignature(
      authenticatorData,
      clientDataHash,
      this.attestationCertificate()?.publicKey ?? authenticatorData.credential()!.publicKeyObject(),
    );
  }
}

AttestationStatement.Packed = Packed;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Packed, null, "WebAuthn::AttestationStatement::Packed"]]);
