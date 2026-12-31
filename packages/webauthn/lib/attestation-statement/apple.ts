import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import type { AuthenticatorData } from "../authenticator-data.js";
import { ATTESTATION_TYPE_ANONCA, Base, type AttestationResult, type Certificate } from "./base.js";
import { AttestationStatement } from "./namespaces.js";

const { ASN1 } = OpenSSL;

const ROOT_CERTIFICATE = new OpenSSL.X509.Certificate(`-----BEGIN CERTIFICATE-----
MIICEjCCAZmgAwIBAgIQaB0BbHo84wIlpQGUKEdXcTAKBggqhkjOPQQDAzBLMR8w
HQYDVQQDDBZBcHBsZSBXZWJBdXRobiBSb290IENBMRMwEQYDVQQKDApBcHBsZSBJ
bmMuMRMwEQYDVQQIDApDYWxpZm9ybmlhMB4XDTIwMDMxODE4MjEzMloXDTQ1MDMx
NTAwMDAwMFowSzEfMB0GA1UEAwwWQXBwbGUgV2ViQXV0aG4gUm9vdCBDQTETMBEG
A1UECgwKQXBwbGUgSW5jLjETMBEGA1UECAwKQ2FsaWZvcm5pYTB2MBAGByqGSM49
AgEGBSuBBAAiA2IABCJCQ2pTVhzjl4Wo6IhHtMSAzO2cv+H9DQKev3//fG59G11k
xu9eI0/7o6V5uShBpe1u6l6mS19S1FEh6yGljnZAJ+2GNP1mi/YK2kSXIuTHjxA/
pcoRf7XkOtO4o1qlcaNCMEAwDwYDVR0TAQH/BAUwAwEB/zAdBgNVHQ4EFgQUJtdk
2cV4wlpn0afeaxLQG2PxxtcwDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2cA
MGQCMFrZ+9DsJ1PW9hfNdBywZDsWDbWFp28it1d/5w2RPkRX3Bbn/UbDTNLx7Jr3
jAGGiQIwHFj+dJZYUJR786osByBelJYsVZd2GbHQu209b5RCmGQ21gpSAk9QZW4B
1bWeT0vT
-----END CERTIFICATE-----
`);

const NONCE_EXTENSION_OID = "1.2.840.113635.100.8.2";

export class Apple extends Base {
  static readonly ROOT_CERTIFICATE = ROOT_CERTIFICATE;
  static readonly NONCE_EXTENSION_OID = NONCE_EXTENSION_OID;

  override isValid(
    authenticatorData: AuthenticatorData,
    clientDataHash: Uint8Array,
  ): AttestationResult {
    return (
      this.isValidNonce(authenticatorData, clientDataHash) &&
      this.isMatchingPublicKey(authenticatorData) &&
      this.isTrustworthy() && [this.attestationType(), this.attestationTrustPath()]
    );
  }

  /** @internal */
  private isValidNonce(authenticatorData: AuthenticatorData, clientDataHash: Uint8Array): boolean {
    const extension = this.credCert()?.findExtension(NONCE_EXTENSION_OID);

    if (extension) {
      const sequence = ASN1.decode(extension.valueDer);
      const value = sequence.value as { value: { value: unknown }[] }[];

      return (
        sequence.tag === ASN1.SEQUENCE &&
        value.length === 1 &&
        rbEqual(
          value[0].value[0].value,
          OpenSSL.Digest.digest("SHA256", concat(authenticatorData.data(), clientDataHash)),
        )
      );
    }
    return false;
  }

  /** @internal */
  protected attestationType(): string {
    return ATTESTATION_TYPE_ANONCA;
  }

  /** @internal */
  private credCert(): Certificate | null {
    return this.attestationCertificate();
  }

  /** @internal */
  protected override defaultRootCertificates(): readonly Certificate[] {
    return [Apple.ROOT_CERTIFICATE];
  }
}

AttestationStatement.Apple = Apple;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Apple, null, "WebAuthn::AttestationStatement::Apple"]]);
