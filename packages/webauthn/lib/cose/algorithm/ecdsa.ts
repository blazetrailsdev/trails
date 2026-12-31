import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SignatureAlgorithm as OpenSSLSignatureAlgorithm } from "@blazetrails/tpm-key-attestation/openssl/signature-algorithm";
import { Error } from "../error.js";
import { Curve } from "../key/curve.js";
import { EC2 } from "../key/ec2.js";
import {
  SignatureAlgorithm,
  type AnyKey,
  type PKey,
  type SignatureAlgorithmClass,
} from "./signature-algorithm.js";

export class ECDSA extends SignatureAlgorithm {
  readonly hashFunction: string;
  readonly curve: Curve;

  constructor(...args: [id: number, name: string, { hashFunction: string; curveName: string }]) {
    const [id, name, { hashFunction, curveName }] = args;
    super(id, name);

    this.hashFunction = hashFunction;
    const curve = Curve.byName(curveName);
    if (!curve) throw new RuntimeError(`Couldn't find curve with name='${curveName}'`);
    this.curve = curve;
  }

  /** @internal */
  protected override isValidKey(key: AnyKey): boolean {
    const coseKey = this.toCoseKey(key);

    return coseKey instanceof EC2 && (coseKey.alg == null || coseKey.alg === this.id);
  }

  /** @internal */
  protected override signatureAlgorithmClass(): SignatureAlgorithmClass {
    return OpenSSLSignatureAlgorithm.ECDSA;
  }

  /** @internal */
  protected override signatureAlgorithmParameters(): object {
    if (this.curve) {
      return { ...super.signatureAlgorithmParameters(), curve: this.curve.pkeyName };
    } else {
      return super.signatureAlgorithmParameters();
    }
  }

  /** @internal */
  protected override toPkey(key: AnyKey): PKey {
    if (key instanceof EC2) {
      return key.toPkey();
    } else if (key instanceof OpenSSL.PKey.EC) {
      return key;
    } else {
      throw new Error("Incompatible key for algorithm");
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ECDSA, null, "COSE::Algorithm::ECDSA"]]);
