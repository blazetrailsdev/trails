import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SignatureAlgorithm as OpenSSLSignatureAlgorithm } from "@blazetrails/tpm-key-attestation/openssl/signature-algorithm";
import { Error } from "../error.js";
import { RSA } from "../key/rsa.js";
import {
  SignatureAlgorithm,
  type AnyKey,
  type PKey,
  type SignatureAlgorithmClass,
} from "./signature-algorithm.js";

export class RSAPSS extends SignatureAlgorithm {
  readonly hashFunction: string;
  readonly saltLength: number;

  constructor(...args: [id: number, name: string, { hashFunction: string; saltLength: number }]) {
    const [id, name, { hashFunction, saltLength }] = args;
    super(id, name);

    this.hashFunction = hashFunction;
    this.saltLength = saltLength;
  }

  /** @internal */
  protected override isValidKey(key: AnyKey): boolean {
    const coseKey = this.toCoseKey(key);

    return coseKey instanceof RSA && (coseKey.alg == null || coseKey.alg === this.id);
  }

  /** @internal */
  protected override signatureAlgorithmClass(): SignatureAlgorithmClass {
    return OpenSSLSignatureAlgorithm.RSAPSS;
  }

  /** @internal */
  protected override toPkey(key: AnyKey): PKey {
    if (key instanceof RSA) {
      return key.toPkey();
    } else if (key instanceof OpenSSL.PKey.RSA) {
      return key;
    } else {
      throw new Error("Incompatible key for algorithm");
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RSAPSS, null, "COSE::Algorithm::RSAPSS"]]);
