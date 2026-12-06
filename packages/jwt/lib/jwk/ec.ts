import { JWK as JWTJWKSeat } from "../namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { excSetupMessage } from "@blazetrails/ruby-compat/exception";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { PointError } from "@blazetrails/ruby-compat/openssl-pkey-ec";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { pack, unpack } from "@blazetrails/ruby-compat/array";
import { Base64 } from "../base64.js";
import { JWKError } from "../error.js";
import { JWA } from "../jwa.js";
import { Ecdsa } from "../jwa/ecdsa.js";
import type { SigningAlgorithm } from "../jwa/signing-algorithm.js";
import { isOpenssl3 } from "../version.js";
import { KeyBase, type KeyBaseOptions } from "./key-base.js";

type PKeyEC = InstanceType<typeof OpenSSL.PKey.EC>;
type Point = InstanceType<typeof OpenSSL.PKey.EC.Point>;

const KTY = "EC";
const BINARY = 2;
const EC_PUBLIC_KEY_ELEMENTS = Object.freeze(["kty", "crv", "x", "y"]);
const EC_PRIVATE_KEY_ELEMENTS = Object.freeze(["d"]);
const EC_KEY_ELEMENTS = Object.freeze([...EC_PRIVATE_KEY_ELEMENTS, ...EC_PUBLIC_KEY_ELEMENTS]);
const ZERO_BYTE = Uint8Array.of(0);

export class EC extends KeyBase {
  static readonly KTY = KTY;
  static readonly KTYS: readonly unknown[] = Object.freeze([KTY, OpenSSL.PKey.EC, EC]);
  static readonly BINARY = BINARY;
  static readonly EC_PUBLIC_KEY_ELEMENTS = EC_PUBLIC_KEY_ELEMENTS;
  static readonly EC_PRIVATE_KEY_ELEMENTS = EC_PRIVATE_KEY_ELEMENTS;
  static readonly EC_KEY_ELEMENTS = EC_KEY_ELEMENTS;
  static readonly ZERO_BYTE = ZERO_BYTE;

  /** @internal */
  declare private _ecKey?: PKeyEC;

  constructor(
    key: unknown,
    params: Record<string, unknown> | string | null = null,
    options: KeyBaseOptions = {},
  ) {
    params ??= {};

    if (typeof params === "string") params = { kid: params };

    const keyParams = EC.extractKeyParams(key);

    params = { ...params };
    EC.checkJwkParamsBang(keyParams, params);

    super(options, { ...keyParams, ...params });
    if (key instanceof OpenSSL.PKey.EC) this._ecKey = key;
  }

  keypair(): PKeyEC {
    return this.ecKey();
  }

  isPrivate(): boolean {
    return this.ecKey().isPrivate();
  }

  signingKey(): PKeyEC {
    return this.ecKey();
  }

  verifyKey(): PKeyEC {
    return this.ecKey();
  }

  publicKey(): PKeyEC {
    return this.ecKey();
  }

  members(): Record<string, unknown> {
    return Object.fromEntries(EC_PUBLIC_KEY_ELEMENTS.map((i) => [i, this.get(i)]));
  }

  export(options: { includePrivate?: boolean } = {}): Record<string, unknown> {
    const exported = { ...this.parameters };
    if (!(this.isPrivate() && options.includePrivate === true)) {
      for (const k of EC_PRIVATE_KEY_ELEMENTS) delete exported[k];
    }
    return exported;
  }

  keyDigest(): string {
    const [, xOctets, yOctets] = EC.keypairComponents(this.ecKey());
    const sequence = new OpenSSL.ASN1.Sequence([
      new OpenSSL.ASN1.Integer(new OpenSSL.BN(xOctets, BINARY)),
      new OpenSSL.ASN1.Integer(new OpenSSL.BN(yOctets, BINARY)),
    ]);
    return OpenSSL.Digest.SHA256.hexdigest(sequence.toDer());
  }

  override set(key: string, value: unknown): void {
    if (EC_KEY_ELEMENTS.includes(key)) {
      throw new ArgumentError("cannot overwrite cryptographic key attributes");
    }

    super.set(key, value);
  }

  override get jwa(): SigningAlgorithm {
    if (this.get("alg") != null && this.get("alg") !== false) return super.jwa;

    const curveName = EC.toOpensslCurve(this.get("crv") as string);
    return JWA.resolve(Ecdsa.curveByName(curveName).algorithm);
  }

  /** @internal */
  private ecKey(): PKeyEC {
    return (this._ecKey ??= this.createEcKey(
      this.get("crv") as string,
      this.get("x") as string,
      this.get("y") as string,
      this.get("d") as string | undefined,
    ));
  }

  /** @internal */
  private static extractKeyParams(key: unknown): Record<string, unknown> {
    if (key instanceof EC) return key.export({ includePrivate: true });
    if (key instanceof OpenSSL.PKey.EC) return EC.parseEcKey(key);
    if (isPlainHash(key)) return { ...key };

    throw new ArgumentError("key must be of type OpenSSL::PKey::EC or Hash with key parameters");
  }

  /** @internal */
  private static checkJwkParamsBang(
    keyParams: Record<string, unknown>,
    params: Record<string, unknown>,
  ): void {
    if (EC_KEY_ELEMENTS.some((k) => Object.hasOwn(params, k))) {
      throw new ArgumentError("cannot overwrite cryptographic key attributes");
    }
    if (keyParams.kty !== KTY) {
      throw new JWKError(`Incorrect 'kty' value: ${keyParams.kty}, expected ${KTY}`);
    }
    if (keyParams.crv == null || keyParams.x == null || keyParams.y == null) {
      throw new JWKError("Key format is invalid for EC");
    }
  }

  /** @internal */
  private static keypairComponents(ecKeypair: PKeyEC): [string, Uint8Array, Uint8Array] {
    const encodedPoint = ecKeypair.publicKey!.toBn().toS(BINARY);
    let crv: string;
    let xOctets: Uint8Array;
    let yOctets: Uint8Array;
    switch (ecKeypair.group.curveName) {
      case "prime256v1":
        crv = "P-256";
        [xOctets, yOctets] = unpack(encodedPoint, "xa32a32") as Uint8Array[];
        break;
      case "secp256k1":
        crv = "P-256K";
        [xOctets, yOctets] = unpack(encodedPoint, "xa32a32") as Uint8Array[];
        break;
      case "secp384r1":
        crv = "P-384";
        [xOctets, yOctets] = unpack(encodedPoint, "xa48a48") as Uint8Array[];
        break;
      case "secp521r1":
        crv = "P-521";
        [xOctets, yOctets] = unpack(encodedPoint, "xa66a66") as Uint8Array[];
        break;
      default:
        throw new JWKError(`Unsupported curve '${ecKeypair.group.curveName}'`);
    }
    return [crv, xOctets, yOctets];
  }

  /** @internal */
  private static encodeOctets(octets: Uint8Array | undefined): string | undefined {
    if (octets === undefined) return undefined;

    return Base64.urlEncode(octets);
  }

  /** @internal */
  private static parseEcKey(key: PKeyEC): Record<string, unknown> {
    const [crv, xOctets, yOctets] = EC.keypairComponents(key);
    const octets = key.privateKey?.toBn()?.toS(BINARY);
    return Object.fromEntries(
      Object.entries({
        kty: KTY,
        crv,
        x: EC.encodeOctets(xOctets),
        y: EC.encodeOctets(yOctets),
        d: EC.encodeOctets(octets),
      }).filter(([, v]) => v != null),
    );
  }

  /** @internal */
  private createPoint(jwkCrv: string, jwkX: string, jwkY: string): Point {
    const curve = EC.toOpensslCurve(jwkCrv);
    const xOctets = this.decodeOctets(jwkX);
    const yOctets = this.decodeOctets(jwkY);

    try {
      return new OpenSSL.PKey.EC.Point(
        new OpenSSL.PKey.EC.Group(curve),
        new OpenSSL.BN(pack([0x04, xOctets, yOctets], "Ca*a*"), 2),
      );
    } catch (e) {
      if (!(e instanceof PointError)) throw e;

      throw excSetupMessage(new JWKError(`Invalid EC point for curve ${jwkCrv}`), e);
    }
  }

  /** @internal */
  declare private createEcKey: (
    jwkCrv: string,
    jwkX: string,
    jwkY: string,
    jwkD: string | undefined,
  ) => PKeyEC;

  /** @internal */
  private decodeOctets(base64EncodedCoordinate: string): Uint8Array {
    const bytes = Base64.urlDecode(base64EncodedCoordinate);
    if (bytes.length % 2 === 1) {
      return new Uint8Array([...ZERO_BYTE, ...bytes]);
    } else {
      return bytes;
    }
  }

  static import(jwkData: Record<string, unknown>): EC {
    return new this(jwkData);
  }

  static toOpensslCurve(crv: string): string {
    switch (crv) {
      case "P-256":
        return "prime256v1";
      case "P-384":
        return "secp384r1";
      case "P-521":
        return "secp521r1";
      case "secp256k1":
      case "P-256K":
        return "secp256k1";
      default:
        throw new JWKError("Invalid curve provided");
    }
  }
}

type ECInternals = {
  createPoint(jwkCrv: string, jwkX: string, jwkY: string): Point;
  decodeOctets(base64EncodedCoordinate: string): Uint8Array;
  createEcKey(jwkCrv: string, jwkX: string, jwkY: string, jwkD: string | undefined): PKeyEC;
};

if (isOpenssl3()) {
  (EC.prototype as unknown as ECInternals).createEcKey = function createEcKey(
    this: ECInternals,
    jwkCrv: string,
    jwkX: string,
    jwkY: string,
    jwkD: string | undefined,
  ): PKeyEC {
    const point = this.createPoint(jwkCrv, jwkX, jwkY);

    if (jwkD == null) return Ecdsa.createPublicKeyFromPoint(point);

    const sequence = new OpenSSL.ASN1.Sequence([
      new OpenSSL.ASN1.Integer(1),
      new OpenSSL.ASN1.OctetString(new OpenSSL.BN(this.decodeOctets(jwkD), 2).toS(2)),
      new OpenSSL.ASN1.ObjectId(point.group.curveName, 0, "EXPLICIT"),
      new OpenSSL.ASN1.BitString(point.toOctetString("uncompressed"), 1, "EXPLICIT"),
    ]);
    return new OpenSSL.PKey.EC(sequence.toDer());
  };
} else {
  (EC.prototype as unknown as ECInternals).createEcKey = function createEcKey(
    this: ECInternals,
    jwkCrv: string,
    jwkX: string,
    jwkY: string,
    jwkD: string | undefined,
  ): PKeyEC {
    const point = this.createPoint(jwkCrv, jwkX, jwkY);

    const key = Ecdsa.createPublicKeyFromPoint(point);
    if (jwkD != null) key.privateKey = new OpenSSL.BN(this.decodeOctets(jwkD), 2);
    return key;
  };
}

JWTJWKSeat.EC = EC;
