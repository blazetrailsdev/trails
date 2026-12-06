import { JWK as JWTJWKSeat } from "../namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { isPlainHash, rbCString } from "@blazetrails/ruby-compat/object";
import { Base64 } from "../base64.js";
import { JWKError } from "../error.js";
import { KeyBase, type KeyBaseOptions } from "./key-base.js";

const KTY = "oct";
const HMAC_PUBLIC_KEY_ELEMENTS = Object.freeze(["kty"]);
const HMAC_PRIVATE_KEY_ELEMENTS = Object.freeze(["k"]);
const HMAC_KEY_ELEMENTS = Object.freeze([
  ...HMAC_PRIVATE_KEY_ELEMENTS,
  ...HMAC_PUBLIC_KEY_ELEMENTS,
]);

export class HMAC extends KeyBase {
  static readonly KTY = KTY;
  static readonly KTYS: readonly unknown[] = Object.freeze([KTY, rbCString, HMAC]);
  static readonly HMAC_PUBLIC_KEY_ELEMENTS = HMAC_PUBLIC_KEY_ELEMENTS;
  static readonly HMAC_PRIVATE_KEY_ELEMENTS = HMAC_PRIVATE_KEY_ELEMENTS;
  static readonly HMAC_KEY_ELEMENTS = HMAC_KEY_ELEMENTS;

  /** @internal */
  declare private _secret?: Uint8Array;

  constructor(
    key: unknown,
    params: Record<string, unknown> | string | null = null,
    options: KeyBaseOptions = {},
  ) {
    params ??= {};

    if (typeof params === "string") params = { kid: params };

    const keyParams = HMAC.extractKeyParams(key);

    params = { ...params };
    HMAC.checkJwk(keyParams, params);

    super(options, { ...keyParams, ...params });
  }

  keypair(): Uint8Array {
    return this.secret();
  }

  isPrivate(): boolean {
    return true;
  }

  publicKey(): null {
    return null;
  }

  verifyKey(): Uint8Array {
    return this.secret();
  }

  signingKey(): Uint8Array {
    return this.secret();
  }

  export(options: { includePrivate?: boolean } = {}): Record<string, unknown> {
    const exported = { ...this.parameters };
    if (!(this.isPrivate() && options.includePrivate === true)) {
      for (const k of HMAC_PRIVATE_KEY_ELEMENTS) delete exported[k];
    }
    return exported;
  }

  members(): Record<string, unknown> {
    return Object.fromEntries(HMAC_KEY_ELEMENTS.map((i) => [i, this.get(i)]));
  }

  keyDigest(): string {
    const sequence = new OpenSSL.ASN1.Sequence([
      new OpenSSL.ASN1.UTF8String(this.signingKey()),
      new OpenSSL.ASN1.UTF8String(KTY),
    ]);
    return OpenSSL.Digest.SHA256.hexdigest(sequence.toDer());
  }

  override set(key: string, value: unknown): void {
    if (HMAC_KEY_ELEMENTS.includes(key)) {
      throw new ArgumentError("cannot overwrite cryptographic key attributes");
    }

    super.set(key, value);
  }

  /** @internal */
  private secret(): Uint8Array {
    return (this._secret ??= Base64.urlDecode(this.get("k") as string));
  }

  /** @internal */
  private static extractKeyParams(key: unknown): Record<string, unknown> {
    if (key instanceof HMAC) return key.export({ includePrivate: true });
    if (typeof key === "string" || key instanceof Uint8Array)
      return { kty: KTY, k: Base64.urlEncode(key) };
    if (isPlainHash(key)) return { ...key };

    throw new ArgumentError("key must be of type String or Hash with key parameters");
  }

  /** @internal */
  private static checkJwk(keypair: Record<string, unknown>, params: Record<string, unknown>): void {
    if (HMAC_KEY_ELEMENTS.some((k) => Object.hasOwn(params, k))) {
      throw new ArgumentError("cannot overwrite cryptographic key attributes");
    }
    if (keypair.kty !== KTY) {
      throw new JWKError(`Incorrect 'kty' value: ${keypair.kty}, expected ${KTY}`);
    }
    if (keypair.k == null || keypair.k === false) {
      throw new JWKError("Key format is invalid for HMAC");
    }
  }

  static import(jwkData: Record<string, unknown>): HMAC {
    return new this(jwkData);
  }
}

JWTJWKSeat.HMAC = HMAC;
