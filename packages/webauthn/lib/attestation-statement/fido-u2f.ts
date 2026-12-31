import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import type { AuthenticatorData } from "../authenticator-data.js";
import { AttestedCredentialData } from "../authenticator-data/attested-credential-data.js";
import { COSE } from "../cose.js";
import {
  ATTESTATION_TYPE_BASIC_OR_ATTCA,
  Base,
  type AttestationResult,
  type PKey,
} from "./base.js";
import { PublicKey } from "./fido-u2f/public-key.js";
import { AttestationStatement } from "./namespaces.js";

const VALID_ATTESTATION_CERTIFICATE_COUNT = 1;
const VALID_ATTESTATION_CERTIFICATE_ALGORITHM = COSE.Algorithm.byName("ES256")!;
const VALID_ATTESTATION_CERTIFICATE_KEY_CURVE = COSE.Key.Curve.byName("P-256")!;

export class FidoU2f extends Base {
  static readonly VALID_ATTESTATION_CERTIFICATE_COUNT = VALID_ATTESTATION_CERTIFICATE_COUNT;
  static readonly VALID_ATTESTATION_CERTIFICATE_ALGORITHM = VALID_ATTESTATION_CERTIFICATE_ALGORITHM;
  static readonly VALID_ATTESTATION_CERTIFICATE_KEY_CURVE = VALID_ATTESTATION_CERTIFICATE_KEY_CURVE;
  static readonly PublicKey = PublicKey;

  override isValid(
    authenticatorData: AuthenticatorData,
    clientDataHash: Uint8Array,
  ): AttestationResult {
    return (
      this.isValidFormat() &&
      this.isValidCertificatePublicKey() &&
      this.isValidCredentialPublicKey(authenticatorData.credential()!.publicKey) &&
      this.isValidAaguid(authenticatorData.attestedCredentialData().rawAaguid) &&
      this.isValidSignature(authenticatorData, clientDataHash) &&
      this.isTrustworthy({ attestationCertificateKeyId: this.attestationCertificateKeyId() }) && [
        this.attestationType(),
        this.attestationTrustPath(),
      ]
    );
  }

  /** @internal */
  private isValidFormat(): boolean {
    const rawCertificates = this.rawCertificates();
    return (
      rawCertificates != null &&
      this.signature() != null &&
      rawCertificates.length === VALID_ATTESTATION_CERTIFICATE_COUNT
    );
  }

  /** @internal */
  private isValidCertificatePublicKey(): boolean {
    const certificatePublicKey = this.certificatePublicKey();
    return (
      certificatePublicKey instanceof OpenSSL.PKey.EC &&
      certificatePublicKey.group.curveName === VALID_ATTESTATION_CERTIFICATE_KEY_CURVE.pkeyName &&
      certificatePublicKey.checkKey()
    );
  }

  /** @internal */
  private isValidCredentialPublicKey(publicKeyBytes: Uint8Array): boolean {
    return this.publicKeyU2f(publicKeyBytes).isValid();
  }

  /** @internal */
  private certificatePublicKey(): PKey {
    return this.attestationCertificate()!.publicKey!;
  }

  /** @internal */
  private isValidAaguid(attestedCredentialDataAaguid: Uint8Array): boolean {
    return rbEqual(attestedCredentialDataAaguid, AttestedCredentialData.ZEROED_AAGUID);
  }

  /** @internal */
  protected override algorithm(): number {
    return VALID_ATTESTATION_CERTIFICATE_ALGORITHM.id;
  }

  /** @internal */
  protected override verificationData(
    authenticatorData: AuthenticatorData,
    clientDataHash: Uint8Array,
  ): Uint8Array {
    const credential = authenticatorData.credential()!;
    return concat(
      Uint8Array.of(0x00),
      authenticatorData.rpIdHash,
      clientDataHash,
      credential.id,
      this.publicKeyU2f(credential.publicKey).toUncompressedPoint(),
    );
  }

  /** @internal */
  private publicKeyU2f(coseKeyData: Uint8Array): PublicKey {
    return new PublicKey(coseKeyData);
  }

  /** @internal */
  protected attestationType(): string {
    return ATTESTATION_TYPE_BASIC_OR_ATTCA;
  }
}

AttestationStatement.FidoU2f = FidoU2f;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => FidoU2f, null, "WebAuthn::AttestationStatement::FidoU2f"]]);
