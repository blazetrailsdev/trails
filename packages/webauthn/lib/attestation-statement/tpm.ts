import { hashAref } from "@blazetrails/ruby-compat/hash";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { KeyAttestation, TPM as TopLevelTPM } from "@blazetrails/tpm-key-attestation";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import type { AuthenticatorData } from "../authenticator-data.js";
import { COSE } from "../cose.js";
import {
  ATTESTATION_TYPE_ATTCA,
  Base,
  type AttestationResult,
  type Certificate,
  type PKey,
  type TrustArguments,
} from "./base.js";
import { AttestationStatement } from "./namespaces.js";

const TPM_V2 = "2.0";

const COSE_ALG_TO_TPM: Readonly<Record<string, { signature: number; hash: number }>> =
  Object.freeze({
    RS1: { signature: TopLevelTPM.ALG_RSASSA, hash: TopLevelTPM.ALG_SHA1 },
    RS256: { signature: TopLevelTPM.ALG_RSASSA, hash: TopLevelTPM.ALG_SHA256 },
    PS256: { signature: TopLevelTPM.ALG_RSAPSS, hash: TopLevelTPM.ALG_SHA256 },
    ES256: { signature: TopLevelTPM.ALG_ECDSA, hash: TopLevelTPM.ALG_SHA256 },
  });

export class TPM extends Base {
  static readonly TPM_V2 = TPM_V2;
  static readonly COSE_ALG_TO_TPM = COSE_ALG_TO_TPM;

  override isValid(
    authenticatorData: AuthenticatorData,
    clientDataHash: Uint8Array,
  ): AttestationResult {
    return (
      this.attestationType() === ATTESTATION_TYPE_ATTCA &&
      this.ver() === TPM_V2 &&
      this.isValidKeyAttestation(
        concat(authenticatorData.data(), clientDataHash),
        authenticatorData.credential()!.publicKeyObject(),
        authenticatorData.aaguid(),
      ) &&
      this.isMatchingAaguid(authenticatorData.attestedCredentialData().rawAaguid) &&
      this.isTrustworthy({ aaguid: authenticatorData.aaguid() }) && [
        this.attestationType(),
        this.attestationTrustPath(),
      ]
    );
  }

  /** @internal */
  private isValidKeyAttestation(
    certifiedExtraData: Uint8Array,
    key: PKey,
    aaguid: string | null,
  ): boolean {
    const keyAttestation = new KeyAttestation(
      hashAref(this.statement, "certInfo") as Uint8Array,
      this.signature(),
      hashAref(this.statement, "pubArea") as Uint8Array,
      this.certificates()!,
      OpenSSL.Digest.digest(this.coseAlgorithm().hashFunction!, certifiedExtraData),
      {
        signatureAlgorithm: this.tpmAlgorithm().signature,
        hashAlgorithm: this.tpmAlgorithm().hash,
        trustedCertificates: this.rootCertificates({ aaguid }),
      },
    );

    return (
      keyAttestation.isValid() &&
      keyAttestation.key() != null &&
      keyAttestation.key()!.toPem() === (key as PemKey).toPem()
    );
  }

  /** @internal */
  protected override isValidCertificateChain(_: TrustArguments = {}): boolean {
    return true;
  }

  /** @internal */
  protected override defaultRootCertificates(): readonly Certificate[] {
    return KeyAttestation.TRUSTED_CERTIFICATES;
  }

  /** @internal */
  private tpmAlgorithm(): { signature: number; hash: number } {
    const { name } = this.coseAlgorithm();
    const algorithm = COSE_ALG_TO_TPM[name];
    if (!algorithm) throw new RuntimeError(`Unsupported algorithm ${name}`);
    return algorithm;
  }

  /** @internal */
  private ver(): string | null {
    return hashAref(this.statement, "ver") as string | null;
  }

  /** @internal */
  protected override coseAlgorithm(): ReturnType<Base["coseAlgorithm"]> {
    return (this._coseAlgorithm ??= COSE.Algorithm.find(this.algorithm())!);
  }

  /** @internal */
  protected attestationType(): string {
    if (this.rawCertificates() != null) {
      return ATTESTATION_TYPE_ATTCA;
    } else {
      throw new RuntimeError("Attestation type invalid");
    }
  }
}

type PemKey = PKey & { toPem(): string };

AttestationStatement.TPM = TPM;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TPM, null, "WebAuthn::AttestationStatement::TPM"]]);
