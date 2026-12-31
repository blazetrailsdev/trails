import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Error } from "../error.js";
import { OKP } from "../key/okp.js";
import { SignatureAlgorithm, type AnyKey, type PKey } from "./signature-algorithm.js";

export class EdDSA extends SignatureAlgorithm {
  declare readonly hashFunction?: undefined;

  /** @internal */
  protected override isValidKey(key: AnyKey): boolean {
    const coseKey = this.toCoseKey(key);

    return coseKey instanceof OKP && (coseKey.alg == null || coseKey.alg === this.id);
  }

  /** @internal */
  protected override toPkey(key: AnyKey): PKey {
    if (key instanceof OKP) {
      return key.toPkey();
    } else if (key instanceof OpenSSL.PKey.PKey) {
      return key;
    } else {
      throw new Error("Incompatible key for algorithm");
    }
  }

  /** @internal */
  protected override isValidSignature(
    key: AnyKey,
    signature: Uint8Array,
    verificationData: string | Uint8Array,
  ): boolean {
    const pkey = this.toPkey(key);

    try {
      return pkey.verify(null, signature, verificationData);
    } catch (e) {
      if (e instanceof OpenSSL.PKey.PKeyError) return false;
      throw e;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EdDSA, null, "COSE::Algorithm::EdDSA"]]);
