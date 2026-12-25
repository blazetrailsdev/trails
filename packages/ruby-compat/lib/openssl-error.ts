import { StandardError } from "./standard-error.js";

/**
 * @internal
 * @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2616`
 */
export const SSL_VERIFY_CODES = [
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "CERT_REVOKED",
  "CERT_UNTRUSTED",
  "CERT_REJECTED",
  "CERT_CHAIN_TOO_LONG",
  "CERT_SIGNATURE_FAILURE",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "HOSTNAME_MISMATCH",
];

/**
 * A host TLS error, which `SSLError` claims (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2616`).
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _isHostSslError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return (
    typeof code === "string" &&
    (code.startsWith("ERR_SSL_") || code.startsWith("ERR_TLS_") || SSL_VERIFY_CODES.includes(code))
  );
}

/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl.c:1129` */
export class OpenSSLError extends StandardError {
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2616`, `SSLError < OpenSSLError` */
  static [Symbol.hasInstance](error: unknown): boolean {
    return (
      Function.prototype[Symbol.hasInstance].call(this, error) ||
      (this === OpenSSLError && _isHostSslError(error))
    );
  }
}
