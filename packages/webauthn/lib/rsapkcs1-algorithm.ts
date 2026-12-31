import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SignatureAlgorithm as OpenSSLSignatureAlgorithm } from "@blazetrails/tpm-key-attestation/openssl/signature-algorithm";
import { COSE } from "./cose.js";
import {
  SignatureAlgorithm,
  type AnyKey,
  type PKey,
  type SignatureAlgorithmClass,
} from "./cose/algorithm/signature-algorithm.js";

export class RSAPKCS1Algorithm extends SignatureAlgorithm {
  readonly hashFunction: string;

  constructor(id: number, name: string, { hashFunction }: { hashFunction: string }) {
    super(id, name);

    this.hashFunction = hashFunction;
  }

  /** @internal */
  protected override signatureAlgorithmClass(): SignatureAlgorithmClass {
    return OpenSSLSignatureAlgorithm.RSAPKCS1;
  }

  /** @internal */
  protected override isValidKey(key: AnyKey): boolean {
    return this.toCoseKey(key) instanceof COSE.Key.RSA;
  }

  /** @internal */
  protected override toPkey(key: AnyKey): PKey {
    if (key instanceof COSE.Key.RSA) {
      return key.toPkey();
    } else if (key instanceof OpenSSL.PKey.RSA) {
      return key;
    } else {
      throw new COSE.Error("Incompatible key for algorithm");
    }
  }
}

COSE.Algorithm.register(new RSAPKCS1Algorithm(-257, "RS256", { hashFunction: "SHA256" }));
COSE.Algorithm.register(new RSAPKCS1Algorithm(-258, "RS384", { hashFunction: "SHA384" }));
COSE.Algorithm.register(new RSAPKCS1Algorithm(-259, "RS512", { hashFunction: "SHA512" }));

OpenSSLSignatureAlgorithm.RSAPKCS1.ACCEPTED_HASH_FUNCTIONS = [
  ...OpenSSLSignatureAlgorithm.RSAPKCS1.ACCEPTED_HASH_FUNCTIONS,
  "SHA1",
];
COSE.Algorithm.register(new RSAPKCS1Algorithm(-65535, "RS1", { hashFunction: "SHA1" }));
