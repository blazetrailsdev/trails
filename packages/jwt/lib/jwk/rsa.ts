import { JWK as JWTJWKSeat } from "../namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { isPlainHash, rbModMethodDefined } from "@blazetrails/ruby-compat/object";
import { Base64 } from "../base64.js";
import { JWKError } from "../error.js";
import { isOpenssl3 } from "../version.js";
import { KeyBase, type KeyBaseOptions } from "./key-base.js";

type PKeyRSA = InstanceType<typeof OpenSSL.PKey.RSA>;
type BN = InstanceType<typeof OpenSSL.BN>;

const BINARY = 2;
const KTY = "RSA";
const RSA_PUBLIC_KEY_ELEMENTS = Object.freeze(["kty", "n", "e"]);
const RSA_PRIVATE_KEY_ELEMENTS = Object.freeze(["d", "p", "q", "dp", "dq", "qi"]);
const RSA_KEY_ELEMENTS = Object.freeze([...RSA_PRIVATE_KEY_ELEMENTS, ...RSA_PUBLIC_KEY_ELEMENTS]);

const RSA_OPT_PARAMS = Object.freeze(["p", "q", "dp", "dq", "qi"]);
const RSA_ASN1_SEQUENCE = Object.freeze(["n", "e", "d", ...RSA_OPT_PARAMS]);

export class RSA extends KeyBase {
  static readonly BINARY = BINARY;
  static readonly KTY = KTY;
  static readonly KTYS: readonly unknown[] = Object.freeze([KTY, OpenSSL.PKey.RSA, RSA]);
  static readonly RSA_PUBLIC_KEY_ELEMENTS = RSA_PUBLIC_KEY_ELEMENTS;
  static readonly RSA_PRIVATE_KEY_ELEMENTS = RSA_PRIVATE_KEY_ELEMENTS;
  static readonly RSA_KEY_ELEMENTS = RSA_KEY_ELEMENTS;
  static readonly RSA_OPT_PARAMS = RSA_OPT_PARAMS;
  static readonly RSA_ASN1_SEQUENCE = RSA_ASN1_SEQUENCE;

  /** @internal */
  declare private _rsaKey?: PKeyRSA;

  constructor(
    key: unknown,
    params: Record<string, unknown> | string | null = null,
    options: KeyBaseOptions = {},
  ) {
    params ??= {};

    if (typeof params === "string") params = { kid: params };

    const keyParams = RSA.extractKeyParams(key);

    params = { ...params };
    RSA.checkJwkParamsBang(keyParams, params);

    super(options, { ...keyParams, ...params });
    if (key instanceof OpenSSL.PKey.RSA) this._rsaKey = key;
  }

  keypair(): PKeyRSA {
    return this.rsaKey();
  }

  isPrivate(): boolean {
    return this.rsaKey().isPrivate();
  }

  publicKey(): PKeyRSA {
    return this.rsaKey().publicKey;
  }

  signingKey(): PKeyRSA | null {
    return this.isPrivate() ? this.rsaKey() : null;
  }

  verifyKey(): PKeyRSA {
    return this.rsaKey().publicKey;
  }

  export(options: { includePrivate?: boolean } = {}): Record<string, unknown> {
    const exported = { ...this.parameters };
    if (!(this.isPrivate() && options.includePrivate === true)) {
      for (const k of RSA_PRIVATE_KEY_ELEMENTS) delete exported[k];
    }

    return exported;
  }

  members(): Record<string, unknown> {
    return Object.fromEntries(RSA_PUBLIC_KEY_ELEMENTS.map((i) => [i, this.get(i)]));
  }

  keyDigest(): string {
    const sequence = new OpenSSL.ASN1.Sequence([
      new OpenSSL.ASN1.Integer(this.publicKey().n),
      new OpenSSL.ASN1.Integer(this.publicKey().e),
    ]);
    return OpenSSL.Digest.SHA256.hexdigest(sequence.toDer());
  }

  override set(key: string, value: unknown): void {
    if (RSA_KEY_ELEMENTS.includes(key)) {
      throw new ArgumentError("cannot overwrite cryptographic key attributes");
    }

    super.set(key, value);
  }

  /** @internal */
  private rsaKey(): PKeyRSA {
    return (this._rsaKey ??= (this.constructor as typeof RSA).createRsaKey(
      this.jwkAttributes(...RSA_KEY_ELEMENTS.filter((e) => e !== "kty")),
    ));
  }

  /** @internal */
  private static extractKeyParams(key: unknown): Record<string, unknown> {
    if (key instanceof RSA) return key.export({ includePrivate: true });
    if (key instanceof OpenSSL.PKey.RSA) return RSA.parseRsaKey(key);
    if (isPlainHash(key)) return { ...key };

    throw new ArgumentError("key must be of type OpenSSL::PKey::RSA or Hash with key parameters");
  }

  /** @internal */
  private static checkJwkParamsBang(
    keyParams: Record<string, unknown>,
    params: Record<string, unknown>,
  ): void {
    if (RSA_KEY_ELEMENTS.some((k) => Object.hasOwn(params, k))) {
      throw new ArgumentError("cannot overwrite cryptographic key attributes");
    }
    if (keyParams.kty !== KTY) {
      throw new JWKError(`Incorrect 'kty' value: ${keyParams.kty ?? ""}, expected ${KTY}`);
    }
    if (
      keyParams.n == null ||
      keyParams.n === false ||
      keyParams.e == null ||
      keyParams.e === false
    ) {
      throw new JWKError("Key format is invalid for RSA");
    }
  }

  /** @internal */
  private static parseRsaKey(key: PKeyRSA): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries({
        kty: KTY,
        n: RSA.encodeOpenSslBn(key.n),
        e: RSA.encodeOpenSslBn(key.e),
        d: RSA.encodeOpenSslBn(key.d),
        p: RSA.encodeOpenSslBn(key.p),
        q: RSA.encodeOpenSslBn(key.q),
        dp: RSA.encodeOpenSslBn(key.dmp1),
        dq: RSA.encodeOpenSslBn(key.dmq1),
        qi: RSA.encodeOpenSslBn(key.iqmp),
      }).filter(([, v]) => v != null),
    );
  }

  /** @internal */
  private jwkAttributes(...attributes: string[]): Record<string, BN | null> {
    const hash: Record<string, BN | null> = {};
    for (const attribute of attributes) {
      hash[attribute] = this.decodeOpenSslBn(this.get(attribute) as string | null | undefined);
    }
    return hash;
  }

  /** @internal */
  private static encodeOpenSslBn(keyPart: BN | null): string | null {
    if (keyPart == null) return null;

    return Base64.urlEncode(keyPart.toS(BINARY));
  }

  /** @internal */
  private decodeOpenSslBn(jwkData: string | null | undefined): BN | null {
    return (this.constructor as typeof RSA).decodeOpenSslBn(jwkData);
  }

  static import(jwkData: Record<string, unknown>): RSA {
    return new this(jwkData);
  }

  static decodeOpenSslBn(jwkData: string | null | undefined): BN | null {
    if (jwkData == null) return null;

    return new OpenSSL.BN(Base64.urlDecode(jwkData), BINARY);
  }

  static createRsaKeyUsingDer(rsaParameters: Record<string, BN | null>): PKeyRSA {
    this.validateRsaParametersBang(rsaParameters);

    const sequence: InstanceType<typeof OpenSSL.ASN1.Integer>[] = [];
    for (const key of RSA_ASN1_SEQUENCE) {
      if (rsaParameters[key] == null) continue;

      sequence.push(new OpenSSL.ASN1.Integer(rsaParameters[key]));
    }

    if (sequence.length > 2) {
      sequence.unshift(new OpenSSL.ASN1.Integer(0));

      if (sequence.length < RSA_ASN1_SEQUENCE.length) {
        throw new JWKError(
          "Creating a RSA key with a private key requires the CRT parameters to be defined",
        );
      }
    }

    return new OpenSSL.PKey.RSA(new OpenSSL.ASN1.Sequence(sequence).toDer());
  }

  static createRsaKeyUsingSets(rsaParameters: Record<string, BN | null>): PKeyRSA {
    this.validateRsaParametersBang(rsaParameters);

    const rsaKey = new OpenSSL.PKey.RSA();
    rsaKey.setKey(rsaParameters.n, rsaParameters.e, rsaParameters.d);
    if (rsaParameters.p != null && rsaParameters.q != null) {
      rsaKey.setFactors(rsaParameters.p, rsaParameters.q);
    }
    if (rsaParameters.dp != null && rsaParameters.dq != null && rsaParameters.qi != null) {
      rsaKey.setCrtParams(rsaParameters.dp, rsaParameters.dq, rsaParameters.qi);
    }
    return rsaKey;
  }

  static createRsaKeyUsingAccessors(rsaParameters: Record<string, BN | null>): PKeyRSA {
    this.validateRsaParametersBang(rsaParameters);

    const rsaKey = new OpenSSL.PKey.RSA() as unknown as Record<string, BN | null>;
    rsaKey.n = rsaParameters.n;
    rsaKey.e = rsaParameters.e;
    if (rsaParameters.d != null) rsaKey.d = rsaParameters.d;
    if (rsaParameters.p != null) rsaKey.p = rsaParameters.p;
    if (rsaParameters.q != null) rsaKey.q = rsaParameters.q;
    if (rsaParameters.dp != null) rsaKey.dmp1 = rsaParameters.dp;
    if (rsaParameters.dq != null) rsaKey.dmq1 = rsaParameters.dq;
    if (rsaParameters.qi != null) rsaKey.iqmp = rsaParameters.qi;
    return rsaKey as unknown as PKeyRSA;
  }

  static validateRsaParametersBang(rsaParameters: Record<string, unknown>): void {
    if (!Object.hasOwn(rsaParameters, "d")) return;

    const parameters = RSA_OPT_PARAMS.filter((p) => !Object.hasOwn(rsaParameters, p));
    if (parameters.length === 0 || parameters.length === RSA_OPT_PARAMS.length) return;

    throw new JWKError(
      "When one of p, q, dp, dq or qi is given all the other optimization parameters also needs to be defined",
    );
  }

  static createRsaKey = isOpenssl3()
    ? RSA.createRsaKeyUsingDer
    : rbModMethodDefined(OpenSSL.PKey.RSA, "setKey")
      ? RSA.createRsaKeyUsingSets
      : RSA.createRsaKeyUsingAccessors;
}

JWTJWKSeat.RSA = RSA;
