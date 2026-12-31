import { SignatureAlgorithm } from "../namespaces.js";
import { SignatureVerificationError } from "./base.js";
import { RSA } from "./rsa.js";

export class RSAPSS extends RSA {
  override sign(data: string | Uint8Array): Uint8Array {
    return this.signingKey.signPss(this.hashFunction, data, {
      saltLength: "max",
      mgf1Hash: this.mgf1HashFunction(),
    });
  }

  override verify(signature: Uint8Array, verificationData: string | Uint8Array): true {
    if (
      this.verifyKey.verifyPss(this.hashFunction, signature, verificationData, {
        saltLength: "auto",
        mgf1Hash: this.mgf1HashFunction(),
      })
    ) {
      return true;
    }
    throw new SignatureVerificationError("Signature verification failed");
  }

  mgf1HashFunction(): string {
    return this.hashFunction;
  }
}

SignatureAlgorithm.RSAPSS = RSAPSS;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RSAPSS, null, "OpenSSL::SignatureAlgorithm::RSAPSS"]]);
