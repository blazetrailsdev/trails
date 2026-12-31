import type { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { PublicKey as U2fPublicKey } from "./attestation-statement/fido-u2f/public-key.js";
import { COSE } from "./cose.js";
import { Error } from "./error.js";
import { WebAuthn } from "./namespaces.js";
import "./cose/rsapkcs1-algorithm.js";

type CoseKey = ReturnType<typeof COSE.Key.deserialize>;
type SignatureAlgorithm = NonNullable<ReturnType<typeof COSE.Algorithm.find>>;

export class UnsupportedAlgorithm extends Error {}

export class PublicKey {
  static readonly UnsupportedAlgorithm = UnsupportedAlgorithm;

  static deserialize(publicKey: Uint8Array): PublicKey {
    const coseKey = U2fPublicKey.isUncompressedPoint(publicKey)
      ? new COSE.Key.EC2({
          alg: COSE.Algorithm.byName("ES256")!.id,
          crv: 1,
          x: publicKey.slice(1, 33),
          y: publicKey.slice(33),
        })
      : COSE.Key.deserialize(publicKey);

    return new this({ coseKey });
  }

  readonly coseKey: CoseKey;
  private _coseAlgorithm?: SignatureAlgorithm;

  constructor({ coseKey }: { coseKey: CoseKey }) {
    this.coseKey = coseKey;
  }

  pkey(): InstanceType<typeof OpenSSL.PKey.PKey> {
    return this.coseKey.toPkey();
  }

  alg(): number | null {
    return this.coseKey.alg;
  }

  verify(signature: Uint8Array, verificationData: string | Uint8Array): boolean {
    try {
      return this.coseAlgorithm().verify(this.pkey(), signature, verificationData);
    } catch (e) {
      if (e instanceof COSE.Error) return false;
      throw e;
    }
  }

  /** @internal */
  private coseAlgorithm(): SignatureAlgorithm {
    if (this._coseAlgorithm === undefined) {
      const coseAlgorithm = COSE.Algorithm.find(this.alg());
      if (!coseAlgorithm) {
        throw new UnsupportedAlgorithm(
          `The public key algorithm ${this.alg() ?? ""} is not among the available COSE algorithms`,
        );
      }
      this._coseAlgorithm = coseAlgorithm;
    }
    return this._coseAlgorithm;
  }
}

WebAuthn.PublicKey = PublicKey;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => PublicKey, null, "WebAuthn::PublicKey"],
  [() => UnsupportedAlgorithm, null, "WebAuthn::PublicKey::UnsupportedAlgorithm"],
]);
