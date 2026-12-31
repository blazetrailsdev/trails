import { getCrypto, type VerifyOptions } from "./crypto-adapter.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { ASN1, type ASN1Data, type ObjectId } from "./openssl-asn1.js";
import { OpenSSLError } from "./openssl-error.js";
import { TypeError as RbTypeError } from "./type-error.js";

/**
 * `OpenSSL::PKey::PKeyError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1739`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class PKeyError extends OpenSSLError {}

const RAW_KEY_LENGTHS: Readonly<Record<string, number>> = Object.freeze({
  ED25519: 32,
  ED448: 57,
  X25519: 32,
  X448: 56,
});

/**
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:778
 */
export function _pem(label: string, der: Uint8Array): string {
  const base64 = btoa(String.fromCharCode(...der));
  const lines = base64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
}

/**
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:184
 */
export function _unpem(text: string): { label: string; der: Uint8Array } | null {
  const m = text.match(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/);
  if (!m) return null;
  const bin = atob(m[2].replace(/\s+/g, ""));
  return { label: m[1], der: Uint8Array.from(bin, (ch) => ch.charCodeAt(0)) };
}

/**
 * The host's verdict on a signature, or `null` where the host cannot give one
 * and the key verifies it itself.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1194
 */
export function _hostVerify(
  digest: string | null,
  key: PKey,
  signature: Uint8Array,
  data: Uint8Array,
  options?: VerifyOptions,
): boolean | null {
  const crypto = getCrypto();
  if (crypto.verify === undefined) return null;
  try {
    return crypto.verify(digest, data, key.publicToDer(), signature, options);
  } catch {
    return null;
  }
}

/**
 * `OpenSSL::PKey::PKey` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1745`): the
 * parent of `RSA` and `EC`, and the class of a key of any other type. Those are
 * Ed25519, Ed448, X25519 and X448, whose operations are the host's.
 *
 * @noRailsEquivalent PERMANENT
 */
export class PKey {
  private _raw: {
    oid: string;
    publicDer: Uint8Array | null;
    privateDer: Uint8Array | null;
  } | null = null;

  /**
   * `ossl_pkey_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:648`).
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor() {
    if (new.target === PKey) {
      throw new RbTypeError("OpenSSL::PKey::PKey can't be instantiated directly");
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static _new(oid: string, publicDer: Uint8Array | null, privateDer: Uint8Array | null): PKey {
    const pkey = Object.create(PKey.prototype) as PKey;
    pkey._raw = { oid, publicDer, privateDer };
    return pkey;
  }

  /**
   * A key of one of this class's own types out of its SubjectPublicKeyInfo or
   * PKCS #8 DER, `null` for any other type.
   *
   * @internal
   * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:230
   */
  static _read(der: Uint8Array): PKey | null {
    try {
      const items = ASN1.decode(der).value as ASN1Data[];
      const at = items[0] instanceof ASN1.Integer ? 1 : 0;
      const oid = ((items[at].value as ASN1Data[])[0] as ObjectId).value as string;
      if (!Object.hasOwn(RAW_KEY_LENGTHS, oid)) return null;
      let raw = items[at + 1].value as Uint8Array;
      if (at === 1) raw = ASN1.decode(raw).value as Uint8Array;
      if (raw.length !== RAW_KEY_LENGTHS[oid]) return null;
      return at === 1 ? PKey._new(oid, null, der.slice()) : PKey._new(oid, der.slice(), null);
    } catch {
      return null;
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:693` */
  get oid(): string {
    return this._raw!.oid;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1008` */
  publicToDer(): Uint8Array {
    const raw = this._raw!;
    if (raw.publicDer === null) {
      const crypto = getCrypto();
      if (crypto.publicKeyDer === undefined) {
        throw new NotImplementedError(`the crypto adapter has no ${raw.oid} keys`);
      }
      raw.publicDer = new Uint8Array(crypto.publicKeyDer(raw.privateDer!));
    }
    return raw.publicDer;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1020` */
  publicToPem(): string {
    return _pem("PUBLIC KEY", this.publicToDer());
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:940` */
  privateToDer(): Uint8Array {
    const der = this._raw!.privateDer;
    if (der === null) throw new PKeyError("i2d_PKCS8PrivateKey_bio");
    return der;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:965` */
  privateToPem(): string {
    return _pem("PRIVATE KEY", this.privateToDer());
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1090` */
  sign(digest: string | { algorithm: string } | null, data: string | Uint8Array): Uint8Array {
    if (digest !== null) throw new PKeyError("EVP_DigestSignInit: invalid digest");
    if (this._raw!.privateDer === null) {
      throw new PKeyError("EVP_DigestSign: not a private key");
    }
    const crypto = getCrypto();
    if (crypto.sign === undefined) {
      throw new NotImplementedError(`the crypto adapter has no ${this.oid} signatures`);
    }
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    try {
      return new Uint8Array(crypto.sign(null, bytes, this.privateToPem()));
    } catch {
      throw new PKeyError("EVP_DigestSignInit");
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1194` */
  verify(
    digest: string | { algorithm: string } | null,
    signature: string | Uint8Array,
    data: string | Uint8Array,
  ): boolean {
    if (digest !== null) throw new PKeyError("EVP_DigestVerifyInit: invalid digest");
    const crypto = getCrypto();
    if (crypto.verify === undefined) {
      throw new NotImplementedError(`the crypto adapter has no ${this.oid} signatures`);
    }
    const bytes = (value: string | Uint8Array): Uint8Array =>
      typeof value === "string" ? new TextEncoder().encode(value) : value;
    const der = this.publicToDer();
    try {
      return crypto.verify(null, bytes(data), der, bytes(signature));
    } catch {
      throw new PKeyError("EVP_DigestVerifyInit");
    }
  }
}

/**
 * `ossl_pkey_s_generate_key` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:611`), for
 * the types that take no parameters.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function generateKey(algoName: string): PKey {
  const oid = algoName.toUpperCase();
  if (!Object.hasOwn(RAW_KEY_LENGTHS, oid)) {
    throw new PKeyError(`EVP_PKEY_CTX_new_from_name: unsupported (${algoName})`);
  }
  const crypto = getCrypto();
  if (crypto.generateKeyPair === undefined) {
    throw new NotImplementedError(`the crypto adapter has no ${oid} key generation`);
  }
  const { publicKeyDer, privateKeyDer } = crypto.generateKeyPair(
    oid.toLowerCase() as "ed25519" | "ed448" | "x25519" | "x448",
  );
  return PKey._new(oid, new Uint8Array(publicKeyDer), new Uint8Array(privateKeyDer));
}
