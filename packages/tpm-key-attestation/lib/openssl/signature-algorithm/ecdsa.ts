import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SignatureAlgorithm } from "../namespaces.js";
import { Base, UnsupportedParameterError, type VerifyKeyLike as Key } from "./base.js";

type EC = InstanceType<typeof OpenSSL.PKey.EC>;
type Group = InstanceType<typeof OpenSSL.PKey.EC.Group>;

const BYTE_LENGTH = 8;

export class SigningKey extends DelegateClass(OpenSSL.PKey.EC) {
  constructor(...args: Parameters<typeof OpenSSL.PKey.EC.generate>) {
    super(OpenSSL.PKey.EC.generate(...args));
  }

  verifyKey(): VerifyKey {
    return new VerifyKey(this.group, this.publicKey!.toBn());
  }
}

export class VerifyKey extends DelegateClass(OpenSSL.PKey.EC.Point) {
  private _ecKey?: EC;

  constructor(...args: ConstructorParameters<typeof OpenSSL.PKey.EC.Point>) {
    super(new OpenSSL.PKey.EC.Point(...args));
  }

  static deserialize(pemString: string | Uint8Array): VerifyKey {
    return new this(new OpenSSL.PKey.EC(pemString).publicKey!);
  }

  serialize(): string {
    return this.ecKey().toPem();
  }

  ecKey(): EC {
    if (this._ecKey === undefined) {
      const { ASN1 } = OpenSSL;
      const asn1 = new ASN1.Sequence([
        new ASN1.Sequence([
          new ASN1.ObjectId("id-ecPublicKey"),
          new ASN1.ObjectId(this.group.curveName),
        ]),
        new ASN1.BitString(this.toOctetString("uncompressed")),
      ]);

      this._ecKey = new OpenSSL.PKey.EC(asn1.toDer());
    }
    return this._ecKey;
  }

  verify(...args: Parameters<EC["verify"]>): boolean {
    return this.ecKey().verify(...args);
  }
}

export interface ECDSAParameters {
  curve: string;
  hashFunction: string;
}

const ACCEPTED_PARAMETERS: readonly Readonly<ECDSAParameters>[] = Object.freeze([
  { curve: "prime256v1", hashFunction: "SHA256" },
  { curve: "secp384r1", hashFunction: "SHA384" },
  { curve: "secp521r1", hashFunction: "SHA512" },
  { curve: "secp256k1", hashFunction: "SHA256" },
]);

export class ECDSA extends Base<SigningKey, VerifyKey> {
  static readonly BYTE_LENGTH = BYTE_LENGTH;
  static readonly SigningKey = SigningKey;
  static readonly VerifyKey = VerifyKey;
  static readonly ACCEPTED_PARAMETERS = ACCEPTED_PARAMETERS;

  readonly curve: string;
  declare readonly hashFunction: string;

  constructor({
    curve = null,
    hashFunction = null,
  }: { curve?: string | null; hashFunction?: string | null } = {}) {
    super();
    [this.curve, this.hashFunction] = this.pickParameters(curve, hashFunction);
  }

  generateSigningKey(): SigningKey {
    return (this._signingKey = new SigningKey(this.curve));
  }

  override isCompatibleVerifyKey(key: Key): boolean {
    return (
      super.isCompatibleVerifyKey(key) &&
      rbObjRespondTo(key, "group") &&
      (key as unknown as { group: Group }).group.curveName === this.curve
    );
  }

  /** @internal */
  protected override formattedSignature(signature: Uint8Array): Uint8Array {
    const n = Math.ceil(this.verifyKeyLength() / BYTE_LENGTH);

    if (signature.length === n * 2) {
      const r = signature.slice(0, n);
      const s = signature.slice(n);

      return new OpenSSL.ASN1.Sequence(
        [r, s].map((int) => new OpenSSL.ASN1.Integer(new OpenSSL.BN(int, 2))),
      ).toDer();
    } else {
      return signature;
    }
  }

  /** @internal */
  private verifyKeyLength(): number {
    return this.verifyKey.group.degree;
  }

  /** @internal */
  private pickParameters(curve: string | null, hashFunction: string | null): [string, string] {
    const parameters = ACCEPTED_PARAMETERS.find((params) => {
      if (curve != null) {
        if (hashFunction != null) {
          return params.curve === curve && params.hashFunction === hashFunction;
        } else {
          return params.curve === curve;
        }
      } else if (hashFunction != null) {
        return params.hashFunction === hashFunction;
      } else {
        return true;
      }
    });

    if (parameters) {
      return [parameters.curve, parameters.hashFunction];
    } else {
      throw new UnsupportedParameterError("Unsupported algorithm parameters");
    }
  }
}

SignatureAlgorithm.ECDSA = ECDSA;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ECDSA, null, "OpenSSL::SignatureAlgorithm::ECDSA"],
  [() => SigningKey, null, "OpenSSL::SignatureAlgorithm::ECDSA::SigningKey"],
  [() => VerifyKey, null, "OpenSSL::SignatureAlgorithm::ECDSA::VerifyKey"],
]);
