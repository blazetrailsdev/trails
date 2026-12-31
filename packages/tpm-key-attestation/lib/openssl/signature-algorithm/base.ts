import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { SignatureAlgorithm } from "../namespaces.js";
import { Error } from "./error.js";

export class SignatureVerificationError extends Error {}
export class UnsupportedParameterError extends Error {}
export class VerifyKeyError extends Error {}

export interface SigningKeyLike {
  sign(digest: string | null, data: string | Uint8Array): Uint8Array;
}

export interface VerifyKeyLike {
  verify(digest: string | null, signature: string | Uint8Array, data: string | Uint8Array): boolean;
}

export class Base<
  S extends SigningKeyLike = SigningKeyLike,
  V extends VerifyKeyLike = VerifyKeyLike,
> {
  /** @internal */
  protected _signingKey?: S;
  /** @internal */
  protected _verifyKey?: V;
  /** @noRailsEquivalent PERMANENT */
  declare readonly hashFunction: string;
  /** @internal */
  protected formattedSignature?(signature: Uint8Array): Uint8Array;

  get signingKey(): S {
    return this._signingKey!;
  }

  get verifyKey(): V {
    return this._verifyKey!;
  }

  set verifyKey(key: VerifyKeyLike) {
    if (this.isCompatibleVerifyKey(key)) {
      this._verifyKey = key as V;
    } else {
      throw new VerifyKeyError("Incompatible verify key for algorithm");
    }
  }

  isCompatibleVerifyKey(verifyKey: VerifyKeyLike): boolean {
    return rbObjRespondTo(verifyKey, "verify");
  }

  sign(data: string | Uint8Array): Uint8Array {
    return this.signingKey.sign(this.hashFunction, data);
  }

  verify(signature: Uint8Array, verificationData: string | Uint8Array): true {
    const formattedSignature =
      this.formattedSignature !== undefined ? this.formattedSignature(signature) : signature;

    if (this.verifyKey.verify(this.hashFunction, formattedSignature, verificationData)) return true;
    throw new SignatureVerificationError("Signature verification failed");
  }
}

SignatureAlgorithm.SignatureVerificationError = SignatureVerificationError;
SignatureAlgorithm.UnsupportedParameterError = UnsupportedParameterError;
SignatureAlgorithm.VerifyKeyError = VerifyKeyError;
SignatureAlgorithm.Base = Base;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Base, null, "OpenSSL::SignatureAlgorithm::Base"],
  [
    () => SignatureVerificationError,
    null,
    "OpenSSL::SignatureAlgorithm::SignatureVerificationError",
  ],
  [() => UnsupportedParameterError, null, "OpenSSL::SignatureAlgorithm::UnsupportedParameterError"],
  [() => VerifyKeyError, null, "OpenSSL::SignatureAlgorithm::VerifyKeyError"],
]);
