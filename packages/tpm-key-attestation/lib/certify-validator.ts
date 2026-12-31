import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import {
  ALG_ECDSA,
  ALG_RSAPSS,
  ALG_RSASSA,
  ALG_SHA1,
  ALG_SHA256,
  ALG_SHA384,
  ALG_SHA512,
  GENERATED_VALUE,
  ST_ATTEST_CERTIFY,
} from "./constants.js";
import { TPM } from "./namespaces.js";
import {
  ECDSA,
  Error as SignatureAlgorithmError,
  RSAPKCS1,
  RSAPSS,
} from "./openssl/signature-algorithm.js";
import type { VerifyKeyLike } from "./openssl/signature-algorithm/base.js";
import type { PublicArea } from "./public-area.js";
import { SAttest } from "./s-attest.js";

type SignatureAlgorithmClass = typeof RSAPKCS1 | typeof RSAPSS | typeof ECDSA;

export class CertifyValidator {
  static readonly TPM_SIGNATURE_ALG_TO_OPENSSL: Readonly<{
    [alg: number]: SignatureAlgorithmClass | undefined;
  }> = Object.freeze({
    [ALG_RSASSA]: RSAPKCS1,
    [ALG_RSAPSS]: RSAPSS,
    [ALG_ECDSA]: ECDSA,
  });

  static readonly TPM_HASH_ALG_TO_OPENSSL: Readonly<{ [alg: number]: string | undefined }> =
    Object.freeze({
      [ALG_SHA1]: "SHA1",
      [ALG_SHA256]: "SHA256",
      [ALG_SHA384]: "SHA384",
      [ALG_SHA512]: "SHA512",
    });

  readonly info: Uint8Array;
  readonly signature: Uint8Array;
  readonly nonce: Uint8Array;
  readonly publicArea: PublicArea;
  readonly signatureAlgorithm: number;
  readonly hashAlgorithm: number;
  private _attest?: SAttest;

  constructor(
    info: Uint8Array,
    signature: Uint8Array,
    nonce: Uint8Array,
    publicArea: PublicArea,
    {
      signatureAlgorithm = ALG_RSASSA,
      hashAlgorithm = ALG_SHA256,
    }: { signatureAlgorithm?: number; hashAlgorithm?: number } = {},
  ) {
    this.info = info;
    this.signature = signature;
    this.nonce = nonce;
    this.publicArea = publicArea;
    this.signatureAlgorithm = signatureAlgorithm;
    this.hashAlgorithm = hashAlgorithm;
  }

  isValid(signingKey: VerifyKeyLike): boolean {
    return this.isValidInfo() && this.isValidSignature(signingKey);
  }

  /** @internal */
  private isValidInfo(): boolean {
    return (
      this.attest().attestedType === ST_ATTEST_CERTIFY &&
      rbEqual(this.attest().extraData.buffer, this.nonce) &&
      this.attest().magic === GENERATED_VALUE &&
      this.attest().attested.name.isValidFor(this.publicArea.name())
    );
  }

  /** @internal */
  private isValidSignature(verifyKey: VerifyKeyLike): boolean {
    try {
      const parameters: { hashFunction: string; curve?: string } = {
        hashFunction: this.opensslHashFunction(),
      };

      if (verifyKey instanceof OpenSSL.PKey.EC || verifyKey instanceof OpenSSL.PKey.EC.Point) {
        parameters.curve = verifyKey.group.curveName;
      }

      const opensslSignatureAlgorithm = new (this.opensslSignatureAlgorithmClass())(parameters);
      opensslSignatureAlgorithm.verifyKey = verifyKey;
      return opensslSignatureAlgorithm.verify(this.signature, this.info);
    } catch (e) {
      if (e instanceof SignatureAlgorithmError) return false;
      throw e;
    }
  }

  /** @internal */
  private attest(): SAttest {
    return (this._attest ??= SAttest.deserialize(this.info));
  }

  /** @internal */
  private opensslHashFunction(): string {
    const hashFunction = CertifyValidator.TPM_HASH_ALG_TO_OPENSSL[this.hashAlgorithm];
    if (hashFunction !== undefined) return hashFunction;
    throw new RuntimeError(`Unsupported hash algorithm ${this.hashAlgorithm}`);
  }

  /** @internal */
  private opensslSignatureAlgorithmClass(): SignatureAlgorithmClass {
    const klass = CertifyValidator.TPM_SIGNATURE_ALG_TO_OPENSSL[this.signatureAlgorithm];
    if (klass !== undefined) return klass;
    throw new RuntimeError(`Unsupported signature algorithm ${this.signatureAlgorithm}`);
  }
}

TPM.CertifyValidator = CertifyValidator;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CertifyValidator, null, "TPM::CertifyValidator"]]);
