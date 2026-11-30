import { getCrypto } from "./crypto-adapter.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { StandardError } from "./standard-error.js";

/**
 * `OpenSSL::KDF::KDFError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_kdf.c:302`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class KDFError extends StandardError {}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_kdf.c:176
 */
function _bytes(value: string | Uint8Array): Uint8Array {
  return typeof value === "string"
    ? Uint8Array.from(value, (ch) => ch.charCodeAt(0) & 0xff)
    : value;
}

/** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_kdf.c:298 */
export const KDF = {
  KDFError,

  /**
   * `kdf_hkdf` (`vendor/ruby/v3.3.11/ext/openssl/ossl_kdf.c:176`).
   *
   * @noRailsEquivalent PERMANENT
   */
  hkdf(
    ikm: string | Uint8Array,
    {
      salt,
      info,
      length,
      hash,
    }: { salt: string | Uint8Array; info: string | Uint8Array; length: number; hash: string },
  ): Uint8Array {
    const crypto = getCrypto();
    if (crypto.hkdfSync === undefined)
      throw new NotImplementedError("the crypto adapter has no HKDF");
    if (length < 0) throw new KDFError("length must be non-negative");
    try {
      return new Uint8Array(
        crypto.hkdfSync(hash.toLowerCase(), _bytes(ikm), _bytes(salt), _bytes(info), length),
      );
    } catch (e) {
      throw new KDFError((e as Error).message);
    }
  },
};
