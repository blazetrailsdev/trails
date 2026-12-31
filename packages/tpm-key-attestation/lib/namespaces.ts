import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { AIKCertificate } from "./aik-certificate.js";
import type { CertifyValidator } from "./certify-validator.js";
import type * as constants from "./constants.js";
import type { KeyAttestation } from "./key-attestation.js";
import type { OpenSSLHelper } from "./openssl-helper.js";
import type { PublicArea, TPM_TO_OPENSSL_HASH_ALG } from "./public-area.js";
import type { SAttest } from "./s-attest.js";
import type { SizedBuffer } from "./sized-buffer.js";
import type { TPublic } from "./t-public.js";
import type { Tpm2bName } from "./tpm2b-name.js";
import type { TpmsEccPoint } from "./tpms-ecc-point.js";
import type { TpmtHa } from "./tpmt-ha.js";

export const TPM = { name: "TPM" } as {
  readonly name: string;
  AIKCertificate: typeof AIKCertificate;
  CertifyValidator: typeof CertifyValidator;
  KeyAttestation: typeof KeyAttestation;
  OpenSSLHelper: typeof OpenSSLHelper;
  PublicArea: typeof PublicArea;
  TPM_TO_OPENSSL_HASH_ALG: typeof TPM_TO_OPENSSL_HASH_ALG;
  SAttest: typeof SAttest;
  SizedBuffer: typeof SizedBuffer;
  TPublic: typeof TPublic;
  Tpm2bName: typeof Tpm2bName;
  TpmsEccPoint: typeof TpmsEccPoint;
  TpmtHa: typeof TpmtHa;
} & typeof constants;

TopLevel.TPM = TPM;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    TPM?: typeof TPM;
  }
}
