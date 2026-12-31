import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SignatureAlgorithm as OpenSSLSignatureAlgorithm } from "@blazetrails/tpm-key-attestation/openssl/signature-algorithm";
import { Error } from "../error.js";
import { fromPkey } from "../key.js";
import { Base as KeyBase } from "../key/base.js";
import { Base } from "./base.js";

export type PKey = InstanceType<typeof OpenSSL.PKey.PKey>;
export type AnyKey = KeyBase | PKey;
type Data = string | Uint8Array;

export interface SignatureAlgorithmClass {
  new (parameters: never): {
    get verifyKey(): object;
    set verifyKey(key: PKey);
    verify(signature: Uint8Array, verificationData: Data): true;
  };
}

export abstract class SignatureAlgorithm extends Base {
  /** @noRailsEquivalent PERMANENT */
  declare readonly hashFunction?: string;

  verify(key: AnyKey, signature: Uint8Array, verificationData: Data): true {
    if (!this.isCompatibleKey(key)) {
      throw new Error("Incompatible key for signature verification");
    }
    if (!this.isValidSignature(key, signature, verificationData)) {
      throw new Error("Signature verification failed");
    }
    return true;
  }

  isCompatibleKey(key: AnyKey): boolean {
    try {
      return this.isValidKey(key) && this.toPkey(key) != null;
    } catch (e) {
      if (e instanceof Error) return false;
      throw e;
    }
  }

  /** @internal */
  protected isValidSignature(key: AnyKey, signature: Uint8Array, verificationData: Data): boolean {
    const klass = this.signatureAlgorithmClass();
    const signatureAlgorithm = new klass(this.signatureAlgorithmParameters() as never);
    signatureAlgorithm.verifyKey = this.toPkey(key);

    try {
      return signatureAlgorithm.verify(signature, verificationData);
    } catch (e) {
      if (e instanceof OpenSSLSignatureAlgorithm.Error) return false;
      throw e;
    }
  }

  /** @internal */
  protected signatureAlgorithmParameters(): object {
    return { hashFunction: this.hashFunction };
  }

  /** @internal */
  protected toCoseKey(key: AnyKey): KeyBase {
    if (key instanceof KeyBase) {
      return key;
    } else if (key instanceof OpenSSL.PKey.PKey) {
      return fromPkey(key);
    } else {
      throw new Error(`Don't know how to transform ${rbObjClassname(key)} to COSE::Key`);
    }
  }

  /** @internal */
  protected signatureAlgorithmClass(): SignatureAlgorithmClass {
    throw new NotImplementedError();
  }

  /** @internal */
  protected isValidKey(_key: AnyKey): boolean {
    throw new NotImplementedError();
  }

  /** @internal */
  protected toPkey(_key: AnyKey): PKey {
    throw new NotImplementedError();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SignatureAlgorithm, null, "COSE::Algorithm::SignatureAlgorithm"]]);
