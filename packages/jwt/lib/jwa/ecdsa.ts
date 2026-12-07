import { JWA as JWTJWASeat } from "../namespaces.js";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { IncorrectAlgorithm, UnsupportedEcdsaCurve, VerificationError } from "../error.js";
import { include } from "@blazetrails/ruby-compat/include";
import { SigningAlgorithm } from "./signing-algorithm.js";
import { isOpenssl3 } from "../version.js";

type EC = InstanceType<typeof OpenSSL.PKey.EC>;
type Point = InstanceType<typeof OpenSSL.PKey.EC.Point>;

const NAMED_CURVES: Readonly<Record<string, { algorithm: string; digest: string }>> = Object.freeze(
  {
    prime256v1: { algorithm: "ES256", digest: "sha256" },
    secp256r1: { algorithm: "ES256", digest: "sha256" },
    secp384r1: { algorithm: "ES384", digest: "sha384" },
    secp521r1: { algorithm: "ES512", digest: "sha512" },
    secp256k1: { algorithm: "ES256K", digest: "sha256" },
  },
);

function bytes(data: string | Uint8Array): Uint8Array {
  return typeof data === "string" ? new TextEncoder().encode(data) : data;
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export class Ecdsa {
  static readonly NAMED_CURVES = NAMED_CURVES;

  /** @internal */
  private readonly digest: string;

  /** @internal */
  _alg: string;

  constructor(alg: string, digest: string) {
    this._alg = alg;
    this.digest = digest;
  }

  sign({ data, signingKey }: { data: string | Uint8Array; signingKey: unknown }): Uint8Array {
    if (!(signingKey instanceof OpenSSL.PKey.EC)) {
      this.raiseSignErrorBang(
        `The given key is a ${rbObjClassname(signingKey)}. It has to be an OpenSSL::PKey::EC instance`,
      );
    }
    if (!signingKey.isPrivate()) this.raiseSignErrorBang("The given key is not a private key");

    const keyAlgorithm = this.signingKeyAlgorithm(signingKey);
    if (this.alg !== keyAlgorithm) {
      this.raiseSignErrorBang(
        `payload algorithm is ${this.alg} but ${keyAlgorithm} signing key was provided`,
      );
    }

    return this.asn1ToRaw(
      signingKey.dsaSignAsn1(OpenSSL.Digest.new(this.digest).digest(data)),
      signingKey,
    );
  }

  verify({
    data,
    signature,
    verificationKey,
  }: {
    data: string | Uint8Array;
    signature: string | Uint8Array;
    verificationKey: unknown;
  }): boolean {
    try {
      if (verificationKey instanceof OpenSSL.PKey.EC.Point) {
        verificationKey = Ecdsa.createPublicKeyFromPoint(verificationKey);
      }

      if (!(verificationKey instanceof OpenSSL.PKey.EC)) {
        this.raiseVerifyErrorBang(
          `The given key is a ${rbObjClassname(verificationKey)}. It has to be an OpenSSL::PKey::EC instance`,
        );
      }

      const curveDefinition = this.curveByName(verificationKey.group.curveName);
      const keyAlgorithm = curveDefinition.algorithm;
      if (this.alg !== keyAlgorithm) {
        throw new IncorrectAlgorithm(
          `payload algorithm is ${this.alg} but ${keyAlgorithm} verification key was provided`,
        );
      }

      return verificationKey.dsaVerifyAsn1(
        OpenSSL.Digest.new(this.digest).digest(data),
        this.rawToAsn1(signature, verificationKey),
      );
    } catch (e) {
      if (e instanceof OpenSSL.PKey.PKeyError) {
        throw new VerificationError("Signature verification raised");
      }
      throw e;
    }
  }

  static curveByName(name: string): { algorithm: string; digest: string } {
    if (!Object.hasOwn(NAMED_CURVES, name)) {
      throw new UnsupportedEcdsaCurve(`The ECDSA curve '${name}' is not supported`);
    }
    return NAMED_CURVES[name];
  }

  static createPublicKeyFromPoint(point: Point): EC {
    if (isOpenssl3()) {
      const sequence = new OpenSSL.ASN1.Sequence([
        new OpenSSL.ASN1.Sequence([
          new OpenSSL.ASN1.ObjectId("id-ecPublicKey"),
          new OpenSSL.ASN1.ObjectId(point.group.curveName),
        ]),
        new OpenSSL.ASN1.BitString(point.toOctetString("uncompressed")),
      ]);
      return new OpenSSL.PKey.EC(sequence.toDer());
    }
    const key = new OpenSSL.PKey.EC(point.group.curveName);
    key.publicKey = point;
    return key;
  }

  /** @internal */
  private curveByName(name: string): { algorithm: string; digest: string } {
    return Ecdsa.curveByName(name);
  }

  /** @internal */
  private signingKeyAlgorithm(signingKey: EC): string {
    const curveName = signingKey.group.curveName;
    if (!Object.hasOwn(NAMED_CURVES, curveName)) {
      this.raiseSignErrorBang(`The ECDSA curve '${curveName}' is not supported`);
    }
    return NAMED_CURVES[curveName].algorithm;
  }

  /** @internal */
  private rawToAsn1(signature: string | Uint8Array, privateKey: EC): Uint8Array {
    const byteSize = Math.trunc((privateKey.group.degree + 7) / 8);
    const sigBytes = bytes(signature).slice(0, byteSize);
    const sigChar = bytes(signature).slice(byteSize);
    return new OpenSSL.ASN1.Sequence(
      [sigBytes, sigChar].map((int) => new OpenSSL.ASN1.Integer(new OpenSSL.BN(int, 2))),
    ).toDer();
  }

  /** @internal */
  private asn1ToRaw(signature: Uint8Array, publicKey: EC): Uint8Array {
    const byteSize = Math.trunc((publicKey.group.degree + 7) / 8);
    const values = OpenSSL.ASN1.decode(signature).value as {
      value: InstanceType<typeof OpenSSL.BN>;
    }[];
    const parts = values.map((value) => {
      const raw = value.value.toS(2);
      const out = new Uint8Array(Math.max(byteSize, raw.length));
      out.set(raw, out.length - raw.length);
      return out;
    });
    const joined = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) {
      joined.set(p, o);
      o += p.length;
    }
    return joined;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type */
export interface Ecdsa extends SigningAlgorithm {}

include(Ecdsa, SigningAlgorithm);

for (const v of Object.values(NAMED_CURVES)) {
  (Ecdsa as typeof Ecdsa & typeof SigningAlgorithm.ClassMethods).registerAlgorithm(
    new Ecdsa(v.algorithm, v.digest),
  );
}

JWTJWASeat.Ecdsa = Ecdsa;
