import { getCrypto, type CipherAdapter, type DecipherAdapter } from "./crypto-adapter.js";
import { getFs, type Bytes } from "./fs-adapter.js";
import { env } from "./process-adapter.js";
import { DigestClass, DigestInstance } from "./digest.js";
import { SecureRandom } from "./secure-random.js";
import { ArgumentError } from "./argument-error.js";
import { RuntimeError } from "./runtime-error.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { NoMethodError, rbNilCheck } from "./no-method-error.js";
import { IPAddr } from "./ipaddr.js";
import { b } from "./string/b.js";
import { stringValueCStr } from "./string/support.js";
import { stringSplit } from "./string/split.js";
import { getHttpAsync, type HttpSslOptions } from "./http-adapter.js";
import { warn } from "./kernel-warn.js";
import { ASN1, ASN1Data, _decodeDottedOid, _encodeOid } from "./openssl-asn1.js";
import { BN, BNError } from "./openssl-bn.js";
import { KDF } from "./openssl-kdf.js";
import { PKCS12Error, _d2iPkcs12, _pbeFor, _pkcs12Create, _pkcs12Parse } from "./openssl-pkcs12.js";
import { EC, ECError, _fixed, _toInt, pkeyRead as ecPkeyRead } from "./openssl-pkey-ec.js";
import { PKey, PKeyError, _hostVerify, _pem, _unpem, generateKey } from "./openssl-pkey.js";
import { TopLevel, rbObjClassname } from "./object.js";
import { constSet } from "./include.js";
import { Thread } from "./thread.js";
import { TypeError as RbTypeError } from "./type-error.js";
import { OpenSSLError, SSL_VERIFY_CODES, _isHostSslError } from "./openssl-error.js";

const AEAD_MODES = ["gcm", "ccm", "ocb", "chacha20-poly1305", "siv"];

/**
 * `OpenSSL::Cipher::CipherError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:1047`).
 *
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:1047
 */
export class CipherError extends OpenSSLError {}

/**
 * `OpenSSL::SSL::SSLError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2616`). A
 * TLS failure reaches JS as the host's own error with an `ERR_SSL_` or
 * `ERR_TLS_` code, or an OpenSSL certificate-verify code, which is this class to `rescue OpenSSL::SSL::SSLError`.
 *
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2616
 */
class SSLError extends OpenSSLError {
  static [Symbol.hasInstance](error: unknown): boolean {
    return Function.prototype[Symbol.hasInstance].call(this, error) || _isHostSslError(error);
  }
}

/** `OP_ALL` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:3004`). */
const OP_ALL = 0x80000850;
/** `OP_DONT_INSERT_EMPTY_FRAGMENTS` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:3026`). */
const OP_DONT_INSERT_EMPTY_FRAGMENTS = 0x800;
/** `OP_NO_COMPRESSION` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:3029`). */
const OP_NO_COMPRESSION = 0x20000;

/**
 * `OpenSSL::X509` verify-result constants (`DefX509Const`,
 * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509.c:50-71`), keyed by the code a
 * TLS failure carries.
 */
const X509_VERIFY_RESULTS = {
  V_OK: 0,
  V_ERR_UNABLE_TO_GET_ISSUER_CERT: 2,
  V_ERR_UNABLE_TO_GET_CRL: 3,
  V_ERR_CERT_SIGNATURE_FAILURE: 7,
  V_ERR_CRL_SIGNATURE_FAILURE: 8,
  V_ERR_CERT_NOT_YET_VALID: 9,
  V_ERR_CERT_HAS_EXPIRED: 10,
  V_ERR_CRL_NOT_YET_VALID: 11,
  V_ERR_CRL_HAS_EXPIRED: 12,
  V_ERR_DEPTH_ZERO_SELF_SIGNED_CERT: 18,
  V_ERR_SELF_SIGNED_CERT_IN_CHAIN: 19,
  V_ERR_UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 20,
  V_ERR_UNABLE_TO_VERIFY_LEAF_SIGNATURE: 21,
  V_ERR_CERT_CHAIN_TOO_LONG: 22,
  V_ERR_CERT_REVOKED: 23,
  V_ERR_INVALID_CA: 24,
  V_ERR_PATH_LENGTH_EXCEEDED: 25,
  V_ERR_KEYUSAGE_NO_CERTSIGN: 32,
  V_ERR_KEYUSAGE_NO_CRL_SIGN: 35,
  V_ERR_UNSUPPORTED_CONSTRAINT_TYPE: 51,
  V_ERR_UNHANDLED_CRITICAL_EXTENSION: 34,
  V_ERR_CERT_UNTRUSTED: 27,
  V_ERR_CERT_REJECTED: 28,
  V_ERR_HOSTNAME_MISMATCH: 62,
} as const;

/**
 * `OpenSSL::X509` verify flags and purposes (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509.c:152-155`, `:235`).
 */
const X509_VERIFY_FLAGS = {
  V_FLAG_CRL_CHECK: 0x4,
  V_FLAG_CRL_CHECK_ALL: 0x8,
  PURPOSE_ANY: 7,
} as const;

/**
 * `X509_verify_cert_error_string`, which `StoreContext#error_string` answers
 * (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:709-719`).
 */
const X509_VERIFY_CERT_ERROR_STRINGS: Record<number, string> = {
  0: "ok",
  2: "unable to get issuer certificate",
  3: "unable to get certificate CRL",
  7: "certificate signature failure",
  8: "CRL signature failure",
  9: "certificate is not yet valid",
  10: "certificate has expired",
  11: "CRL is not yet valid",
  12: "CRL has expired",
  18: "self-signed certificate",
  19: "self-signed certificate in certificate chain",
  20: "unable to get local issuer certificate",
  21: "unable to verify the first certificate",
  22: "certificate chain too long",
  23: "certificate revoked",
  24: "invalid CA certificate",
  25: "path length constraint exceeded",
  27: "certificate not trusted",
  28: "certificate rejected",
  32: "key usage does not include certificate signing",
  34: "unhandled critical extension",
  35: "key usage does not include CRL signing",
  51: "unsupported name constraint type",
  62: "hostname mismatch",
};

const HANDLED_CRITICAL_EXTENSIONS = [
  "basicConstraints",
  "keyUsage",
  "subjectAltName",
  "extendedKeyUsage",
  "crlNumber",
  "crlDistributionPoints",
  "certificatePolicies",
];

/**
 * `OpenSSL::X509::StoreError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:924`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class StoreError extends OpenSSLError {}

/**
 * `OpenSSL::X509::CertificateError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:873`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class CertificateError extends OpenSSLError {}

/**
 * `OpenSSL::X509::CRLError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509crl.c:516`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class CRLError extends OpenSSLError {}

/**
 * `OpenSSL::X509::NameError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:526`).
 *
 * @noRailsEquivalent PERMANENT
 */
class NameError extends OpenSSLError {}

/**
 * `OpenSSL::X509::ExtensionError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509ext.c:450`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class ExtensionError extends OpenSSLError {}

/** @noRailsEquivalent PERMANENT */
async function _readCertDir(dir: string): Promise<string[]> {
  const fs = getFs();
  const certs: string[] = [];
  for (const name of await fs.readdir!(dir).catch(() => [])) {
    if (!/^[0-9a-f]{8}\.\d+$/.test(name)) continue;
    certs.push(new TextDecoder().decode(await fs.readFile(`${dir}/${name}`)));
  }
  return certs;
}

/**
 * `OpenSSL::X509::Store` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:920`).
 * It holds PEM text, which a TLS handshake is handed as its trust anchors, and
 * the certificates and CRLs a `StoreContext` verifies against.
 *
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:920
 */
export class Store {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _certs: string[] = [];
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _defaultPaths = false;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _trusted: Certificate[] = [];
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _crls: CRL[] = [];
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:247` */
  flags = 0;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:282` */
  purpose = 0;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:330` */
  time: Date | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:188` */
  verifyCallback: VerifyCallback | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:943` */
  error: number | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:949` */
  errorString: string | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:955` */
  chain: Certificate[] | null = null;

  /** @noRailsEquivalent PERMANENT */
  async addFile(file: string): Promise<this> {
    const text = new TextDecoder().decode(await getFs().readFile(file));
    this._certs.push(text);
    let count = 0;
    for (const [pem] of text.matchAll(
      /-----BEGIN (CERTIFICATE|X509 CRL)-----[\s\S]*?-----END \1-----/g,
    )) {
      count++;
      if (pem.includes("X509 CRL")) {
        this._crls.push(new CRL(pem));
      } else {
        this._trusted.push(new Certificate(pem));
      }
    }
    if (count === 0) throw new StoreError("X509_LOOKUP_load_file");
    return this;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:433-444` */
  addCert(cert: Certificate): this {
    this._trusted.push(cert);
    return this;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:455-466` */
  addCrl(crl: CRL): this {
    this._crls.push(crl);
    return this;
  }

  /** @noRailsEquivalent PERMANENT */
  setDefaultPaths(): null {
    this._defaultPaths = true;
    return null;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:488-503` */
  verify(cert: Certificate, chain: Certificate[] | null = null): boolean {
    const ctx = new StoreContext(this, cert, chain);
    const result = ctx.verify();
    this.error = ctx.error;
    this.errorString = ctx.errorString;
    this.chain = ctx.chain;
    return result;
  }
}

/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:61` */
export type VerifyCallback = (preverifyOk: boolean, storeCtx: StoreContext) => unknown;

/**
 * `OpenSSL::X509::StoreContext` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:576-992`).
 * `verify` is OpenSSL's `X509_verify_cert`: build the chain to a trusted
 * certificate, check revocation against the store's CRLs, then check each
 * signature and validity period from the root down.
 *
 * @noRailsEquivalent PERMANENT
 */
export class StoreContext {
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:670` */
  error: number = X509_VERIFY_RESULTS.V_OK;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:729` */
  errorDepth = 0;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:747` */
  currentCert: Certificate | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:765` */
  currentCrl: CRL | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:647` */
  chain: Certificate[] | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:788` */
  flags: number;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:809` */
  purpose: number;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:850` */
  time: Date | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:619-636` */
  verifyCallback: VerifyCallback | null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _depth: number | null = null;

  /** `ossl_x509stctx_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:576-611`). */
  constructor(
    private readonly _store: Store,
    private readonly _cert: Certificate | null = null,
    private readonly _untrusted: Certificate[] | null = null,
  ) {
    this.flags = _store.flags;
    this.purpose = _store.purpose;
    this.verifyCallback = _store.verifyCallback;
    if (_store.time != null) this.time = _store.time;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:709-719` */
  get errorString(): string {
    return X509_VERIFY_CERT_ERROR_STRINGS[this.error] ?? `error number ${this.error}`;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:619-636` */
  verify(): boolean {
    if (this._cert === null) throw new CertificateError("X509_verify_cert");
    const now = this.time ?? new Date();
    this.chain = [this._cert];
    if (!this._buildChain(now)) return false;
    if (!this._checkChainExtensions()) return false;
    if (this.flags & X509_VERIFY_FLAGS.V_FLAG_CRL_CHECK) {
      const last = this.flags & X509_VERIFY_FLAGS.V_FLAG_CRL_CHECK_ALL ? this.chain.length - 1 : 0;
      for (let i = 0; i <= last; i++) {
        if (!this._checkCert(i, now)) return false;
      }
    }
    return this._internalVerify(now);
  }

  /**
   * `ossl_verify_cb_call` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509store.c:68-106`):
   * the callback's `true` clears the error and verification goes on; anything
   * else ends it, as `V_ERR_CERT_REJECTED` where nothing was wrong.
   */
  private _verifyCb(ok: boolean): boolean {
    if (this.verifyCallback == null) return ok;
    let ret: unknown = false;
    try {
      ret = this.verifyCallback(ok, this);
    } catch {
      warn("exception in verify_callback is ignored");
    }
    if (ret === true) {
      this.error = X509_VERIFY_RESULTS.V_OK;
      return true;
    }
    if (this.error === X509_VERIFY_RESULTS.V_OK) {
      this.error = X509_VERIFY_RESULTS.V_ERR_CERT_REJECTED;
    }
    return false;
  }

  private _verifyCbCert(depth: number, error: number): boolean {
    this.errorDepth = depth;
    this.currentCert = this.chain![depth];
    this.error = error;
    return this._verifyCb(false);
  }

  private _isTrusted(x: Certificate): boolean {
    return this._store._trusted.some((c) => c === x || _bytesEqual(c.toDer(), x.toDer()));
  }

  private _findIssuer(
    x: Certificate,
    candidates: Certificate[],
    now: Date,
  ): Certificate | undefined {
    const ecdsa = _derSigned(x.toDer()).algorithm.startsWith("ecdsa-");
    const issuers = candidates.filter(
      (c) =>
        !this.chain!.includes(c) &&
        c !== x &&
        c.extensions.every(_isWellFormed) &&
        _nameEq(c.subject, x.issuer) &&
        c._publicKey instanceof (ecdsa ? EC : RSA),
    );
    return (
      issuers.find(
        (c) =>
          !(c.notBefore !== null && c.notBefore > now) &&
          !(c.notAfter !== null && c.notAfter < now),
      ) ?? issuers[0]
    );
  }

  private _buildChain(now: Date): boolean {
    const chain = this.chain!;
    const depth = (this._depth ?? 100) + 1;
    let numUntrusted = 1;
    for (let x = chain[0]; ;) {
      const wellFormed = x.extensions.every(_isWellFormed);
      const ss = wellFormed && _nameEq(x.subject, x.issuer);
      if (ss && this._isTrusted(x)) return true;
      const issuer =
        !wellFormed || ss || chain.length > depth
          ? undefined
          : (this._findIssuer(x, this._store._trusted, now) ??
            this._findIssuer(x, this._untrusted ?? [], now));
      if (issuer === undefined) {
        const num = chain.length;
        if (
          num > depth &&
          !this._verifyCbCert(num - 1, X509_VERIFY_RESULTS.V_ERR_CERT_CHAIN_TOO_LONG)
        ) {
          return false;
        }
        if (this._store._defaultPaths) {
          throw new StoreError(
            "X509_STORE_set_default_paths: system certificates are not readable",
          );
        }
        if (ss && num === 1)
          return this._verifyCbCert(0, X509_VERIFY_RESULTS.V_ERR_DEPTH_ZERO_SELF_SIGNED_CERT);
        if (ss)
          return this._verifyCbCert(num - 1, X509_VERIFY_RESULTS.V_ERR_SELF_SIGNED_CERT_IN_CHAIN);
        if (numUntrusted < num)
          return this._verifyCbCert(num - 1, X509_VERIFY_RESULTS.V_ERR_UNABLE_TO_GET_ISSUER_CERT);
        return this._verifyCbCert(
          num - 1,
          X509_VERIFY_RESULTS.V_ERR_UNABLE_TO_GET_ISSUER_CERT_LOCALLY,
        );
      }
      chain.push(issuer);
      if (!this._isTrusted(issuer)) numUntrusted++;
      x = issuer;
    }
  }

  private _checkChainExtensions(): boolean {
    const chain = this.chain!;
    let plen = 0;
    for (let i = 0; i < chain.length; i++) {
      const x = chain[i];
      const byOid = (oid: string) => x.extensions.find((e) => e.oid === oid);
      if (
        x.extensions.some((e) => e.critical && !HANDLED_CRITICAL_EXTENSIONS.includes(e.oid)) &&
        !this._verifyCbCert(i, X509_VERIFY_RESULTS.V_ERR_UNHANDLED_CRITICAL_EXTENSION)
      ) {
        return false;
      }
      if (i === 0) continue;
      const bc = byOid("basicConstraints");
      const constraints = bc === undefined ? null : _basicConstraints(bc._value);
      if (
        !_checkCa(x, constraints) &&
        !this._verifyCbCert(i, X509_VERIFY_RESULTS.V_ERR_INVALID_CA)
      ) {
        return false;
      }
      if (
        byOid("nameConstraints") !== undefined &&
        !this._verifyCbCert(i, X509_VERIFY_RESULTS.V_ERR_UNSUPPORTED_CONSTRAINT_TYPE)
      ) {
        return false;
      }
      const pathlen = constraints?.pathlen ?? null;
      if (
        pathlen !== null &&
        plen > pathlen &&
        !this._verifyCbCert(i, X509_VERIFY_RESULTS.V_ERR_PATH_LENGTH_EXCEEDED)
      ) {
        return false;
      }
      if (!_nameEq(x.subject, x.issuer)) plen++;
    }
    return true;
  }

  private _checkCert(depth: number, now: Date): boolean {
    const chain = this.chain!;
    const x = chain[depth];
    this.errorDepth = depth;
    this.currentCert = x;
    const crl = this._store._crls.find((c) => _nameEq(c.issuer, x.issuer));
    if (crl === undefined)
      return this._verifyCbCert(depth, X509_VERIFY_RESULTS.V_ERR_UNABLE_TO_GET_CRL);
    this.currentCrl = crl;
    const issuer = chain[depth + 1] ?? x;
    if (
      _hasKeyUsage(issuer, "cRLSign") === false &&
      !this._verifyCbCert(depth, X509_VERIFY_RESULTS.V_ERR_KEYUSAGE_NO_CRL_SIGN)
    ) {
      return false;
    }
    if (
      crl.lastUpdate !== null &&
      crl.lastUpdate > now &&
      !this._verifyCbCert(depth, X509_VERIFY_RESULTS.V_ERR_CRL_NOT_YET_VALID)
    ) {
      return false;
    }
    if (
      crl.nextUpdate !== null &&
      crl.nextUpdate < now &&
      !this._verifyCbCert(depth, X509_VERIFY_RESULTS.V_ERR_CRL_HAS_EXPIRED)
    ) {
      return false;
    }
    if (
      !crl.verify(issuer._publicKey!) &&
      !this._verifyCbCert(depth, X509_VERIFY_RESULTS.V_ERR_CRL_SIGNATURE_FAILURE)
    ) {
      return false;
    }
    if (
      crl.revoked.some((r) => r._serial === x._serial) &&
      !this._verifyCbCert(depth, X509_VERIFY_RESULTS.V_ERR_CERT_REVOKED)
    ) {
      return false;
    }
    return true;
  }

  private _internalVerify(now: Date): boolean {
    const chain = this.chain!;
    let n = chain.length - 1;
    let xi = chain[n];
    let xs = xi;
    let checkSignature = true;
    if (!_nameEq(xi.subject, xi.issuer)) {
      if (n <= 0) {
        if (!this._verifyCbCert(0, X509_VERIFY_RESULTS.V_ERR_UNABLE_TO_VERIFY_LEAF_SIGNATURE)) {
          return false;
        }
        checkSignature = false;
      } else {
        n--;
        xs = chain[n];
      }
    }
    while (n >= 0) {
      if (
        checkSignature &&
        xs !== xi &&
        !xs.verify(xi._publicKey!) &&
        !this._verifyCbCert(n, X509_VERIFY_RESULTS.V_ERR_CERT_SIGNATURE_FAILURE)
      ) {
        return false;
      }
      checkSignature = true;
      if (
        xs.notBefore !== null &&
        xs.notBefore > now &&
        !this._verifyCbCert(n, X509_VERIFY_RESULTS.V_ERR_CERT_NOT_YET_VALID)
      ) {
        return false;
      }
      if (
        xs.notAfter !== null &&
        xs.notAfter < now &&
        !this._verifyCbCert(n, X509_VERIFY_RESULTS.V_ERR_CERT_HAS_EXPIRED)
      ) {
        return false;
      }
      this.errorDepth = n;
      this.currentCert = xs;
      if (!this._verifyCb(true)) return false;
      n--;
      xi = xs;
      xs = chain[n];
    }
    this.error = X509_VERIFY_RESULTS.V_OK;
    return true;
  }
}

/**
 * `OpenSSL::SSL::SSLContext` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2633`,
 * `lib/openssl/ssl.rb:22`).
 *
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:22
 */
export class SSLContext {
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2910` */
  static readonly SESSION_CACHE_CLIENT = 0x0001;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2915` */
  static readonly SESSION_CACHE_SERVER = 0x0002;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2941` */
  static readonly SESSION_CACHE_NO_INTERNAL_STORE = 0x0300;
  /** @noRailsEquivalent PERMANENT */
  static DEFAULT_PARAMS: Record<string, unknown> = {
    minVersion: 0x301,
    verifyMode: 1,
    verifyHostname: true,
    options: ((OP_ALL & ~OP_DONT_INSERT_EMPTY_FRAGMENTS) | OP_NO_COMPRESSION) >>> 0,
  };

  /** @noRailsEquivalent PERMANENT */
  static DEFAULT_CERT_STORE: Store = (() => {
    const store = new Store();
    store.setDefaultPaths();
    return store;
  })();

  /** @noRailsEquivalent PERMANENT */
  options = 0;
  /** @noRailsEquivalent PERMANENT */
  verifyMode: number | null;
  /** @noRailsEquivalent PERMANENT */
  verifyHostname: boolean;
  /** @noRailsEquivalent PERMANENT */
  certStore: Store | null = null;
  /** @noRailsEquivalent PERMANENT */
  caFile: string | null = null;
  /** @noRailsEquivalent PERMANENT */
  caPath: string | null = null;
  /** @noRailsEquivalent PERMANENT */
  timeout: number | null = null;
  /** @noRailsEquivalent PERMANENT */
  minVersion: string | number | null = null;
  /** @noRailsEquivalent PERMANENT */
  maxVersion: string | number | null = null;
  /** @noRailsEquivalent PERMANENT */
  cert: unknown = null;
  /** @noRailsEquivalent PERMANENT */
  key: unknown = null;
  /** @noRailsEquivalent PERMANENT */
  ciphers: string | null = null;
  /** @noRailsEquivalent PERMANENT */
  extraChainCert: unknown = null;
  /** @noRailsEquivalent PERMANENT */
  verifyCallback: VerifyCallback | null = null;
  /** @noRailsEquivalent PERMANENT */
  verifyDepth: number | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2722` */
  sessionNewCb: ((sock: SSLSocket, sess: Session) => unknown) | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2898` */
  sessionCacheMode: number = SSLContext.SESSION_CACHE_SERVER;

  /**
   * `ssl_timeout=`, the alias of `timeout=` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2880`).
   *
   * @noRailsEquivalent PERMANENT
   */
  set sslTimeout(timeout: number | null) {
    this.timeout = timeout;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:208-221` */
  set sslVersion(meth: string) {
    meth = meth.replace(/(_client|_server)$/, "");
    const version = (METHODS_MAP as Record<string, number>)[meth];
    if (version === undefined) throw new ArgumentError(`unknown SSL method \`${meth}'`);
    this.minVersion = this.maxVersion = version;
  }

  constructor() {
    this.options = (this.options | OpenSSL.SSL.OP_ALL) >>> 0;
    this.verifyMode = OpenSSL.SSL.VERIFY_NONE;
    this.verifyHostname = false;
  }

  /** @noRailsEquivalent PERMANENT */
  setParams(params: Record<string, unknown> = {}): Record<string, unknown> {
    params = { ...SSLContext.DEFAULT_PARAMS, ...params };
    this.options = params.options as number;
    delete params.options;
    for (const [name, value] of Object.entries(params)) {
      if (!(name in this)) {
        throw new NoMethodError(
          `undefined method '${name}=' for an instance of OpenSSL::SSL::SSLContext`,
        );
      }
      (this as unknown as Record<string, unknown>)[name] = value;
    }
    if (this.verifyMode !== OpenSSL.SSL.VERIFY_NONE) {
      if (!(this.caFile != null || this.caPath != null || this.certStore != null)) {
        this.certStore = SSLContext.DEFAULT_CERT_STORE;
      }
    }
    return params;
  }

  /**
   * `ossl_sslctx_setup` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:691-830`) and
   * `set_minmax_proto_version` (`:162-185`): the trust anchors, client
   * certificate chain, cipher list and protocol bounds this
   * context hands the host's handshake.
   *
   * @internal @noRailsEquivalent PERMANENT
   */
  async _setup(): Promise<{
    ca: string[] | null;
    defaultPaths: boolean;
    cert?: string;
    key?: string;
    ciphers?: string;
    minVersion?: TlsVersion;
    maxVersion?: TlsVersion;
    verifyIdentity: (der: Uint8Array, hostname: string) => boolean;
  }> {
    const certs: string[] = [];
    if (this.caFile != null) {
      certs.push(new TextDecoder().decode(await getFs().readFile(this.caFile)));
    }
    if (this.caPath != null) certs.push(...(await _readCertDir(this.caPath)));
    if (this.certStore != null) {
      certs.push(...this.certStore._certs, ...this.certStore._trusted.map((c) => c.toPem()));
    }
    let defaultPaths = this.certStore?._defaultPaths ?? false;
    if (defaultPaths) {
      const { SSL_CERT_FILE: file, SSL_CERT_DIR: dir } = env;
      for (const path of dir?.split(":") ?? []) certs.push(...(await _readCertDir(path)));
      if (file !== undefined) {
        defaultPaths = dir === undefined;
        const text = await getFs()
          .readFile(file)
          .catch(() => null);
        if (text !== null) certs.push(new TextDecoder().decode(text));
      }
    }
    const ca = certs.length > 0 || !defaultPaths ? certs : null;
    const min = _hostProtoVersion(this.minVersion);
    const max = _hostProtoVersion(this.maxVersion);
    if (this.key != null && !(this.key as RSA).isPrivate()) {
      throw new ArgumentError("private key is needed");
    }
    let chain: { cert: string; key: string } | null = null;
    if (this.cert != null && this.key != null) {
      const x509s = [this.cert, this.extraChainCert ?? []].flat() as Certificate[];
      chain = { cert: x509s.map((x509) => x509.toPem()).join(""), key: (this.key as RSA).toPem() };
    }
    return {
      ca,
      defaultPaths,
      ...chain,
      ...(this.ciphers != null && { ciphers: this.ciphers }),
      ...(min && { minVersion: min }),
      ...(max && { maxVersion: max }),
      verifyIdentity: (der, hostname) => verifyCertificateIdentity(new Certificate(der), hostname),
    };
  }

  /**
   * `ossl_ssl_verify_callback` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:320-353`)
   * under `SSL_CTX_set_verify_depth` (`:907-908`), which the host has no hook
   * for: the peer's chain is verified again by a {@link StoreContext} once the
   * handshake is over and before any byte of the connection's own is sent. The
   * host's own verdict still stands: an error only it found reaches the
   * callback at depth 0, but for one about the time where the store sets its own.
   * `null` where neither the callback, the depth nor a verify setting of the
   * store is set, and the host's verification is all there is.
   *
   * @internal @noRailsEquivalent PERMANENT
   */
  async _verifyPeerCb(
    ssl: SSLSocket,
    { ca, defaultPaths }: { ca: string[] | null; defaultPaths: boolean },
  ): Promise<((chain: Uint8Array[], hostError: string | null) => void) | null> {
    const cb = this.verifyCallback;
    const { flags = 0, purpose = 0, time = null } = this.certStore ?? {};
    const settings = (flags & ~X509_VERIFY_FLAGS.V_FLAG_CRL_CHECK_ALL) | purpose;
    if (cb == null && this.verifyDepth == null && !settings && time === null) return null;
    const store = new Store();
    store.flags = flags;
    store.purpose = purpose;
    store.time = time;
    store._crls = this.certStore?._crls ?? [];
    const pems = [...(ca ?? [])];
    if (ca === null || defaultPaths) {
      pems.push(...((await getHttpAsync()).rootCertificates ?? []));
    }
    for (const pem of pems) {
      for (const [text] of pem.matchAll(
        /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
      )) {
        try {
          store._trusted.push(new Certificate(text));
        } catch (e) {
          if (!(e instanceof OpenSSLError || e instanceof ArgumentError)) throw e;
        }
      }
    }
    return (ders, hostError) => {
      if (time !== null && /^CERT_(HAS_EXPIRED|NOT_YET_VALID)$/.test(hostError ?? "")) {
        hostError = null;
      }
      const chain = ders.map((der) => new Certificate(der));
      if (chain.length === 0) {
        throw _verifyError(X509_VERIFY_RESULTS.V_ERR_CERT_REJECTED, "certificate rejected");
      }
      const ctx = new StoreContext(store, chain[0], chain.slice(1));
      ctx._depth = this.verifyDepth;
      let sawError = false;
      ctx.verifyCallback = (preverifyOk, storeCtx) => {
        if (!preverifyOk) sawError = true;
        if (preverifyOk && storeCtx.errorDepth === 0) {
          if (hostError !== null && !sawError) {
            preverifyOk = false;
            storeCtx.error =
              (X509_VERIFY_RESULTS as Record<string, number>)[`V_ERR_${hostError}`] ??
              X509_VERIFY_RESULTS.V_ERR_CERT_UNTRUSTED;
          } else if (
            this.verifyHostname &&
            ssl.hostname != null &&
            !verifyCertificateIdentity(chain[0], ssl.hostname)
          ) {
            preverifyOk = false;
            storeCtx.error = X509_VERIFY_RESULTS.V_ERR_HOSTNAME_MISMATCH;
          }
        }
        return cb == null ? preverifyOk : cb(preverifyOk, storeCtx);
      };
      const ok = ctx.verify();
      ssl._seatVerifyResult(ctx.error);
      if (!ok && this.verifyMode !== OpenSSL.SSL.VERIFY_NONE) {
        throw _verifyError(ctx.error, ctx.errorString);
      }
    };
  }
}

function _verifyError(result: number, message: string): Error {
  const name = Object.entries(X509_VERIFY_RESULTS).find(([, value]) => value === result)?.[0];
  return Object.assign(new Error(message), {
    code: name?.replace("V_ERR_", "") ?? "CERT_REJECTED",
  });
}

/** `METHODS_MAP` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:223-230`). */
const METHODS_MAP = { SSLv23: 0, SSLv3: 0x300, TLSv1: 0x301, TLSv1_1: 0x302, TLSv1_2: 0x303 };

/** `parse_proto_version`'s map (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:123-153`). */
const PROTO_VERSIONS: Record<string, number> = {
  SSL3: 0x300,
  TLS1: 0x301,
  TLS1_1: 0x302,
  TLS1_2: 0x303,
  TLS1_3: 0x304,
};

type TlsVersion = "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3";

function _hostProtoVersion(version: string | number | null): TlsVersion | undefined {
  if (version == null) return undefined;
  const v = typeof version === "number" ? version : PROTO_VERSIONS[version];
  if (v === undefined) throw new ArgumentError(`unrecognized version "${version}"`);
  return v >= 0x301 ? (`TLSv1${v === 0x301 ? "" : `.${v - 0x301}`}` as TlsVersion) : undefined;
}

/** @noRailsEquivalent PERMANENT */
export interface SSLSocketIO {
  close(): void;
  startSsl(options: HttpSslOptions): Promise<void>;
  peeraddr?(): [string, number, string, string];
  readonly cipher?: string[] | null;
}

/** @noRailsEquivalent PERMANENT */
export interface SSLSocketNonblockIO extends SSLSocketIO {
  readNonblock(
    len: number,
    buf?: Uint8Array | null,
    opts?: { exception?: boolean },
  ): Uint8Array | "wait_readable" | null;
  writeNonblock(buf: unknown, opts?: { exception?: boolean }): number | "wait_writable";
  setsockopt(level: string | number, optname: string | number, optval: unknown): number;
  isEof(): boolean;
}

const TLS1_DEFAULT_TIMEOUT = 7200;

/**
 * `OpenSSL::SSL::Session` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl_session.c:301-330`):
 * the host's serialized session, with the time it was established and its
 * lifetime in seconds. The host reports neither, so `time` is the moment the
 * host handed the session over and `timeout` is `TLS1_DEFAULT_TIMEOUT`, OpenSSL's
 * `tls1_default_timeout` (`ssl/t1_lib.c`). OpenSSL keeps the peer's
 * certificate in the session, so a resumed handshake, which sends none, still
 * answers `peer_cert` (`SSL_get_peer_certificate` reads `s->session->peer`); the
 * host does not, so the session carries it.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Session {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _peerCert: Certificate | null = null;

  constructor(
    /**
     * @internal
     * @noRailsEquivalent PERMANENT
     */
    readonly _der: Uint8Array,
    /** @noRailsEquivalent PERMANENT */
    readonly time: Date = new Date(),
    /** @noRailsEquivalent PERMANENT */
    readonly timeout: number = TLS1_DEFAULT_TIMEOUT,
  ) {}
}

/**
 * `OpenSSL::SSL.verify_certificate_identity` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:275-306`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function verifyCertificateIdentity(cert: Certificate, hostname: string): boolean {
  let shouldVerifyCommonName = true;
  for (const ext of cert.extensions) {
    if (ext.oid !== "subjectAltName") continue;
    const sequence = _derSeq(_derRead(ext._value, 0).value);
    for (const san of sequence) {
      switch (san.tag & 0x1f) {
        case 2:
          shouldVerifyCommonName = false;
          if (verifyHostname(hostname, new TextDecoder().decode(san.value))) return true;
          break;
        case 7:
          shouldVerifyCommonName = false;
          if (san.value.length === 4 || san.value.length === 16) {
            try {
              if (_bytesEqual(san.value, new IPAddr(hostname).hton())) return true;
            } catch (e) {
              if (!(e instanceof IPAddr.InvalidAddressError)) throw e;
            }
          }
          break;
      }
    }
  }
  if (shouldVerifyCommonName) {
    for (const [oid, value] of cert.subject._entries) {
      if (oid === "CN") {
        if (typeof value === "string" && verifyHostname(hostname, value)) return true;
      }
    }
  }
  return false;
}

/**
 * `OpenSSL::SSL.verify_hostname` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:308-338`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function verifyHostname(hostname: string, san: string): boolean {
  if (!_isAsciiOnly(san)) return false;
  if (!_isAsciiOnly(hostname)) return false;

  const sanParts = stringSplit(san.toLowerCase(), ".");

  if (sanParts.length < 2) return san === hostname;

  const hostParts = stringSplit(hostname.toLowerCase(), ".");

  if (sanParts.length !== hostParts.length) return false;

  if (!verifyWildcard(hostParts.shift()!, sanParts.shift()!)) return false;

  return sanParts.join(".") === hostParts.join(".");
}

/**
 * `OpenSSL::SSL.verify_wildcard` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:341-357`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function verifyWildcard(domainComponent: string, sanComponent: string): boolean {
  const parts = stringSplit(sanComponent, "*", -1);

  if (parts.length > 2) return false;
  if (parts.length === 1) return sanComponent === domainComponent;

  if (domainComponent.startsWith("xn--") && sanComponent !== "*") return false;

  return (
    rbNilCheck(parts[0], "length").length + rbNilCheck(parts[1], "length").length <
      domainComponent.length &&
    domainComponent.startsWith(parts[0]) &&
    domainComponent.endsWith(parts[1])
  );
}

function _isAsciiOnly(str: string): boolean {
  return [...str].every((c) => c.charCodeAt(0) < 0x80);
}

function _bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

function _derRead(der: Uint8Array, at: number): { tag: number; value: Uint8Array; end: number } {
  let length = der[at + 1];
  let start = at + 2;
  if (length & 0x80) {
    const n = length & 0x7f;
    length = 0;
    for (let i = 0; i < n; i++) length = length * 256 + der[start + i];
    start += n;
  }
  const end = start + length;
  if (der[at + 1] === 0x80 || !(end <= der.length)) throw new ArgumentError("too long");
  return { tag: der[at], value: der.subarray(start, end), end };
}

function _derSeq(contents: Uint8Array): { tag: number; value: Uint8Array; raw: Uint8Array }[] {
  const children: { tag: number; value: Uint8Array; raw: Uint8Array }[] = [];
  for (let at = 0; at < contents.length;) {
    const child = _derRead(contents, at);
    children.push({ ...child, raw: contents.subarray(at, child.end) });
    at = child.end;
  }
  return children;
}

function _derToOid(value: Uint8Array): string {
  const arcStart = (at: number) => at === 0 || value[at - 1] < 0x80;
  if (
    !arcStart(value.length) ||
    value.length === 0 ||
    value.some((b, at) => b === 0x80 && arcStart(at))
  ) {
    throw new ArgumentError("invalid object encoding");
  }
  return _shortName(_decodeDottedOid(value));
}

/**
 * `OpenSSL::SSL::SSLSocket` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2963`,
 * `lib/openssl/ssl.rb:359`). The handshake is the host's, run over `io`.
 *
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:359
 */
export class SSLSocket<IO extends SSLSocketIO = SSLSocketIO> {
  /** @noRailsEquivalent PERMANENT */
  hostname: string | null = null;
  /** @noRailsEquivalent PERMANENT */
  syncClose = false;
  /** @internal */
  protected _verifyResult: number = X509_VERIFY_RESULTS.V_OK;
  /** @internal */
  protected _closed = false;
  /** @internal */
  protected _session: Session | null = null;
  /** @internal */
  protected _peerCert: Certificate | null = null;
  /** @internal */
  protected _handshake: { settled: boolean; error: unknown } | null = null;

  constructor(
    /** @noRailsEquivalent PERMANENT */
    readonly io: IO,
    /** @noRailsEquivalent PERMANENT */
    readonly context: SSLContext,
  ) {}

  /** @noRailsEquivalent PERMANENT */
  get verifyResult(): number {
    return this._verifyResult;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _seatVerifyResult(result: number): void {
    this._verifyResult = result;
  }

  /** @internal */
  protected _setVerifyResult(code: unknown): void {
    if (code === "ERR_TLS_CERT_ALTNAME_INVALID") code = "HOSTNAME_MISMATCH";
    const result =
      typeof code === "string"
        ? (X509_VERIFY_RESULTS as Record<string, number>)[`V_ERR_${code}`]
        : undefined;
    if (result !== undefined) this._verifyResult = result;
  }

  /**
   * `ossl_ssl_connect` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:1847-1855`):
   * `ossl_ssl_setup` and `ossl_start_ssl` over the host's handshake.
   *
   * @noRailsEquivalent PERMANENT
   */
  async connect(): Promise<this> {
    const setup = await this.context._setup();
    const verifyPeerCb = await this.context._verifyPeerCb(this, setup);
    const failure = await Thread.blockingRegion<{ raised: unknown } | null>((resume) => {
      this._startSsl({ ...setup, verifyPeerCb }).then(
        () => resume(null),
        (raised: unknown) => resume({ raised }),
      );
      return () => {};
    });
    if (failure !== null) throw failure.raised;
    return this;
  }

  /**
   * `SSLSocket#connect_nonblock` with `exception: false`
   * (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:1876-1883`): starts the host's
   * handshake, answers `:wait_readable` while it runs and the socket once it is
   * over. The `wait_readable` of a `BasicSocket` returns when the handshake
   * settles, so the loop Ruby writes around this call is the same one here.
   *
   * @noRailsEquivalent PERMANENT
   */
  async connectNonblock(_opts: {
    exception: false;
  }): Promise<this | "wait_readable" | "wait_writable"> {
    if (this._handshake === null) {
      const setup = await this.context._setup();
      const verifyPeerCb = await this.context._verifyPeerCb(this, setup);
      const handshake = (this._handshake = { settled: false, error: null } as {
        settled: boolean;
        error: unknown;
      });
      void this._startSsl({ ...setup, verifyPeerCb }).then(
        () => (handshake.settled = true),
        (error: unknown) => {
          handshake.settled = true;
          handshake.error = error;
        },
      );
    }
    if (!this._handshake.settled) return "wait_readable";
    if (this._handshake.error !== null) throw this._handshake.error;
    return this;
  }

  /** @internal */
  protected async _startSsl(
    setup: Awaited<ReturnType<SSLContext["_setup"]>> & Pick<HttpSslOptions, "verifyPeerCb">,
  ): Promise<void> {
    const peeraddr = _peeraddrIpStr(this.io);
    try {
      await this.io.startSsl({
        sslHostAddress: this.hostname,
        verifyPeer: this.context.verifyMode !== OpenSSL.SSL.VERIFY_NONE,
        verifyHostname: this.context.verifyHostname,
        options: this.context.options,
        session: this._session?._der ?? null,
        sessionNewCb: (der) => {
          const session = new Session(der);
          session._peerCert = this._peerCert;
          if (this.context.sessionNewCb !== null) this.context.sessionNewCb(this, session);
        },
        peerCertCb: (der) => {
          this._peerCert = der === null ? (this._session?._peerCert ?? null) : new Certificate(der);
        },
        ...setup,
      });
    } catch (e) {
      this._setVerifyResult((e as { code?: unknown } | null)?.code);
      throw _osslStartSslError(e, peeraddr);
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:373-374` */
  toIo(): IO {
    return this.io;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:268-270` */
  setsockopt(
    this: SSLSocket<SSLSocketNonblockIO>,
    level: string | number,
    optname: string | number,
    optval: unknown,
  ): number {
    return this.toIo().setsockopt(level, optname, optval);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/buffering.rb:210-225` */
  readNonblock(
    this: SSLSocket<SSLSocketNonblockIO>,
    maxlen: number,
    buf: Uint8Array | null = null,
    { exception = true }: { exception?: boolean } = {},
  ): Uint8Array | "wait_readable" | null {
    return this.io.readNonblock(maxlen, buf, { exception });
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/buffering.rb:428-431` */
  writeNonblock(
    this: SSLSocket<SSLSocketNonblockIO>,
    s: unknown,
    { exception = true }: { exception?: boolean } = {},
  ): number | "wait_writable" {
    return this.io.writeNonblock(s, { exception });
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/buffering.rb:307-310` */
  isEof(this: SSLSocket<SSLSocketNonblockIO>): boolean {
    return this.io.isEof();
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2336-2348` */
  set session(sess: Session) {
    this._session = sess;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2977` */
  get peerCert(): Certificate | null {
    return this._peerCert;
  }

  /** @noRailsEquivalent PERMANENT */
  get cipher(): string[] | null {
    return this.io.cipher ?? null;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:396-410` */
  postConnectionCheck(hostname: string): true {
    if (this.peerCert === null) {
      let msg = "Peer verification enabled, but no certificate received.";
      if (this.isUsingAnonCipher()) {
        msg +=
          ` Anonymous cipher suite ${this.cipher![0]} was negotiated. ` +
          "Anonymous suites must be disabled to use peer verification.";
      }
      throw new SSLError(msg);
    }

    if (!verifyCertificateIdentity(this.peerCert, hostname)) {
      throw new SSLError(`hostname "${hostname}" does not match the server certificate`);
    }
    return true;
  }

  /**
   * `using_anon_cipher?` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/ssl.rb:425-429`):
   * the `aNULL` cipher list, OpenSSL's `ADH-` and `AECDH-` suites.
   *
   * @noRailsEquivalent PERMANENT
   */
  isUsingAnonCipher(): boolean {
    const name = this.cipher?.[0];
    return name != null && /^A(EC)?DH-/.test(name);
  }

  /** @noRailsEquivalent PERMANENT */
  close(): void {
    if (this._closed) return;
    this._closed = true;
    if (this.syncClose) this.io.close();
  }

  /** @noRailsEquivalent PERMANENT */
  isClosed(): boolean {
    return this._closed;
  }
}

/**
 * `peeraddr_ip_str` (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:1669-1690`). The
 * host closes the socket when a handshake fails, where OpenSSL leaves it to the
 * caller, so it is read before the handshake.
 */
function _peeraddrIpStr(io: SSLSocketIO): string {
  try {
    const addrinfo = io.peeraddr?.();
    if (addrinfo !== undefined) return `${addrinfo[2]}:${addrinfo[1]}`;
  } catch {
    return "(null)";
  }
  return "(null)";
}

/**
 * `ossl_start_ssl`'s raise (`vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:1797-1821`):
 * the host's TLS failure as the `OpenSSL::SSL::SSLError` Ruby raises. A
 * certificate-verify failure carries the host's verify code (the
 * `SSL_VERIFY_CODES` `SSLError` matches) and `X509_verify_cert_error_string`'s
 * text as its message, and is appended as `: certificate verify failed (...)`;
 * any other failure appends OpenSSL's `ERR_reason_error_string`, the host
 * error's `reason`, as `ossl_make_error` does (`ext/openssl/ossl.c:272-297`).
 */
function _osslStartSslError(e: unknown, peeraddr: string): unknown {
  if (!(e instanceof SSLError)) return e;
  if (Function.prototype[Symbol.hasInstance].call(SSLError, e)) return e;
  const host = e as unknown as Error & { code: string; reason?: string };
  const errorAppend = SSL_VERIFY_CODES.includes(host.code)
    ? `: certificate verify failed (${host.message.replace(/; if the root CA .*$/s, "")})`
    : `: ${host.reason ?? host.message}`;
  return new SSLError(
    `SSL_connect returned=1 errno=0 peeraddr=${peeraddr} state=error${errorAppend}`,
  );
}

/**
 * `OpenSSL::Cipher` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/cipher.rb:16`), the
 * sliver Rails drives (`message_encryptor.rb:276-290`).
 *
 * @noRailsEquivalent PERMANENT — Ruby's openssl extension
 * (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/cipher.rb:16`), which Rails calls
 * without defining.
 */
export class Cipher {
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:1047 */
  static readonly CipherError = CipherError;

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:355 */
  readonly name: string;

  private mode: "encrypt" | "decrypt" | null = null;
  private currentKey: Uint8Array | null = null;
  private currentIv: Uint8Array | null = null;
  #ivLength: number | null = null;
  private impl: CipherAdapter | DecipherAdapter | null = null;

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:139 */
  constructor(name: string) {
    this.name = name;
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:824 */
  get keyLen(): number {
    return this.cipherInfo().keyLength;
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:868 */
  get ivLen(): number {
    return this.#ivLength ?? this.cipherInfo().ivLength;
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:709 */
  set ivLen(ivLength: number) {
    if (!this.authenticated()) throw new CipherError("cipher does not support AEAD");
    if (ivLength === 0) throw new CipherError("unable to set IV length: invalid iv length");
    if (ivLength < 0) throw new CipherError("unable to set IV length");
    this.#ivLength = ivLength;
  }

  /**
   * `OpenSSL::Cipher#authenticated?` (`vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:547`),
   * `EVP_CIPH_FLAG_AEAD_CIPHER` on the cipher — the AEAD modes the adapter
   * names.
   *
   * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:547
   */
  authenticated(): boolean {
    return AEAD_MODES.includes(this.cipherInfo().mode);
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:283 */
  encrypt(): this {
    this.mode = "encrypt";
    return this;
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:302 */
  decrypt(): this {
    this.mode = "decrypt";
    return this;
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:840 */
  set key(key: Uint8Array) {
    const keyLen = this.keyLen;
    if (key.length !== keyLen) throw new ArgumentError(`key must be ${keyLen} bytes`);
    this.currentKey = key;
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:884 */
  set iv(iv: Uint8Array) {
    const ivLen = this.ivLen;
    if (iv.length !== ivLen) throw new ArgumentError(`iv must be ${ivLen} bytes`);
    this.currentIv = iv;
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/lib/openssl/cipher.rb:56 */
  randomIv(): Bytes {
    const str = SecureRandom.randomBytes(this.ivLen);
    this.currentIv = str;
    return str;
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:920 */
  set authTag(tag: Uint8Array) {
    const impl = this.started();
    if (!impl.setAuthTag) {
      throw new Error("Crypto adapter does not support GCM auth tags (setAuthTag)");
    }
    try {
      impl.setAuthTag(tag);
    } catch (e) {
      if (e instanceof TypeError) throw e;
      throw new CipherError("unable to set AEAD tag");
    }
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:898 */
  get authTag(): Bytes {
    const impl = this.started() as CipherAdapter;
    if (!impl.getAuthTag) {
      throw new Error("Crypto adapter does not support GCM auth tags (getAuthTag)");
    }
    return impl.getAuthTag();
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:958 */
  set authData(data: Uint8Array | string) {
    const impl = this.started();
    if (!impl.setAAD) {
      throw new Error("Crypto adapter does not support AEAD auth data (setAAD)");
    }
    impl.setAAD(typeof data === "string" ? new TextEncoder().encode(data) : data);
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:504 */
  update(data: Uint8Array | string): Bytes {
    try {
      return (this.started() as CipherAdapter).update(
        typeof data === "string" ? new TextEncoder().encode(data) : data,
      );
    } catch (e) {
      if (e instanceof TypeError) throw e;
      throw new CipherError((e as Error).message);
    }
  }

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_cipher.c:568 */
  final(): Bytes {
    try {
      return (this.started() as CipherAdapter).final();
    } catch (e) {
      if (e instanceof TypeError) throw e;
      throw new CipherError((e as Error).message);
    }
  }

  private cipherInfo(): { keyLength: number; ivLength: number; mode: string } {
    const crypto = getCrypto();
    const info = crypto.getCipherInfo?.(this.name);
    if (!info) {
      throw new Error(`Crypto adapter does not know cipher "${this.name}" (getCipherInfo)`);
    }
    return info;
  }

  private started(): CipherAdapter | DecipherAdapter {
    if (this.impl) return this.impl;
    if (!this.mode) throw new Error("Cipher mode not set: call encrypt() or decrypt() first");
    if (!this.currentKey) throw new Error("Cipher key not set");
    if (!this.currentIv) throw new Error("Cipher iv not set");
    const crypto = getCrypto();
    this.impl =
      this.mode === "encrypt"
        ? crypto.createCipheriv(this.name, this.currentKey, this.currentIv)
        : crypto.createDecipheriv(this.name, this.currentKey, this.currentIv);
    return this.impl;
  }
}

function digestName(digest: string | DigestInstance): string {
  return typeof digest === "string" ? digest : digest.algorithm;
}

/**
 * `OpenSSL::HMAC` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/hmac.rb:4`), the two
 * class methods Rails calls (`request_forgery_protection.rb:466`,
 * `message_verifier.rb:353`).
 *
 * @noRailsEquivalent PERMANENT — Ruby's openssl extension
 * (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/hmac.rb:4`), which Rails calls without
 * defining.
 */
export const HMAC = {
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/lib/openssl/hmac.rb:34 */
  digest(
    digest: string | DigestInstance,
    key: string | Uint8Array,
    data: string | Uint8Array,
  ): Bytes {
    return getCrypto().createHmac(digestName(digest), key).update(data).digest();
  },

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/lib/openssl/hmac.rb:56 */
  hexdigest(
    digest: string | DigestInstance,
    key: string | Uint8Array,
    data: string | Uint8Array,
  ): string {
    return getCrypto().createHmac(digestName(digest), key).update(data).digest("hex");
  },
};

/**
 * `OpenSSL::HMACError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_hmac.c:294`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class HMACError extends OpenSSLError {}

/**
 * `OpenSSL.fixed_length_secure_compare`
 * (`vendor/ruby/v3.3.11/ext/openssl/ossl.c:568-584`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function fixedLengthSecureCompare(
  str1: string | Uint8Array,
  str2: string | Uint8Array,
): boolean {
  const p1 = typeof str1 === "string" ? new TextEncoder().encode(str1) : str1;
  const p2 = typeof str2 === "string" ? new TextEncoder().encode(str2) : str2;

  if (p1.length !== p2.length) {
    throw new ArgumentError("inputs must be of equal length");
  }

  return getCrypto().timingSafeEqual(p1, p2);
}

/**
 * `OpenSSL.secure_compare` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl.rb:33-37`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function secureCompare(a: string | Uint8Array, b: string | Uint8Array): boolean {
  const hashedA = _hash("sha256", a);
  const hashedB = _hash("sha256", b);
  return fixedLengthSecureCompare(hashedA, hashedB) && _bytesEqual(_bytes(a), _bytes(b));
}

/**
 * `OpenSSL::Random` (`vendor/ruby/v3.3.11/ext/openssl/ossl_rand.c:12`), the one
 * module function bcrypt calls (`vendor/bcrypt-ruby/v3.1.20/lib/bcrypt/engine.rb:90`).
 *
 * @noRailsEquivalent PERMANENT — Ruby's openssl extension
 * (`vendor/ruby/v3.3.11/ext/openssl/ossl_rand.c:12`), which no Rails file defines.
 */
export const Random = {
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_rand.c:105 */
  randomBytes(len: number): Bytes {
    return getCrypto().randomBytes(len);
  },
};

function _derLength(length: number): number[] {
  if (length < 0x80) return [length];
  const bytes: number[] = [];
  for (let n = length; n > 0; n = Math.floor(n / 256)) bytes.unshift(n & 0xff);
  return [0x80 | bytes.length, ...bytes];
}

function _der(tag: number, ...contents: Uint8Array[]): Uint8Array {
  const body = contents.flatMap((c) => [...c]);
  return Uint8Array.from([tag, ..._derLength(body.length), ...body]);
}

function _derInteger(value: number | bigint): Uint8Array {
  const bytes: number[] = [];
  for (let n = BigInt(value); n > 0n; n >>= 8n) bytes.unshift(Number(n & 0xffn));
  if (bytes.length === 0 || bytes[0] & 0x80) bytes.unshift(0);
  return _der(0x02, Uint8Array.from(bytes));
}

function _derOid(oid: string): Uint8Array {
  return _der(0x06, _encodeOid(oid));
}

const _utf8 = (s: string) => new TextEncoder().encode(s);

function _derTime(time: Date): Uint8Array {
  const digits = time.toISOString().slice(0, 19).replace(/[-T:]/g, "") + "Z";
  if (time.getUTCFullYear() >= 2050) return _der(0x18, _utf8(digits));
  return _der(0x17, _utf8(digits.slice(2)));
}

const OIDS: Record<string, string> = {
  CN: "2.5.4.3",
  L: "2.5.4.7",
  ST: "2.5.4.8",
  serialNumber: "2.5.4.5",
  emailAddress: "1.2.840.113549.1.9.1",
  UID: "0.9.2342.19200300.100.1.1",
  O: "2.5.4.10",
  OU: "2.5.4.11",
  C: "2.5.4.6",
  DC: "0.9.2342.19200300.100.1.25",
  basicConstraints: "2.5.29.19",
  keyUsage: "2.5.29.15",
  subjectAltName: "2.5.29.17",
  subjectKeyIdentifier: "2.5.29.14",
  authorityKeyIdentifier: "2.5.29.35",
  crlNumber: "2.5.29.20",
  CRLReason: "2.5.29.21",
  sha1WithRSAEncryption: "1.2.840.113549.1.1.5",
  sha256WithRSAEncryption: "1.2.840.113549.1.1.11",
  sha384WithRSAEncryption: "1.2.840.113549.1.1.12",
  sha512WithRSAEncryption: "1.2.840.113549.1.1.13",
  sha224WithRSAEncryption: "1.2.840.113549.1.1.14",
  "ecdsa-with-SHA1": "1.2.840.10045.4.1",
  "ecdsa-with-SHA224": "1.2.840.10045.4.3.1",
  "ecdsa-with-SHA256": "1.2.840.10045.4.3.2",
  "ecdsa-with-SHA384": "1.2.840.10045.4.3.3",
  "ecdsa-with-SHA512": "1.2.840.10045.4.3.4",
  extendedKeyUsage: "2.5.29.37",
  nameConstraints: "2.5.29.30",
  crlDistributionPoints: "2.5.29.31",
  certificatePolicies: "2.5.29.32",
  anyExtendedKeyUsage: "2.5.29.37.0",
  serverAuth: "1.3.6.1.5.5.7.3.1",
  clientAuth: "1.3.6.1.5.5.7.3.2",
  codeSigning: "1.3.6.1.5.5.7.3.3",
  emailProtection: "1.3.6.1.5.5.7.3.4",
  timeStamping: "1.3.6.1.5.5.7.3.8",
  OCSPSigning: "1.3.6.1.5.5.7.3.9",
  msSmartcardLogin: "1.3.6.1.4.1.311.20.2.2",
};

const TCG_OIDS: Record<string, string> = {
  "tcg-at-tpmManufacturer": "2.23.133.2.1",
  "tcg-at-tpmModel": "2.23.133.2.2",
  "tcg-at-tpmVersion": "2.23.133.2.3",
  "tcg-kp-EKCertificate": "2.23.133.8.1",
  "tcg-kp-PlatformAttributeCertificate": "2.23.133.8.2",
  "tcg-kp-AIKCertificate": "2.23.133.8.3",
  "tcg-kp-PlatformKeyCertificate": "2.23.133.8.4",
};

const EXTENDED_KEY_USAGE_LONG_NAMES: Record<string, string> = {
  anyExtendedKeyUsage: "Any Extended Key Usage",
  serverAuth: "TLS Web Server Authentication",
  clientAuth: "TLS Web Client Authentication",
  codeSigning: "Code Signing",
  emailProtection: "E-mail Protection",
  timeStamping: "Time Stamping",
  OCSPSigning: "OCSP Signing",
  msSmartcardLogin: "Microsoft Smartcard Login",
  "tcg-kp-EKCertificate": "Endorsement Key Certificate",
  "tcg-kp-PlatformAttributeCertificate": "Platform Attribute Certificate",
  "tcg-kp-AIKCertificate": "Attestation Identity Key Certificate",
  "tcg-kp-PlatformKeyCertificate": "Platform Key Certificate",
};

function _shortName(oid: string): string {
  const find = (table: Record<string, string>) =>
    Object.keys(table).find((name) => table[name] === oid);
  const name = find(OIDS);
  if (name !== undefined) return name;
  const tcg = find(TCG_OIDS);
  if (tcg === undefined) return oid;
  const [major, minor] = (getCrypto().opensslVersion?.() ?? "0.0").split(".").map(Number);
  return major > 3 || (major === 3 && minor >= 5) ? tcg : oid;
}

function _txt2oid(name: string): string | undefined {
  return OIDS[name] ?? TCG_OIDS[name] ?? (/^\d+(\.\d+)+$/.test(name) ? name : undefined);
}

const ASN1_MASK_CANON = [0x0c, 0x13, 0x14, 0x16, 0x1a, 0x1c, 0x1e];

/** The types `d2i_X509_NAME` reads for an entry (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:169`). */
const NAME_ENTRY_TYPES = [
  0x03, 0x07, 0x08, 0x09, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x12, 0x13, 0x14, 0x16, 0x1c, 0x1d,
  0x1e,
];

/** `DEFAULT_OBJECT_TYPE` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:553`), `V_ASN1_UTF8STRING`. */
const DEFAULT_OBJECT_TYPE = 0x0c;

/** `OBJECT_TYPE_TEMPLATE` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:553-567`). */
const OBJECT_TYPE_TEMPLATE: Record<string, number> = {
  C: 0x13,
  countryName: 0x13,
  serialNumber: 0x13,
  dnQualifier: 0x13,
  DC: 0x16,
  domainComponent: 0x16,
  emailAddress: 0x16,
};

const KEY_USAGE_BITS = [
  "digitalSignature",
  "nonRepudiation",
  "keyEncipherment",
  "dataEncipherment",
  "keyAgreement",
  "keyCertSign",
  "cRLSign",
  "encipherOnly",
];

const KEY_USAGE_LONG_NAMES = [
  "Digital Signature",
  "Non Repudiation",
  "Key Encipherment",
  "Data Encipherment",
  "Key Agreement",
  "Certificate Sign",
  "CRL Sign",
  "Encipher Only",
  "Decipher Only",
];

/**
 * `OpenSSL::PKey::RSAError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:540`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class RSAError extends PKeyError {}

const RSA_ENCRYPTION = "1.2.840.113549.1.1.1";

const DIGEST_INFO_PREFIXES: Readonly<Record<string, string>> = Object.freeze({
  sha1: "3021300906052b0e03021a05000414",
  sha224: "302d300d06096086480165030402040500041c",
  sha256: "3031300d060960864801650304020105000420",
  sha384: "3041300d060960864801650304020205000430",
  sha512: "3051300d060960864801650304020305000440",
});

type DigestArg = string | { algorithm: string } | null;

/**
 * `OpenSSL::PKey::RSA` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:77-131`).
 * Arithmetic is BigInt; key generation goes through the host's crypto adapter. A private-key
 * operation is blinded with a fresh random factor, as OpenSSL's RSA is by default
 * (`blinding_on!`, `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:624`), so its timing does not
 * depend on the message. BigInt exponentiation is not constant-time in the exponent.
 *
 * @noRailsEquivalent PERMANENT
 */
export class RSA extends PKey {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _n: bigint = 0n;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _e: bigint = 0n;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _d: bigint | null = null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _p: bigint | null = null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _q: bigint | null = null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _dmp1: bigint | null = null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _dmq1: bigint | null = null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _iqmp: bigint | null = null;

  /**
   * `RSA.generate` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/pkey.rb:343-348`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static generate(size: number, exp: number = 0x10001): RSA {
    const crypto = getCrypto();
    if (crypto.generateRsaKeyPair === undefined) {
      throw new NotImplementedError("the crypto adapter has no RSA key generation");
    }
    return new RSA(_unpem(crypto.generateRsaKeyPair(size, exp).privateKeyPem)!.der);
  }

  /**
   * `RSA.new` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/pkey.rb:352-358`) and
   * `ossl_rsa_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:77-131`): a size
   * generates a key, a PEM String or a binary String (`Uint8Array`) of DER reads one, and a
   * key is read through its `to_der` (`ossl_to_der_if_possible`, `:99`).
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(arg?: number | string | Uint8Array | PKey | null, exp: number = 0x10001) {
    super();
    if (arg === undefined) return;
    if (arg === null) throw new RbTypeError("no implicit conversion of nil into String");
    if (typeof arg === "number") return RSA.generate(arg, exp);
    if (arg instanceof RSA) arg = arg.toDer();
    if (arg instanceof PKey) throw new PKeyError(`incorrect pkey type: ${arg.oid}`);
    const der = typeof arg === "string" ? (_unpem(arg)?.der ?? new TextEncoder().encode(arg)) : arg;
    this._load(der);
  }

  private _load(der: Uint8Array): void {
    let items: ASN1Data[];
    try {
      items = ASN1.decode(der).value as ASN1Data[];
    } catch {
      throw new RSAError("Neither PUB key nor PRIV key");
    }
    if (!Array.isArray(items)) throw new RSAError("Neither PUB key nor PRIV key");
    const ints = (list: ASN1Data[]): bigint[] =>
      list.map((i) => (i instanceof ASN1.Integer ? (i.value as BN).toI() : -1n));
    if (items.length === 9 && items.every((i) => i instanceof ASN1.Integer)) {
      const [, n, e, d, p, q, dmp1, dmq1, iqmp] = ints(items);
      Object.assign(this, { _n: n, _e: e, _d: d, _p: p, _q: q, _dmp1: dmp1, _dmq1: dmq1 });
      this._iqmp = iqmp;
      return;
    }
    if (items.length === 2 && items.every((i) => i instanceof ASN1.Integer)) {
      [this._n, this._e] = ints(items);
      return;
    }
    if (
      items.length >= 3 &&
      items[0] instanceof ASN1.Integer &&
      items[1] instanceof ASN1.Sequence &&
      items[2] instanceof ASN1.OctetString
    ) {
      RSA._checkAlgorithm(items[1]);
      this._load(items[2].value as Uint8Array);
      return;
    }
    if (items[0] instanceof ASN1.Sequence && items[1] instanceof ASN1.BitString) {
      RSA._checkAlgorithm(items[0]);
      this._load(items[1].value as Uint8Array);
      return;
    }
    throw new RSAError("Neither PUB key nor PRIV key");
  }

  private static _checkAlgorithm(algorithm: ASN1Data): void {
    const oid = (algorithm.value as ASN1Data[])[0];
    if (!(oid instanceof ASN1.ObjectId) || oid.oid() !== RSA_ENCRYPTION)
      throw new RSAError("Neither PUB key nor PRIV key");
  }

  /**
   * `RSA#n` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:540`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get n(): BN {
    return new BN(this._n);
  }

  /**
   * `RSA#e` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:540`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get e(): BN {
    return new BN(this._e);
  }

  /**
   * `RSA#d` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:540`): `nil` when unset.
   *
   * @noRailsEquivalent PERMANENT
   */
  get d(): BN | null {
    return this._d === null ? null : new BN(this._d);
  }

  /**
   * `RSA#p` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:548`): `nil` when unset.
   *
   * @noRailsEquivalent PERMANENT
   */
  get p(): BN | null {
    return this._p === null ? null : new BN(this._p);
  }

  /**
   * `RSA#q` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:548`): `nil` when unset.
   *
   * @noRailsEquivalent PERMANENT
   */
  get q(): BN | null {
    return this._q === null ? null : new BN(this._q);
  }

  /**
   * `RSA#dmp1` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:558`): `nil` when unset.
   *
   * @noRailsEquivalent PERMANENT
   */
  get dmp1(): BN | null {
    return this._dmp1 === null ? null : new BN(this._dmp1);
  }

  /**
   * `RSA#dmq1` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:558`): `nil` when unset.
   *
   * @noRailsEquivalent PERMANENT
   */
  get dmq1(): BN | null {
    return this._dmq1 === null ? null : new BN(this._dmq1);
  }

  /**
   * `RSA#iqmp` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:558`): `nil` when unset.
   *
   * @noRailsEquivalent PERMANENT
   */
  get iqmp(): BN | null {
    return this._iqmp === null ? null : new BN(this._iqmp);
  }

  /**
   * `RSA#params` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:509-531`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get params(): Record<"n" | "e" | "d" | "p" | "q" | "dmp1" | "dmq1" | "iqmp", BN | null> {
    const { n, e, d, p, q, dmp1, dmq1, iqmp } = this;
    return { n, e, d, p, q, dmp1, dmq1, iqmp };
  }

  /** @noRailsEquivalent PERMANENT */
  override get oid(): string {
    return "rsaEncryption";
  }

  /**
   * `RSA#set_key` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:616`), built against
   * OpenSSL 3.0, where `OSSL_PKEY_BN_DEF_SETTER3` raises
   * (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.h:178-190`).
   *
   * @noRailsEquivalent PERMANENT
   */
  setKey(_n: BN | null, _e: BN | null, _d: BN | null): never {
    throw new PKeyError("rsa#set_key= is incompatible with OpenSSL 3.0");
  }

  /**
   * `RSA#set_factors` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:617`), built against
   * OpenSSL 3.0, where `OSSL_PKEY_BN_DEF_SETTER2` raises
   * (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.h:178-190`).
   *
   * @noRailsEquivalent PERMANENT
   */
  setFactors(_p: BN | null, _q: BN | null): never {
    throw new PKeyError("rsa#set_factors= is incompatible with OpenSSL 3.0");
  }

  /**
   * `RSA#set_crt_params` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:618`), built against
   * OpenSSL 3.0, where `OSSL_PKEY_BN_DEF_SETTER3` raises
   * (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.h:178-190`).
   *
   * @noRailsEquivalent PERMANENT
   */
  setCrtParams(_dmp1: BN | null, _dmq1: BN | null, _iqmp: BN | null): never {
    throw new PKeyError("rsa#set_crt_params= is incompatible with OpenSSL 3.0");
  }

  /**
   * `ossl_rsa_is_public` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:175`).
   *
   * @noRailsEquivalent PERMANENT
   */
  isPublic(): boolean {
    return true;
  }

  /**
   * `ossl_rsa_is_private` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:194`).
   *
   * @noRailsEquivalent PERMANENT
   */
  isPrivate(): boolean {
    return this._d !== null;
  }

  /**
   * `RSA#public_key` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/pkey.rb:327-329`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get publicKey(): RSA {
    const key = new RSA();
    key._n = this._n;
    key._e = this._e;
    return key;
  }

  /**
   * `PKey#sign` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1090`), PKCS #1 v1.5.
   *
   * @noRailsEquivalent PERMANENT
   */
  override sign(digest: DigestArg, data: string | Uint8Array): Uint8Array {
    if (!this.isPrivate()) throw new RSAError("Private RSA key needed!");
    return this._private(this._emsaPkcs1(_digestName(digest), data));
  }

  /**
   * `PKey#verify` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1194`), PKCS #1 v1.5.
   *
   * @noRailsEquivalent PERMANENT
   */
  override verify(
    digest: DigestArg,
    signature: string | Uint8Array,
    data: string | Uint8Array,
  ): boolean {
    const name = _digestName(digest);
    const verified = _hostVerify(name, this, _bytes(signature), _bytes(data));
    if (verified !== null) return verified;
    const em = this._public(_bytes(signature));
    if (em === null) return false;
    let expected: Uint8Array;
    try {
      expected = this._emsaPkcs1(name, data);
    } catch (e) {
      if (e instanceof PKeyError) return false;
      throw e;
    }
    return _equal(em, expected);
  }

  private _emsaPkcs1(name: string, data: string | Uint8Array): Uint8Array {
    const k = this._size();
    const t = _concatBytes(_hex(DIGEST_INFO_PREFIXES[name]), _hash(name, data));
    if (k < t.length + 11) throw new PKeyError("EVP_DigestSign: RSA lib");
    const em = new Uint8Array(k).fill(0xff);
    em[0] = 0;
    em[1] = 1;
    em[k - t.length - 1] = 0;
    em.set(t, k - t.length);
    return em;
  }

  /**
   * `RSA#sign_pss` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:341-420`).
   *
   * @noRailsEquivalent PERMANENT
   */
  signPss(
    digest: string,
    data: string | Uint8Array,
    { saltLength, mgf1Hash }: { saltLength: number | "max" | "digest"; mgf1Hash: string },
  ): Uint8Array {
    if (!this.isPrivate()) throw new RSAError("Private RSA key needed!");
    const name = _digestName(digest);
    const mgf = _digestName(mgf1Hash);
    const mHash = _hash(name, data);
    const hLen = mHash.length;
    const emBits = this.n.numBits() - 1;
    const emLen = Math.ceil(emBits / 8);
    const sLen =
      saltLength === "max"
        ? emLen - hLen - 2
        : saltLength === "digest"
          ? hLen
          : _num2int(saltLength);
    if (emLen < hLen + sLen + 2) throw new RSAError("data too large for key size");
    const salt = new Uint8Array(getCrypto().randomBytes(sLen));
    const h = _hash(name, _concatBytes(new Uint8Array(8), mHash, salt));
    const db = new Uint8Array(emLen - hLen - 1);
    db[emLen - sLen - hLen - 2] = 1;
    db.set(salt, emLen - sLen - hLen - 1);
    const mask = _mgf1(mgf, h, db.length);
    for (let i = 0; i < db.length; i++) db[i] ^= mask[i];
    db[0] &= 0xff >> (8 * emLen - emBits);
    return this._private(_concatBytes(db, h, Uint8Array.of(0xbc)));
  }

  /**
   * `RSA#verify_pss` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:428-495`).
   *
   * @noRailsEquivalent PERMANENT
   */
  verifyPss(
    digest: string,
    signature: string | Uint8Array,
    data: string | Uint8Array,
    { saltLength, mgf1Hash }: { saltLength: number | "auto" | "digest"; mgf1Hash: string },
  ): boolean {
    const sLen = saltLength === "auto" ? null : saltLength === "digest" ? -1 : _num2int(saltLength);
    const name = _digestName(digest);
    const mgf = _digestName(mgf1Hash);
    if (mgf === name) {
      const options = { pssSaltLength: saltLength };
      const verified = _hostVerify(name, this, _bytes(signature), _bytes(data), options);
      if (verified !== null) return verified;
    }
    const decoded = this._public(_bytes(signature));
    if (decoded === null) return false;
    const mHash = _hash(name, data);
    const hLen = mHash.length;
    const emBits = this.n.numBits() - 1;
    const emLen = Math.ceil(emBits / 8);
    const em = decoded.subarray(decoded.length - emLen);
    if (decoded.length > emLen && decoded[0] !== 0) return false;
    if (emLen < hLen + 2 || em[emLen - 1] !== 0xbc) return false;
    const db = em.slice(0, emLen - hLen - 1);
    const h = em.subarray(emLen - hLen - 1, emLen - 1);
    const topMask = 0xff >> (8 * emLen - emBits);
    if ((db[0] & ~topMask) !== 0) return false;
    const mask = _mgf1(mgf, h, db.length);
    for (let i = 0; i < db.length; i++) db[i] ^= mask[i];
    db[0] &= topMask;
    let i = 0;
    while (i < db.length && db[i] === 0) i++;
    if (i >= db.length || db[i] !== 1) return false;
    const salt = db.subarray(i + 1);
    if (sLen !== null && salt.length !== (sLen === -1 ? hLen : sLen)) return false;
    return _equal(_hash(name, _concatBytes(new Uint8Array(8), mHash, salt)), h);
  }

  /**
   * `PKey#public_to_der` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:887`), SubjectPublicKeyInfo.
   *
   * @noRailsEquivalent PERMANENT
   */
  override publicToDer(): Uint8Array {
    return new ASN1.Sequence([
      new ASN1.Sequence([new ASN1.ObjectId(RSA_ENCRYPTION), new ASN1.Null(null)]),
      new ASN1.BitString(
        new ASN1.Sequence([
          new ASN1.Integer(new BN(this._n)),
          new ASN1.Integer(new BN(this._e)),
        ]).toDer(),
      ),
    ]).toDer();
  }

  /**
   * `ossl_rsa_export` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:277`), traditional PKCS #1.
   *
   * @noRailsEquivalent PERMANENT
   */
  toDer(): Uint8Array {
    if (!this.isPrivate()) return this.publicToDer();
    return new ASN1.Sequence(
      [0n, this._n, this._e, this._d, this._p, this._q, this._dmp1, this._dmq1, this._iqmp].map(
        (v) => new ASN1.Integer(new BN(v)),
      ),
    ).toDer();
  }

  /**
   * `PKey#private_to_der` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:873-876`), PKCS #8.
   *
   * @noRailsEquivalent PERMANENT
   */
  override privateToDer(): Uint8Array {
    if (!this.isPrivate()) throw new PKeyError("i2d_PKCS8PrivateKey_bio");
    return new ASN1.Sequence([
      new ASN1.Integer(0),
      new ASN1.Sequence([new ASN1.ObjectId(RSA_ENCRYPTION), new ASN1.Null(null)]),
      new ASN1.OctetString(this.toDer()),
    ]).toDer();
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_rsa.c:277` */
  toPem(): string {
    return this.isPrivate()
      ? _pem("RSA PRIVATE KEY", this.toDer())
      : _pem("PUBLIC KEY", this.toDer());
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  get _publicKeyDer(): Uint8Array {
    return this.publicToDer();
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  get _privateKeyPem(): string | null {
    return this.isPrivate() ? this.toPem() : null;
  }

  private _size(): number {
    return Math.ceil(this.n.numBits() / 8);
  }

  private _private(em: Uint8Array): Uint8Array {
    const r = this._blindingFactor();
    const m = (_toInt(em) * _modPow(r, this._e, this._n)) % this._n;
    let s: bigint;
    if (this._p !== null && this._q !== null && this._dmp1 !== null && this._dmq1 !== null) {
      const m1 = _modPow(m, this._dmp1, this._p);
      const m2 = _modPow(m, this._dmq1, this._q);
      const h = (((m1 - m2) % this._p) + this._p) % this._p;
      s = m2 + ((this._iqmp! * h) % this._p) * this._q;
    } else {
      s = _modPow(m, this._d!, this._n);
    }
    return _fixed((s * _modInv(r, this._n)) % this._n, this._size());
  }

  private _blindingFactor(): bigint {
    const bytes = this._size();
    for (;;) {
      const r = _toInt(new Uint8Array(getCrypto().randomBytes(bytes))) % this._n;
      if (r > 1n && _gcd(r, this._n) === 1n) return r;
    }
  }

  private _public(signature: Uint8Array): Uint8Array | null {
    const k = this._size();
    if (signature.length !== k) return null;
    const s = _toInt(signature);
    if (s >= this._n) return null;
    return _fixed(_modPow(s, this._e, this._n), k);
  }
}

function _digestName(digest: DigestArg): string {
  const name = digest === null ? "sha256" : typeof digest === "string" ? digest : digest.algorithm;
  const lower = name.toLowerCase().replace("-", "");
  if (!Object.hasOwn(DIGEST_INFO_PREFIXES, lower)) {
    throw new PKeyError(`unsupported digest algorithm (${name})`);
  }
  return lower;
}

function _bytes(data: string | Uint8Array): Uint8Array {
  return typeof data === "string" ? new TextEncoder().encode(data) : data;
}

function _hash(name: string, data: string | Uint8Array): Uint8Array {
  return new Uint8Array(new DigestInstance(name).update(_bytes(data)).digest());
}

function _hex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g)!, (b) => parseInt(b, 16));
}

function _concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function _equal(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && getCrypto().timingSafeEqual(a, b);
}

function _mgf1(name: string, seed: Uint8Array, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let filled = 0;
  for (let counter = 0; filled < length; counter++) {
    const c = Uint8Array.of(
      counter >>> 24,
      (counter >>> 16) & 0xff,
      (counter >>> 8) & 0xff,
      counter & 0xff,
    );
    const block = _hash(name, _concatBytes(seed, c));
    out.set(block.subarray(0, Math.min(block.length, length - filled)), filled);
    filled += block.length;
  }
  return out;
}

function _num2int(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new RbTypeError(`no implicit conversion of ${rbObjClassname(value)} into Integer`);
  }
  return value;
}

function _gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function _modInv(a: bigint, m: bigint): bigint {
  let [oldR, r, oldS, s] = [a, m, 1n, 0n];
  while (r !== 0n) {
    const q = oldR / r;
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
  }
  return ((oldS % m) + m) % m;
}

function _modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

/**
 * `ossl_pkey_new_from_data`, Ruby's `OpenSSL::PKey.read`
 * (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:230`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function pkeyRead<K extends PKey = RSA | EC>(data: string | Uint8Array): K {
  const text = typeof data === "string" ? data : new TextDecoder("latin1").decode(data);
  if (text.includes("-----BEGIN")) data = text;
  const pkey = PKey._read(typeof data === "string" ? (_unpem(data)?.der ?? _utf8(data)) : data);
  if (pkey !== null) return pkey as K;
  try {
    return new RSA(data) as PKey as K;
  } catch (e) {
    if (!(e instanceof RSAError)) throw e;
  }
  return ecPkeyRead(data) as PKey as K;
}

function _derSigned(der: Uint8Array): {
  tbs: Uint8Array;
  algorithm: string;
  signature: Uint8Array;
} {
  const outer = _derRead(der, 0);
  if (outer.tag !== 0x30 || outer.end !== der.length)
    throw new ArgumentError("not a signed object");
  const [tbs, algorithm, signature] = _derSeq(outer.value);
  if (tbs?.tag !== 0x30 || algorithm?.tag !== 0x30 || signature?.tag !== 0x03) {
    throw new ArgumentError("not a signed object");
  }
  return {
    tbs: tbs.raw.slice(),
    algorithm: _derToOid(_derSeq(algorithm.value)[0].value),
    signature: signature.value.slice(1),
  };
}

function _toSeconds(time: Date | null): Date | null {
  return time === null ? null : new Date(Math.floor(time.getTime() / 1000) * 1000);
}

function _derToTime(field: { tag: number; value: Uint8Array }): Date {
  const s = new TextDecoder().decode(field.value);
  const full = field.tag === 0x17 ? (Number(s.slice(0, 2)) >= 50 ? "19" : "20") + s : s;
  const at = (from: number, to: number) => Number(full.slice(from, to));
  return new Date(Date.UTC(at(0, 4), at(4, 6) - 1, at(6, 8), at(8, 10), at(10, 12), at(12, 14)));
}

function _byteString(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
}

function _decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}

function _derToRdns(der: Uint8Array): [string, Uint8Array, number][][] {
  return _derSeq(_derRead(der, 0).value).map((rdn) => {
    if (rdn.tag !== 0x31) throw new NameError("d2i_X509_NAME");
    return _derSeq(rdn.value).map((attr) => {
      const [oid, entry, ...rest] = attr.tag === 0x30 ? _derSeq(attr.value) : [];
      if (oid?.tag !== 0x06 || entry === undefined || entry.tag === 0x10 || rest.length > 0) {
        throw new NameError("d2i_X509_NAME");
      }
      if (entry.tag === 0x30) return [_derToOid(oid.value), entry.raw, 0x10];
      return [_derToOid(oid.value), entry.value, entry.tag];
    });
  });
}

function _derToNameValues(der: Uint8Array): [string, Uint8Array, number][] {
  return _derToRdns(der).flat();
}

function _nameValueData(value: Uint8Array, type: number): Uint8Array {
  if (type !== 0x03) return value;
  const data = value.slice(1);
  if (data.length > 0) data[data.length - 1] &= 0xff << value[0];
  return data;
}

function _nameValueToDer(value: Uint8Array, type: number): Uint8Array {
  if (type === 0x10) return value;
  if (type !== 0x03) return _der(type, value);
  const last = value.at(-1) ?? 1;
  return _der(type, Uint8Array.of(31 - Math.clz32(last & -last)), value);
}

function _nameEntry(
  oid: string,
  value: Uint8Array,
  type: number,
): [string, string | Uint8Array, number] {
  if (type === ASN1.UTF8STRING) return [oid, _decodeUtf8(value), type];
  return [oid, value.every((byte) => byte < 0x80) ? _byteString(value) : value, type];
}

function _isNameValue(value: Uint8Array, type: number): boolean {
  if (!NAME_ENTRY_TYPES.includes(type)) return false;
  try {
    if (type === 0x10) {
      const element = _derRead(value, 0);
      return element.tag === 0x30 && element.end === value.length;
    }
    _asn1StringToText(value, type);
    return true;
  } catch {
    return false;
  }
}

function _derToNameEntries(der: Uint8Array): [string, string | Uint8Array, number][] {
  const seq = ASN1.decode(der);
  if (!(seq instanceof ASN1.Sequence)) throw new NameError("d2i_X509_NAME");
  return _derToNameValues(der).map(([oid, value, type]) => {
    if (!_isNameValue(value, type) || (type === 0x03 && !(value[0] <= 7))) {
      throw new NameError("d2i_X509_NAME");
    }
    return _nameEntry(oid, _nameValueData(value, type), type);
  });
}

function _asn1StringToText(value: Uint8Array, type: number): string {
  if (type === ASN1.UTF8STRING) return _decodeUtf8(value);
  const width = type === 0x1c ? 4 : type === 0x1e ? 2 : 1;
  if (value.length % width !== 0) throw new ArgumentError("invalid string length");
  let text = "";
  for (let at = 0; at < value.length; at += width) {
    const char = value.subarray(at, at + width).reduce((n, byte) => n * 256 + byte, 0);
    if (char >= 0xd800 && char <= 0xdfff) throw new RangeError("invalid codepoint");
    text += String.fromCodePoint(char);
  }
  return text;
}

function _derToExtensions(value: Uint8Array): Extension[] {
  return _derSeq(_derRead(value, 0).value).map((ext) => {
    const parts = _derSeq(ext.value);
    const critical = parts.length === 3 && parts[1].value[0] !== 0;
    return new Extension(_derToOid(parts[0].value), parts.at(-1)!.value, critical);
  });
}

function _signatureAlgorithm(key: RSA | EC, digest: DigestArg): Uint8Array {
  const name = _digestName(digest);
  if (key instanceof RSA) {
    return _der(0x30, _derOid(OIDS[`${name}WithRSAEncryption`]), _der(0x05));
  }
  return _der(0x30, _derOid(OIDS[`ecdsa-with-${name.toUpperCase()}`]));
}

function _verifySigned(
  der: Uint8Array,
  key: PKey,
  errorClass: typeof CertificateError | typeof CRLError,
): boolean {
  const { tbs, algorithm, signature } = _derSigned(der);
  const rsa = /^(sha\d+)WithRSAEncryption$/.exec(algorithm);
  if (rsa !== null && key instanceof RSA) return key.verify(rsa[1], signature, tbs);
  const ecdsa = /^ecdsa-with-(SHA\d+)$/.exec(algorithm);
  if (ecdsa !== null && key instanceof EC) {
    return key.verify(ecdsa[1].toLowerCase(), signature, tbs);
  }
  throw new errorClass(`unsupported signature algorithm: ${algorithm}`);
}

function _derOrPem(arg: Uint8Array | string, label: string): Uint8Array {
  const bytes = typeof arg === "string" ? b(arg) : arg;
  try {
    _derSigned(bytes);
    return bytes;
  } catch {
    const m = new TextDecoder()
      .decode(bytes)
      .match(new RegExp(`-----BEGIN ${label}-----([\\s\\S]*?)-----END ${label}-----`));
    if (m === null) throw new ArgumentError("no PEM block");
    return Uint8Array.from(atob(m[1].replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  }
}

function _derOf(der: Uint8Array, tag: number): Uint8Array | null {
  try {
    const element = _derRead(der, 0);
    return element.tag === tag ? element.value : null;
  } catch (e) {
    if (!(e instanceof ArgumentError)) throw e;
    return null;
  }
}

function _derSeqOf(der: Uint8Array): { tag: number; value: Uint8Array }[] | null {
  const contents = _derOf(der, 0x30);
  try {
    return contents === null ? null : _derSeq(contents);
  } catch (e) {
    if (!(e instanceof ArgumentError)) throw e;
    return null;
  }
}

function _basicConstraints(der: Uint8Array): { ca: boolean; pathlen: bigint | null } | null {
  const fields = _derSeqOf(der);
  if (fields === null) return null;
  const ca = fields[0]?.tag === 0x01 ? fields.shift()!.value : null;
  const pathlen = fields[0]?.tag === 0x02 ? fields.shift()!.value : null;
  if (fields.length > 0 || (ca !== null && ca.length !== 1)) return null;
  if (pathlen !== null) {
    if (pathlen.length === 0) return null;
    const sign = pathlen[0] & 0x80 ? 0xff : 0;
    if (pathlen.length > 1 && pathlen[0] === sign && (pathlen[1] & 0x80) === (sign & 0x80)) {
      return null;
    }
  }
  return {
    ca: ca !== null && ca[0] !== 0,
    pathlen: pathlen === null ? null : BigInt.asIntN(8 * pathlen.length, _toInt(pathlen)),
  };
}

function _keyUsage(der: Uint8Array): Uint8Array | null {
  const value = _derOf(der, 0x03);
  if (value === null || !(value[0] <= 7)) return null;
  const bits = _nameValueData(value, 0x03);
  return bits.some((byte) => byte !== 0) ? bits : null;
}

function _extendedKeyUsage(der: Uint8Array): string[] | null {
  const usages = _derSeqOf(der);
  if (usages === null || usages.some((usage) => usage.tag !== 0x06)) return null;
  try {
    return usages.map((usage) => _derToOid(usage.value));
  } catch (e) {
    if (!(e instanceof ArgumentError)) throw e;
    return null;
  }
}

function _isWellFormed(ext: Extension): boolean {
  switch (ext.oid) {
    case "basicConstraints": {
      const constraints = _basicConstraints(ext._value);
      return constraints !== null && !(constraints.pathlen !== null && constraints.pathlen < 0n);
    }
    case "keyUsage":
      return _keyUsage(ext._value) !== null;
    case "extendedKeyUsage":
      return _extendedKeyUsage(ext._value) !== null;
    case "subjectKeyIdentifier":
      return _derOf(ext._value, 0x04) !== null;
    case "subjectAltName":
      return _derSeqOf(ext._value) !== null;
    default:
      return true;
  }
}

function _hasKeyUsage(x: Certificate, usage: string): boolean | null {
  const ku = x.extensions.find((e) => e.oid === "keyUsage");
  if (ku === undefined) return null;
  const at = KEY_USAGE_BITS.indexOf(usage);
  return (((_keyUsage(ku._value) ?? [])[at >> 3] ?? 0) & (0x80 >> (at & 7))) !== 0;
}

function _checkCa(x: Certificate, constraints: { ca: boolean } | null): boolean {
  const certSign = _hasKeyUsage(x, "keyCertSign");
  if (certSign === false) return false;
  if (x.extensions.some((e) => e.oid === "basicConstraints")) return constraints?.ca === true;
  return (x.version === 0 && _nameEq(x.subject, x.issuer)) || certSign === true;
}

function _canonText(value: Uint8Array, type: number): string {
  return _asn1StringToText(value, type)
    .replace(/^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g, "")
    .replace(/[ \t\n\v\f\r]+/g, " ")
    .replace(/[A-Z]+/g, (s) => s.toLowerCase());
}

function _nameEq(a: Name, b: Name): boolean {
  const canon = ([oid, value, type]: [string, Uint8Array, number]) =>
    JSON.stringify(
      ASN1_MASK_CANON.includes(type)
        ? [oid, _canonText(value, type)]
        : [
            oid,
            _byteString(_nameValueData(value, type)),
            type,
            type === 0x03 && value.length > 1 ? value[0] : 0,
          ],
    );
  const rdns = (name: Name) =>
    JSON.stringify(
      _derToRdns(name.toDer())
        .filter((rdn) => rdn.length > 0)
        .map((rdn) => rdn.map(canon).sort()),
    );
  return rdns(a) === rdns(b);
}

/**
 * `OpenSSL::X509::Name` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/x509.rb:265-328`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class Name {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _entries: [string, string | Uint8Array, number][];
  private readonly _der: Uint8Array | null = null;

  /**
   * `ossl_x509name_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:146-178`):
   * an Array of entries, or DER, or an object `ossl_to_der_if_possible` reads.
   */
  constructor(
    arg:
      | ([string, string | Uint8Array] | [string, string | Uint8Array, number])[]
      | Uint8Array
      | { toDer(): Uint8Array } = [],
  ) {
    if (Array.isArray(arg)) {
      this._entries = arg.map(([oid, value, type]) => {
        type ??= OBJECT_TYPE_TEMPLATE[oid] ?? DEFAULT_OBJECT_TYPE;
        let bytes = typeof value === "string" ? _utf8(value) : value;
        if (!_isNameValue(bytes, type)) throw new NameError("X509_NAME_add_entry_by_txt");
        while (type === 0x03 && bytes.at(-1) === 0) bytes = bytes.subarray(0, -1);
        return _nameEntry(oid, bytes, type);
      });
      return;
    }
    this._der = arg instanceof Uint8Array ? arg : arg.toDer();
    try {
      this._entries = _derToNameEntries(this._der);
    } catch {
      throw new NameError("d2i_X509_NAME");
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/x509.rb:305-316` */
  static parse(str: string): Name {
    let ary: [string, string][];
    if (str === "") {
      ary = [];
    } else if (str.startsWith("/")) {
      ary = str
        .slice(1)
        .split("/")
        .map((i) => i.split("=", 2) as [string, string]);
    } else {
      ary = str.split(",").map((i) => i.trim().split("=", 2) as [string, string]);
    }
    return new Name(ary);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:304-312`
   *
   * @noRailsEquivalent PERMANENT
   */
  toString(): string {
    const escape = (value: Uint8Array) =>
      [...value]
        .map((b) =>
          b < 0x20 || b > 0x7e
            ? `\\x${b.toString(16).toUpperCase().padStart(2, "0")}`
            : String.fromCharCode(b),
        )
        .join("");
    return _derToRdns(this.toDer())
      .filter((rdn) => rdn.length > 0)
      .map((rdn) => {
        const attrs = rdn.map(
          ([key, value, type]) => `${key}=${escape(_nameValueData(value, type))}`,
        );
        return `/${attrs.join("+")}`;
      })
      .join("");
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:345-382`
   *
   * @noRailsEquivalent PERMANENT
   */
  toA(): [string, string | Uint8Array, number][] {
    return this._entries.map((entry) => [...entry]);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:405-417`
   *
   * @noRailsEquivalent PERMANENT
   */
  equals(other: unknown): boolean {
    return other instanceof Name && _nameEq(this, other);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:426-432`
   *
   * @noRailsEquivalent PERMANENT
   */
  eql(other: unknown): boolean {
    return other instanceof Name && _nameEq(this, other);
  }

  /**
   * `ossl_x509name_hash` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:442`),
   * `X509_NAME_hash`: the first word of the SHA-1 of the canonical encoding.
   *
   * @noRailsEquivalent PERMANENT
   */
  hash(): number {
    const canonEnc = _derToRdns(this.toDer())
      .filter((rdn) => rdn.length > 0)
      .map((rdn) =>
        _der(
          0x31,
          ...rdn
            .map(([oid, value, type]) =>
              _der(
                0x30,
                _derOid(_txt2oid(oid)!),
                ASN1_MASK_CANON.includes(type)
                  ? _der(0x0c, _utf8(_canonText(value, type)))
                  : _nameValueToDer(value, type),
              ),
            )
            .sort(_derCompare),
        ),
      );
    const md = _hash("sha1", _concatBytes(...canonEnc));
    return (md[0] | (md[1] << 8) | (md[2] << 16) | (md[3] << 24)) >>> 0;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509name.c:480-497`
   *
   * @noRailsEquivalent PERMANENT
   */
  toDer(): Uint8Array {
    if (this._der !== null) return this._der;
    return _der(
      0x30,
      ...this._entries.map(([key, value, type]) => {
        const oid = _txt2oid(key);
        if (oid === undefined) throw new ArgumentError(`invalid field name: ${key}`);
        return _der(
          0x31,
          _der(
            0x30,
            _derOid(oid),
            _nameValueToDer(typeof value === "string" ? _utf8(value) : value, type),
          ),
        );
      }),
    );
  }
}

/**
 * `OpenSSL::X509::Extension` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509ext.c:358`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class Extension {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _value: Uint8Array;

  /**
   * `ossl_x509ext_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509ext.c:278-300`):
   * the value is DER, or an `ASN1Data` passed through `ossl_to_der_if_possible`.
   */
  constructor(
    /** @noRailsEquivalent PERMANENT */
    readonly oid: string,
    value: Uint8Array | ASN1Data,
    /** @noRailsEquivalent PERMANENT */
    readonly critical: boolean = false,
  ) {
    this._value = value instanceof Uint8Array ? value : value.toDer();
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509ext.c:411-421`
   *
   * @noRailsEquivalent PERMANENT
   */
  get valueDer(): Uint8Array {
    return this._value;
  }

  /**
   * `ossl_x509ext_get_value` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509ext.c:394-408`):
   * `X509V3_EXT_print`'s text, or `ASN1_STRING_print`'s for an extension OpenSSL
   * has no printer for.
   *
   * @noRailsEquivalent PERMANENT
   */
  get value(): string {
    const print = () =>
      Array.from(this._value, (byte) =>
        byte > 0x7e || (byte < 0x20 && byte !== 0x0a && byte !== 0x0d)
          ? "."
          : String.fromCharCode(byte),
      ).join("");
    if (!Object.hasOwn(OIDS, this.oid)) return print();
    switch (this.oid) {
      case "basicConstraints": {
        const constraints = _basicConstraints(this._value);
        if (constraints === null) return print();
        const { ca, pathlen } = constraints;
        return `CA:${ca ? "TRUE" : "FALSE"}${pathlen === null ? "" : `, pathlen:${pathlen}`}`;
      }
      case "keyUsage": {
        const bits = _keyUsage(this._value);
        if (bits === null) return print();
        return KEY_USAGE_LONG_NAMES.filter(
          (_, at) => ((bits[at >> 3] ?? 0) & (0x80 >> (at & 7))) !== 0,
        ).join(", ");
      }
      case "extendedKeyUsage": {
        const usages = _extendedKeyUsage(this._value);
        if (usages === null || usages.length === 0) return print();
        return usages.map((name) => EXTENDED_KEY_USAGE_LONG_NAMES[name] ?? name).join(", ");
      }
      case "subjectKeyIdentifier": {
        const id = _derOf(this._value, 0x04);
        if (id === null) return print();
        return Array.from(id, (byte) => byte.toString(16).padStart(2, "0").toUpperCase()).join(":");
      }
      case "subjectAltName": {
        const names = _derSeqOf(this._value);
        if (names === null) return print();
        return names.length === 0 ? "<EMPTY>\n" : names.map(_generalNameToString).join(", ");
      }
      default:
        throw new NotImplementedError(`unsupported extension: ${this.oid}`);
    }
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509ext.c:433-450`
   *
   * @noRailsEquivalent PERMANENT
   */
  toDer(): Uint8Array {
    const critical = this.critical ? [_der(0x01, Uint8Array.of(0xff))] : [];
    const oid = _txt2oid(this.oid);
    if (oid === undefined) throw new ExtensionError("OBJ_txt2obj");
    return _der(0x30, _derOid(oid), ...critical, _der(0x04, this._value));
  }
}

function _generalNameToString({ tag, value }: { tag: number; value: Uint8Array }): string {
  const text = new TextDecoder().decode(value);
  switch (tag) {
    case 0x81:
      return `email:${text}`;
    case 0x82:
      return `DNS:${text}`;
    case 0x86:
      return `URI:${text}`;
    case 0x87:
      if (value.length === 4) return `IP Address:${value.join(".")}`;
      if (value.length === 16) {
        const groups = Array.from({ length: 8 }, (_, i) => value[2 * i] * 256 + value[2 * i + 1]);
        return `IP Address:${groups.map((g) => g.toString(16).toUpperCase()).join(":")}`;
      }
      return `IP Address:<invalid length=${value.length}>`;
    default:
      throw new NotImplementedError(`unsupported general name: ${tag & 0x1f}`);
  }
}

/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_config.c:437` */
export class ConfigError extends OpenSSLError {}

/**
 * `StringValueCStr`'s `TypeError` for a non-String (`vendor/ruby/v3.3.11/ext/openssl/ossl_config.c:190-191`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _stringValueCStr(value: unknown): void {
  if (typeof value !== "string")
    throw new RbTypeError(
      `no implicit conversion of ${value == null ? "nil" : rbObjClassname(value)} into String`,
    );
}

/**
 * NCONF's parse state (OpenSSL `crypto/conf/conf_def.c`, `def_load_bio`), the
 * loader `parse_config` hands the String to
 * (`vendor/ruby/v3.3.11/ext/openssl/ossl_config.c:82-91`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
interface _ConfState {
  flagDollarid: boolean;
  flagAbspath: boolean;
  includedir: string | null;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _isWs = (c: string | undefined): boolean => c === " " || c === "\t" || c === "\r";
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _isAlnum = (c: string | undefined): boolean => c !== undefined && /[A-Za-z0-9_]/.test(c);
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _isAlnumPunct = (c: string | undefined): boolean =>
  c !== undefined && /[A-Za-z0-9_.;!%\-,/@+*?&^~|]/.test(c);
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _isQuote = (c: string | undefined): boolean => c === '"' || c === "'" || c === "`";

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _scanEsc(s: string, p: number): number {
  return p + 1 >= s.length ? p + 1 : p + 2;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _scanQuote(s: string, p: number): number {
  const q = s[p];
  p++;
  while (p < s.length && s[p] !== q) {
    if (s[p] === "\\") {
      p++;
      if (p >= s.length) return p;
    }
    p++;
  }
  if (s[p] === q) p++;
  return p;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _clearComments(s: string): string {
  let p = 0;
  while (_isWs(s[p])) p++;
  while (p < s.length) {
    if (s[p] === "#") return s.slice(0, p);
    if (_isQuote(s[p])) p = _scanQuote(s, p);
    else if (s[p] === "\\") p = _scanEsc(s, p);
    else p++;
  }
  return s;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _eatWs(s: string, p: number): number {
  while (_isWs(s[p])) p++;
  return p;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _eatAlphaNumeric(conf: _ConfState, s: string, p: number): number {
  for (;;) {
    if (s[p] === "\\") {
      p = _scanEsc(s, p);
      continue;
    }
    if (!(_isAlnumPunct(s[p]) || (conf.flagDollarid && s[p] === "$"))) return p;
    p++;
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _trimWs(s: string): string {
  let p = s.length - 1;
  while (p >= 0 && _isWs(s[p])) p--;
  return s.slice(0, p + 1);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _parsebool(pval: string, n: number): boolean {
  if (pval === "on" || pval === "true") return true;
  if (pval === "off" || pval === "false") return false;
  throw new ConfigError(`error in line ${n}: invalid pragma (line ${n})`);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _confGetString(config: Config, section: string | null, name: string): string | null {
  if (section !== null) {
    const values = config._sections.get(section);
    if (values && Object.hasOwn(values, name)) return values[name];
    if (section === "ENV") {
      const p = env[name];
      if (p !== undefined) return p;
    }
  }
  const defaults = config._sections.get("default");
  return defaults && Object.hasOwn(defaults, name) ? defaults[name] : null;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _strCopy(
  config: Config,
  conf: _ConfState,
  section: string | null,
  from: string,
  n: number,
): string {
  let buf = "";
  let i = 0;
  while (i < from.length) {
    const c = from[i];
    if (_isQuote(c)) {
      i++;
      while (i < from.length && from[i] !== c) {
        if (from[i] === "\\") {
          i++;
          if (i >= from.length) break;
        }
        buf += from[i++];
      }
      if (from[i] === c) i++;
    } else if (c === "\\") {
      i++;
      if (i >= from.length) break;
      const v = from[i++];
      buf += v === "r" ? "\r" : v === "n" ? "\n" : v === "b" ? "\b" : v === "t" ? "\t" : v;
    } else if (c === "$" && (!conf.flagDollarid || from[i + 1] === "{" || from[i + 1] === "(")) {
      let s = i + 1;
      const q = from[s] === "{" ? "}" : from[s] === "(" ? ")" : null;
      if (q !== null) s++;
      let cp = section;
      let np = s;
      let e = s;
      while (_isAlnum(from[e]) || (conf.flagDollarid && from[e] === "$")) e++;
      if (from[e] === ":" && from[e + 1] === ":") {
        cp = from.slice(np, e);
        e += 2;
        np = e;
        while (_isAlnum(from[e]) || (conf.flagDollarid && from[e] === "$")) e++;
      }
      const name = from.slice(np, e);
      if (q !== null) {
        if (from[e] !== q) throw new ConfigError(`error in line ${n}: no close brace (line ${n})`);
        e++;
      }
      const p = _confGetString(config, cp, name);
      if (p === null)
        throw new ConfigError(`error in line ${n}: variable has no value (line ${n})`);
      if (buf.length + p.length + 1 > 65536)
        throw new ConfigError(`error in line ${n}: variable expansion too long (line ${n})`);
      buf += p;
      i = e;
    } else {
      buf += from[i++];
    }
  }
  return buf;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
async function _processInclude(
  include: string,
  inDir: boolean,
): Promise<{ text: string } | { next: string[] } | null> {
  const fs = getFs();
  let st;
  try {
    st = await fs.stat!(include);
  } catch {
    return null;
  }
  if (!st.isDirectory()) {
    try {
      return { text: await fs.readFile(include, "utf-8") };
    } catch {
      return null;
    }
  }
  if (inDir) return null;
  try {
    const names = await fs.readdir!(include);
    return { next: names.filter((n) => /\.(cnf|conf)$/i.test(n)).map((n) => `${include}/${n}`) };
  } catch {
    return null;
  }
}

/**
 * `OpenSSL::Config` (`vendor/ruby/v3.3.11/ext/openssl/ossl_config.c:430`), read
 * by NCONF's `def_load_bio`.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Config {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _sections = new Map<string, Record<string, string>>();

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_config.c:82-91` */
  static async parse(str: string): Promise<Config> {
    const config = new Config();
    const conf: _ConfState = { flagDollarid: false, flagAbspath: false, includedir: null };
    let section = "default";
    config._sections.set(section, Object.create(null) as Record<string, string>);
    const split = (text: string): string[] => {
      const lines = text.split("\n");
      if (lines.at(-1) === "") lines.pop();
      return lines;
    };
    const biosk: { lines: string[]; path: string | null; inDir: boolean; next?: string[] }[] = [
      { lines: split(str), path: null, inDir: false },
    ];
    let eline = 0;
    let buf = "";
    let again = false;
    for (;;) {
      const bio = biosk.at(-1);
      if (bio === undefined) break;
      let line: string;
      if (bio.lines.length === 0) {
        if (!again) {
          const dir =
            bio.next !== undefined
              ? bio
              : bio.inDir
                ? [...biosk].reverse().find((b) => b.next !== undefined)
                : undefined;
          if (bio !== dir) biosk.pop();
          let opened = false;
          while (!opened && dir?.next !== undefined && dir.next.length > 0) {
            const path = dir.next.shift()!;
            const file = await _processInclude(path, true);
            opened = file !== null && "text" in file;
            if (opened)
              biosk.push({ lines: split((file as { text: string }).text), path, inDir: true });
          }
          if (!opened && dir !== undefined) {
            dir.next = undefined;
            if (bio === dir) biosk.pop();
          }
          continue;
        }
        line = "";
      } else {
        line = bio.lines.shift()!.replace(/[\r\n]+$/, "");
      }
      eline++;
      const n = line.length;
      if (n > 0 && line[n - 1] === "\\" && (n <= 1 || line[n - 2] !== "\\")) {
        buf += line.slice(0, -1);
        again = true;
        continue;
      }
      again = false;
      buf += line;
      const raw = _clearComments(buf);
      buf = "";
      const s = _eatWs(raw, 0);
      if (s >= raw.length) continue;
      if (raw[s] === "[") {
        const start = _eatWs(raw, s + 1);
        let ss = start;
        let end: number;
        for (;;) {
          end = _eatAlphaNumeric(conf, raw, ss);
          const p = _eatWs(raw, end);
          if (raw[p] === "]") break;
          if (p < raw.length && ss !== p) {
            ss = p;
            continue;
          }
          throw new ConfigError(
            `error in line ${eline}: missing close square bracket (line ${eline})`,
          );
        }
        section = _strCopy(config, conf, null, raw.slice(start, end), eline);
        if (!config._sections.has(section))
          config._sections.set(section, Object.create(null) as Record<string, string>);
        continue;
      }
      let pstart = s;
      let end = _eatAlphaNumeric(conf, raw, s);
      let psection = section;
      if (raw[end] === ":" && raw[end + 1] === ":") {
        psection = raw.slice(s, end);
        pstart = end + 2;
        end = _eatAlphaNumeric(conf, raw, pstart);
      }
      const pname = raw.slice(pstart, end);
      let p = _eatWs(raw, end);
      if (raw.startsWith(".pragma", pstart) && (p !== pstart + 7 || raw[p] === "=")) {
        if (raw[p] === "=") p++;
        const pragma = _trimWs(raw.slice(_eatWs(raw, p)));
        const pval = pragma.indexOf(":");
        if (pval <= 0 || pval === pragma.length - 1)
          throw new ConfigError(`error in line ${eline}: invalid pragma (line ${eline})`);
        const key = _trimWs(pragma.slice(0, pval));
        const value = pragma.slice(_eatWs(pragma, pval + 1));
        if (key === "dollarid") conf.flagDollarid = _parsebool(value, eline);
        else if (key === "abspath") conf.flagAbspath = _parsebool(value, eline);
        else if (key === "includedir") conf.includedir = value;
        continue;
      }
      if (raw.startsWith(".include", pstart) && (p !== pstart + 8 || raw[p] === "=")) {
        if (raw[p] === "=") p = _eatWs(raw, p + 1);
        const include = _strCopy(config, conf, psection, _trimWs(raw.slice(p)), eline);
        const includeDir = env.OPENSSL_CONF_INCLUDE ?? conf.includedir;
        const includePath =
          includeDir != null && !include.startsWith("/") ? `${includeDir}/${include}` : include;
        if (conf.flagAbspath && !includePath.startsWith("/"))
          throw new ConfigError(`error in line ${eline}: relative path (line ${eline})`);
        if (biosk.some((b) => b.path === includePath)) continue;
        const file = await _processInclude(
          includePath,
          biosk.some((b) => b.next !== undefined),
        );
        if (file !== null && "text" in file)
          biosk.push({ lines: split(file.text), path: includePath, inDir: bio.inDir });
        else if (file !== null) biosk.push({ lines: [], path: null, inDir: true, next: file.next });
        continue;
      }
      if (raw[p] !== "=")
        throw new ConfigError(
          `error in line ${eline}: missing equal sign (HERE-->${raw.slice(p)}line ${eline})`,
        );
      const start = _eatWs(raw, p + 1);
      const value = _strCopy(config, conf, psection, _trimWs(raw.slice(start)), eline);
      if (!config._sections.has(psection))
        config._sections.set(psection, Object.create(null) as Record<string, string>);
      config._sections.get(psection)![pname] = value;
    }
    return config;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_config.c:185-201` */
  getValue(section: string, key: string): string | null {
    _stringValueCStr(section);
    _stringValueCStr(key);
    return _confGetString(this, section === "" ? "default" : section, key);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_config.c:224-244` */
  get(section: string): Record<string, string> {
    _stringValueCStr(section);
    return { ...this._sections.get(section) };
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_config.c:264` */
  get sections(): string[] {
    return [...this._sections.keys()];
  }
}

const ASN1_GENERATE_TAGS: Record<string, number> = {
  BOOL: 1,
  BOOLEAN: 1,
  INT: 2,
  INTEGER: 2,
  OCT: 4,
  OCTETSTRING: 4,
  NULL: 5,
  OID: 6,
  OBJECT: 6,
  UTF8: 12,
  UTF8STRING: 12,
  SEQ: 16,
  SEQUENCE: 16,
  SET: 17,
  PRINTABLE: 19,
  PRINTABLESTRING: 19,
  IA5: 22,
  IA5STRING: 22,
};

function _asn1Generate(str: string, config: Config | null): Uint8Array | null {
  const explicit: number[] = [];
  let implicit: number | null = null;
  let hex = false;
  for (;;) {
    const m = /^\s*([A-Za-z0-9]+)(?::([^,]*))?(?:,|$)/.exec(str);
    if (m === null || !/^(EXP|EXPLICIT|IMP|IMPLICIT|FORM|FORMAT)$/.test(m[1])) break;
    str = str.slice(m[0].length);
    if (m[1].startsWith("FORM")) {
      if (!/^(ASCII|HEX)$/.test(m[2])) return null;
      hex = m[2] === "HEX";
      continue;
    }
    const tag = /^(\d+)([UAPC]?)$/.exec(m[2] ?? "");
    if (tag === null || Number(tag[1]) > 30) return null;
    const bits = { U: 0x00, A: 0x40, P: 0xc0 }[tag[2]] ?? 0x80;
    if (m[1].startsWith("EXP")) {
      explicit.push(0x20 | (implicit ?? bits | Number(tag[1])));
      implicit = null;
    } else {
      implicit = bits | Number(tag[1]);
    }
  }
  const colon = str.indexOf(":");
  const type = (colon < 0 ? str : str.slice(0, colon)).trim();
  const value = colon < 0 ? "" : str.slice(colon + 1);
  const name = Object.hasOwn(ASN1_GENERATE_TAGS, type) ? type : type.toUpperCase();
  if (!Object.hasOwn(ASN1_GENERATE_TAGS, name)) return null;
  let tag = ASN1_GENERATE_TAGS[name];
  let contents: Uint8Array;
  switch (tag) {
    case 1:
      if (!/^(TRUE|true|Y|y|YES|yes|FALSE|false|N|n|NO|no)$/.test(value)) return null;
      contents = Uint8Array.of(/^[Tty]/i.test(value) ? 0xff : 0);
      break;
    case 2:
      if (!/^-?(0[xX][0-9a-fA-F]+|\d+)$/.test(value)) return null;
      contents = _derRead(
        new ASN1.Integer(value.startsWith("-") ? -BigInt(value.slice(1)) : BigInt(value)).toDer(),
        0,
      ).value;
      break;
    case 5:
      contents = new Uint8Array(0);
      break;
    case 6: {
      const oid = _txt2oid(value);
      if (oid === undefined) return null;
      contents = _derRead(_derOid(oid), 0).value;
      break;
    }
    case 16:
    case 17: {
      const section = value === "" ? {} : config?._sections.get(value);
      if (section === undefined) return null;
      const items: Uint8Array[] = [];
      for (const item of Object.values(section)) {
        const der = _asn1Generate(item, config);
        if (der === null) return null;
        items.push(der);
      }
      if (tag === 17) items.sort(_derCompare);
      contents = _concatBytes(...items);
      tag |= 0x20;
      break;
    }
    default:
      if (hex && !/^([0-9a-fA-F]{2})*$/.test(value)) return null;
      contents = hex ? _hex(value) : _utf8(value);
      if (tag === 12 && !hex) contents = _utf8(String.fromCharCode(...contents));
  }
  if (implicit !== null) tag = implicit | (tag & 0x20);
  return explicit.reduceRight((der, outer) => _der(outer, der), _der(tag, contents));
}

function _derCompare(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

const CRL_DP_GENERAL_NAME_TAGS: Record<string, number> = { email: 0x81, DNS: 0x82, URI: 0x86 };

/**
 * `OpenSSL::X509::ExtensionFactory` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509ext.c:219-329`),
 * for the `basicConstraints`, `keyUsage`, `extendedKeyUsage`, `subjectAltName`,
 * `crlDistributionPoints`, `subjectKeyIdentifier = hash` and `authorityKeyIdentifier = keyid`
 * config strings, and `ASN1:` and `DER:` ones for any extension.
 *
 * @noRailsEquivalent PERMANENT
 */
export class ExtensionFactory {
  /** @noRailsEquivalent PERMANENT */
  subjectCertificate: Certificate | null = null;
  /** @noRailsEquivalent PERMANENT */
  issuerCertificate: Certificate | null = null;
  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509ext.c:476` */
  config: Config | null = null;

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/x509.rb:17-25` */
  createExtension(oid: string, value: string, critical: boolean = false): Extension {
    const items = value.split(",").map((item) => item.trim());
    let der: Uint8Array;
    const generic = /^(ASN1|DER):(.*)$/s.exec(value);
    if (generic !== null) {
      const hex = generic[2].replace(/[:\s]/g, "");
      const generated =
        generic[1] === "ASN1"
          ? _asn1Generate(generic[2], this.config)
          : /^([0-9a-fA-F]{2})+$/.test(hex)
            ? _hex(hex)
            : null;
      if (generated === null) {
        throw new ExtensionError(
          `${oid} = ${critical ? "critical," : ""}${value}: extension value error (value=${generic[2]})`,
        );
      }
      return new Extension(oid, generated, critical);
    }
    switch (oid) {
      case "basicConstraints": {
        const pathlen = items.find((item) => /^pathlen:\d+$/.test(item));
        der = _der(
          0x30,
          ...(items.includes("CA:TRUE") ? [_der(0x01, Uint8Array.of(0xff))] : []),
          ...(pathlen === undefined ? [] : [_derInteger(BigInt(pathlen.slice(8)))]),
        );
        break;
      }
      case "extendedKeyUsage":
        der = _der(
          0x30,
          ...items.map((item) => {
            const usage = _txt2oid(item);
            if (usage !== undefined) return _derOid(usage);
            throw new ExtensionError(
              `extendedKeyUsage = ${critical ? "critical," : ""}${value}: invalid object identifier (value=${item})`,
            );
          }),
        );
        break;
      case "keyUsage": {
        let bits = 0;
        for (const item of items) bits |= 0x80 >> KEY_USAGE_BITS.indexOf(item);
        let unused = 0;
        while (unused < 7 && !(bits & (1 << unused))) unused++;
        der = _der(0x03, Uint8Array.of(unused, bits));
        break;
      }
      case "subjectAltName":
        der = _der(
          0x30,
          ...items.map((item) => {
            const [type, name] = item.split(":", 2) as [string, string];
            if (type === "IP") return _der(0x87, Uint8Array.from(name.split(".").map(Number)));
            if (type === "DNS") return _der(0x82, _utf8(name));
            throw new ArgumentError(`unsupported subjectAltName type: ${type}`);
          }),
        );
        break;
      case "subjectKeyIdentifier": {
        if (value !== "hash") throw new NotImplementedError(`unsupported ${oid}: ${value}`);
        const spki = ASN1.decode(this.subjectCertificate!.publicKey.publicToDer());
        const bits = (spki.value as ASN1Data[])[1].value as Uint8Array;
        der = _der(0x04, _hash("sha1", bits));
        break;
      }
      case "authorityKeyIdentifier": {
        if (!/^keyid(:always)?$/.test(value))
          throw new NotImplementedError(`unsupported ${oid}: ${value}`);
        const ski = this.issuerCertificate?.extensions.find(
          (ext) => ext.oid === "subjectKeyIdentifier",
        );
        if (this.issuerCertificate === null || (ski === undefined && value === "keyid:always"))
          throw new ExtensionError(
            `authorityKeyIdentifier = ${critical ? "critical," : ""}${value}: error in extension (name=authorityKeyIdentifier, value=${value})`,
          );
        const omit =
          ski === undefined ||
          (value === "keyid" && this.subjectCertificate === this.issuerCertificate);
        der = _der(0x30, ...(omit ? [] : [_der(0x80, _derRead(ski._value, 0).value)]));
        break;
      }
      case "crlDistributionPoints": {
        const error = new ExtensionError(
          `crlDistributionPoints = ${critical ? "critical," : ""}${value}: error in extension (name=crlDistributionPoints, value=${value})`,
        );
        const section = value.startsWith("@") ? this.config?._sections.get(value.slice(1)) : null;
        if (value.startsWith("@") && section == null) throw error;
        const nval: [string, string][] = section
          ? Object.entries(section)
          : items.map((item) => {
              const colon = item.indexOf(":");
              return [item.slice(0, colon).trim(), colon < 0 ? "" : item.slice(colon + 1).trim()];
            });
        if (nval.length === 0) throw error;
        der = _der(
          0x30,
          ...nval.map(([name, gen]) => {
            const type = name.split(".")[0];
            if (!Object.hasOwn(CRL_DP_GENERAL_NAME_TAGS, type) || gen === "") throw error;
            const tag = CRL_DP_GENERAL_NAME_TAGS[type];
            return _der(0x30, _der(0xa0, _der(0xa0, _der(tag, _utf8(gen)))));
          }),
        );
        break;
      }
      default:
        throw new NotImplementedError(`unsupported extension: ${oid}`);
    }
    return new Extension(oid, der, critical);
  }
}

/**
 * `OpenSSL::X509::Certificate` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:815`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class Certificate {
  private _version = 0;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _serial = 0n;
  private _subject: Name = new Name();
  private _issuer: Name = new Name();
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _publicKey: PKey | null = null;
  private _notBefore: Date | null = null;
  private _notAfter: Date | null = null;
  private _extensions: Extension[] = [];
  private _der: Uint8Array | null = null;
  private _modified = false;

  /**
   * `ossl_x509_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:115-141`):
   * DER, else PEM, or anything with a `to_der`, read for its `TBSCertificate`.
   */
  constructor(der: Uint8Array | string | { toDer(): Uint8Array } | null = null) {
    if (der === null) return;
    if (typeof der === "object" && "toDer" in der) der = der.toDer();
    try {
      this._load(_derOrPem(der, "CERTIFICATE"));
    } catch {
      throw new CertificateError("PEM_read_bio_X509");
    }
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:263-270`
   *
   * @noRailsEquivalent PERMANENT
   */
  get version(): number {
    return this._version;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:277-291`
   *
   * @noRailsEquivalent PERMANENT
   */
  set version(version: number) {
    if (version < 0) throw new CertificateError("version must be >= 0!");
    this._version = version;
    this._modified = true;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:351-362`
   *
   * @noRailsEquivalent PERMANENT
   */
  get subject(): Name {
    return this._subject;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:369-379`
   *
   * @noRailsEquivalent PERMANENT
   */
  set subject(subject: Name) {
    this._subject = subject;
    this._modified = true;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:386-397`
   *
   * @noRailsEquivalent PERMANENT
   */
  get issuer(): Name {
    return this._issuer;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:404-414`
   *
   * @noRailsEquivalent PERMANENT
   */
  set issuer(issuer: Name) {
    this._issuer = issuer;
    this._modified = true;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:499-510`
   *
   * @noRailsEquivalent PERMANENT
   */
  get publicKey(): PKey {
    if (this._publicKey === null) throw new CertificateError("decode error");
    return this._publicKey;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:517-528`
   *
   * @noRailsEquivalent PERMANENT
   */
  set publicKey(key: PKey | null) {
    this._publicKey = key;
    this._modified = true;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:421-432`
   *
   * @noRailsEquivalent PERMANENT
   */
  get notBefore(): Date | null {
    return this._notBefore;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:439-453`
   *
   * @noRailsEquivalent PERMANENT
   */
  set notBefore(time: Date | null) {
    this._notBefore = _toSeconds(time);
    this._modified = true;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:460-471`
   *
   * @noRailsEquivalent PERMANENT
   */
  get notAfter(): Date | null {
    return this._notAfter;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:478-492`
   *
   * @noRailsEquivalent PERMANENT
   */
  set notAfter(time: Date | null) {
    this._notAfter = _toSeconds(time);
    this._modified = true;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:607-626`
   *
   * @noRailsEquivalent PERMANENT
   */
  get extensions(): Extension[] {
    return this._extensions;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:633-655`
   *
   * @noRailsEquivalent PERMANENT
   */
  set extensions(extensions: Extension[]) {
    this._extensions = extensions;
    this._modified = true;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:298-305` */
  get serial(): BN {
    return new BN(this._serial);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:312-320`
   *
   * @noRailsEquivalent PERMANENT
   */
  set serial(num: BN | bigint | number) {
    this._serial = num instanceof BN ? num.toI() : BigInt(num);
    this._modified = true;
  }

  private _load(der: Uint8Array): void {
    const tbs = _derSeq(_derRead(_derSigned(der).tbs, 0).value);
    this._der = der;
    const offset = tbs[0].tag === 0xa0 ? 1 : 0;
    if (offset === 1) this.version = Number(_toInt(_derRead(tbs[0].value, 0).value));
    this._serial = _toInt(tbs[offset].value);
    this.issuer = new Name(tbs[offset + 2].raw.slice());
    const [notBefore, notAfter] = _derSeq(tbs[offset + 3].value);
    this.notBefore = _derToTime(notBefore);
    this.notAfter = _derToTime(notAfter);
    this.subject = new Name(tbs[offset + 4].raw.slice());
    try {
      this.publicKey = pkeyRead(tbs[offset + 5].raw.slice());
    } catch {
      this.publicKey = null;
    }
    const extensions = tbs.find((field) => field.tag === 0xa3);
    if (extensions !== undefined) this.extensions = _derToExtensions(extensions.value);
    this._modified = false;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:662-674`
   *
   * @noRailsEquivalent PERMANENT
   */
  addExtension(extension: Extension): Extension {
    this._extensions.push(extension);
    this._modified = true;
    return extension;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/x509.rb:69-71`
   *
   * @noRailsEquivalent PERMANENT
   */
  findExtension(oid: string): Extension | null {
    return this.extensions.find((e) => e.oid === oid) ?? null;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/lib/openssl/x509.rb:82-91`
   *
   * @noRailsEquivalent PERMANENT
   */
  subjectKeyIdentifier(): Uint8Array | null {
    const ext = this.findExtension("subjectKeyIdentifier");
    if (ext === null) return null;

    const skiAsn1 = ASN1.decode(ext.valueDer);
    if (ext.critical || skiAsn1.tagClass !== "UNIVERSAL" || skiAsn1.tag !== ASN1.OCTET_STRING) {
      throw new ASN1.ASN1Error("invalid extension");
    }

    return skiAsn1.value as Uint8Array;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:535-549`
   *
   * @noRailsEquivalent PERMANENT
   */
  sign(key: RSA | EC, digest: DigestArg): this {
    const algorithm = _signatureAlgorithm(key, digest);
    const tbs = this._tbs(algorithm);
    const signature = key.sign(_digestName(digest), tbs);
    this._der = _der(0x30, tbs, algorithm, _der(0x03, Uint8Array.of(0), signature));
    this._modified = false;
    return this;
  }

  private _tbs(algorithm: Uint8Array): Uint8Array {
    return _der(
      0x30,
      ...(this.version > 0 ? [_der(0xa0, _derInteger(this.version))] : []),
      _derInteger(this._serial),
      algorithm,
      this.issuer.toDer(),
      _der(0x30, _derTime(this.notBefore!), _derTime(this.notAfter!)),
      this.subject.toDer(),
      this.publicKey.publicToDer(),
      ...(this.extensions.length > 0
        ? [_der(0xa3, _der(0x30, ...this.extensions.map((e) => e.toDer())))]
        : []),
    );
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:559-576`
   *
   * @noRailsEquivalent PERMANENT
   */
  verify(key: PKey): boolean {
    return _verifySigned(this.toDer(), key, CertificateError);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:698-708`
   *
   * @noRailsEquivalent PERMANENT
   */
  equals(other: unknown): boolean {
    return other instanceof Certificate && _bytesEqual(this.toDer(), other.toDer());
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:168-185`
   *
   * @noRailsEquivalent PERMANENT
   */
  toDer(): Uint8Array {
    if (this._der === null) throw new CertificateError("illegal zero content");
    if (this._modified) {
      const [, algorithm, signature] = _derSeq(_derRead(this._der, 0).value);
      this._der = _der(0x30, this._tbs(algorithm.raw), algorithm.raw, signature.raw);
      this._modified = false;
    }
    return this._der;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_x509cert.c:192-209`
   *
   * @noRailsEquivalent PERMANENT
   */
  toPem(): string {
    return _pem("CERTIFICATE", this.toDer());
  }
}

/**
 * `OpenSSL::X509::Revoked` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509revoked.c:289-299`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class Revoked {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _serial = 0n;
  /** @noRailsEquivalent PERMANENT */
  time: Date | null = null;
  /** @noRailsEquivalent PERMANENT */
  extensions: Extension[] = [];

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509revoked.c:292` */
  get serial(): BN {
    return new BN(this._serial);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509revoked.c:293` */
  set serial(num: BN | bigint | number) {
    this._serial = num instanceof BN ? num.toI() : BigInt(num);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509revoked.c:298` */
  addExtension(extension: Extension): Extension {
    this.extensions.push(extension);
    return extension;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509revoked.c:299` */
  toDer(): Uint8Array {
    return _der(
      0x30,
      _derInteger(this._serial),
      _derTime(this.time!),
      ...(this.extensions.length > 0 ? [_der(0x30, ...this.extensions.map((e) => e.toDer()))] : []),
    );
  }
}

/**
 * `OpenSSL::X509::CRL` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509crl.c:518-544`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class CRL {
  /** @noRailsEquivalent PERMANENT */
  version = 0;
  /** @noRailsEquivalent PERMANENT */
  issuer: Name = new Name();
  /** @noRailsEquivalent PERMANENT */
  lastUpdate: Date | null = null;
  /** @noRailsEquivalent PERMANENT */
  nextUpdate: Date | null = null;
  /** @noRailsEquivalent PERMANENT */
  revoked: Revoked[] = [];
  /** @noRailsEquivalent PERMANENT */
  extensions: Extension[] = [];
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _der: Uint8Array | null = null;

  /** `ossl_x509crl_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_x509crl.c:93-118`). */
  constructor(der: Uint8Array | string | null = null) {
    if (der === null) return;
    try {
      this._load(_derOrPem(der, "X509 CRL"));
    } catch {
      throw new CRLError("PEM_read_bio_X509_CRL");
    }
  }

  private _load(der: Uint8Array): void {
    const tbs = _derSeq(_derRead(_derSigned(der).tbs, 0).value);
    this._der = der;
    let i = 0;
    if (tbs[i].tag === 0x02) this.version = Number(_toInt(tbs[i++].value));
    i++;
    this.issuer = new Name(tbs[i++].raw.slice());
    this.lastUpdate = _derToTime(tbs[i++]);
    if (tbs[i]?.tag === 0x17 || tbs[i]?.tag === 0x18) this.nextUpdate = _derToTime(tbs[i++]);
    if (tbs[i]?.tag === 0x30) {
      this.revoked = _derSeq(tbs[i++].value).map((entry) => {
        const [serial, time, extensions] = _derSeq(entry.value);
        const revoked = new Revoked();
        revoked._serial = _toInt(serial.value);
        revoked.time = _derToTime(time);
        if (extensions !== undefined) {
          revoked.extensions = _derToExtensions(extensions.raw);
        }
        return revoked;
      });
    }
    if (tbs[i]?.tag === 0xa0) this.extensions = _derToExtensions(tbs[i].value);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509crl.c:535` */
  addRevoked(revoked: Revoked): Revoked {
    this.revoked.push(revoked);
    return revoked;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509crl.c:544` */
  addExtension(extension: Extension): Extension {
    this.extensions.push(extension);
    return extension;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509crl.c:536` */
  sign(key: RSA | EC, digest: DigestArg): this {
    const algorithm = _signatureAlgorithm(key, digest);
    const tbs = _der(
      0x30,
      ...(this.version > 0 ? [_derInteger(this.version)] : []),
      algorithm,
      this.issuer.toDer(),
      _derTime(this.lastUpdate!),
      ...(this.nextUpdate !== null ? [_derTime(this.nextUpdate)] : []),
      ...(this.revoked.length > 0 ? [_der(0x30, ...this.revoked.map((r) => r.toDer()))] : []),
      ...(this.extensions.length > 0
        ? [_der(0xa0, _der(0x30, ...this.extensions.map((e) => e.toDer())))]
        : []),
    );
    this._der = _der(
      0x30,
      tbs,
      algorithm,
      _der(0x03, Uint8Array.of(0), key.sign(_digestName(digest), tbs)),
    );
    return this;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509crl.c:537` */
  verify(key: PKey): boolean {
    return _verifySigned(this._der!, key, CRLError);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509crl.c:538` */
  toDer(): Uint8Array {
    return this._der!;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/openssl/ossl_x509crl.c:539` */
  toPem(): string {
    return _pem("X509 CRL", this._der!);
  }
}

function _cstr(value: string | null): string | null {
  return value === null ? null : stringValueCStr(value);
}

function _pkcs8(pkey: RSA | EC): Uint8Array {
  if (!pkey.isPrivate()) throw new PKCS12Error("ASN1 lib");
  return pkey.privateToDer();
}

/**
 * `ossl_x509_ary2sk` (`vendor/ruby/v3.3.11/ext/openssl/ossl.c:23-49`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _x509Ary2sk(ary: unknown): Certificate[] {
  if (!Array.isArray(ary)) {
    throw new RbTypeError(`wrong argument type ${rbObjClassname(ary)} (expected Array)`);
  }
  for (const val of ary) {
    if (!(val instanceof Certificate)) {
      throw new OpenSSLError("object in array not of class ##type##");
    }
  }
  return ary as Certificate[];
}

function _checkPrivateKey(x: Certificate, pkey: RSA | EC): boolean {
  return x._publicKey !== null && _bytesEqual(x._publicKey.publicToDer(), pkey.publicToDer());
}

/**
 * `OpenSSL::PKCS12` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:261`): a private key and
 * the certificates that go with it, in one file under a password.
 *
 * @noRailsEquivalent PERMANENT
 */
export class PKCS12 {
  /** @noRailsEquivalent PERMANENT */
  static readonly PKCS12Error = PKCS12Error;

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:271`
   *
   * @noRailsEquivalent PERMANENT
   */
  key: RSA | EC | null = null;
  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:272`
   *
   * @noRailsEquivalent PERMANENT
   */
  certificate: Certificate | null = null;
  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:273`
   *
   * @noRailsEquivalent PERMANENT
   */
  caCerts: Certificate[] | null = null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _der: Uint8Array | null = null;

  /**
   * `ossl_pkcs12_s_create` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:102-160`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static create(
    pass: string | null,
    name: string | null,
    key: RSA | EC,
    cert: Certificate,
    ca: Certificate[] | null = null,
    keyPbe: string | null = null,
    certPbe: string | null = null,
    keyIter: number | null = null,
    macIter: number | null = null,
    keytype: number | null = null,
  ): PKCS12 {
    const passphrase = _cstr(pass);
    const friendlyname = _cstr(name);
    if (!(key instanceof RSA || key instanceof EC)) {
      throw new RbTypeError(
        `wrong argument type ${key == null ? "nil" : rbObjClassname(key)} (expected OpenSSL/EVP_PKEY)`,
      );
    }
    if (!(cert instanceof Certificate)) {
      throw new RbTypeError(
        `wrong argument type ${cert == null ? "nil" : rbObjClassname(cert)} (expected OpenSSL/X509)`,
      );
    }
    const nkey = _pbeFor(_cstr(keyPbe));
    if (nkey === undefined) throw new ArgumentError(`Unknown PBE algorithm ${keyPbe}`);
    const ncert = _pbeFor(_cstr(certPbe));
    if (ncert === undefined) throw new ArgumentError(`Unknown PBE algorithm ${certPbe}`);
    const kiter = keyIter === null ? 0 : _num2int(keyIter);
    const miter = macIter === null ? 0 : _num2int(macIter);
    const ktype = keytype === null ? 0 : _num2int(keytype);

    const x509s = ca === null ? [] : _x509Ary2sk(ca);
    if (!_checkPrivateKey(cert, key)) {
      throw new PKCS12Error(
        key instanceof RSA === cert._publicKey instanceof RSA
          ? "key values mismatch"
          : "key type mismatch",
      );
    }
    const obj = new PKCS12();
    obj._der = _pkcs12Create(
      passphrase,
      friendlyname,
      _pkcs8(key),
      cert.toDer(),
      x509s.map((x509) => x509.toDer()),
      nkey,
      ncert,
      kiter,
      miter,
      ktype,
    );
    obj.key = key;
    obj.certificate = cert;
    obj.caCerts = ca;
    return obj;
  }

  /**
   * `ossl_pkcs12_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:180-232`).
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(str?: Uint8Array | string, pass: string | null = null) {
    if (str === undefined) return;
    const passphrase = _cstr(pass);
    if (!(str instanceof Uint8Array)) _stringValueCStr(str);
    let key: RSA | EC | null = null;
    let certs: Certificate[];
    try {
      this._der = _d2iPkcs12(b(str));
      const contents = _pkcs12Parse(this._der, passphrase);
      if (contents.key !== null) key = pkeyRead(contents.key);
      certs = contents.certs.map((der) => new Certificate(der));
    } catch (e) {
      throw new PKCS12Error(
        `PKCS12_parse: ${e instanceof PKCS12Error ? e.message : "parse error"}`,
      );
    }
    const at = key === null ? -1 : certs.findIndex((x509) => _checkPrivateKey(x509, key));
    this.key = key;
    this.certificate = certs[at] ?? null;
    const caCerts = certs.filter((_, index) => index !== at);
    if (caCerts.length > 0) this.caCerts = caCerts;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:66-83`
   *
   * @noRailsEquivalent PERMANENT
   */
  initializeCopy(other: PKCS12): this {
    if (other._der === null) throw new PKCS12Error("ASN1_dup");
    this._der = other._der.slice();
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:234-252`
   *
   * @noRailsEquivalent PERMANENT
   */
  toDer(): Uint8Array {
    if (this._der === null) throw new PKCS12Error("illegal zero content");
    return this._der;
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl.c:1073
 */
function _opensslVersion(): string {
  const crypto = getCrypto();
  if (crypto.opensslVersion === undefined) {
    throw new NotImplementedError("the crypto adapter does not report its OpenSSL version");
  }
  return crypto.opensslVersion();
}

/**
 * `OpenSSL` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl.rb:16`), so a ported body
 * spells `OpenSSL::HMAC.digest` the way the Ruby does.
 *
 * @noRailsEquivalent PERMANENT — Ruby's openssl extension
 * (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl.rb:16`), which no Rails file defines.
 */
export const OpenSSL = {
  Cipher,
  Config,
  ConfigError,
  OpenSSLError,
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_ssl.c:2999-3000 */
  SSL: {
    VERIFY_NONE: 0,
    VERIFY_PEER: 1,
    OP_ALL,
    OP_DONT_INSERT_EMPTY_FRAGMENTS,
    OP_NO_COMPRESSION,
    SSLError,
    /** @internal */
    SSL_VERIFY_CODES,
    SSLContext,
    SSLSocket,
    Session,
    verifyCertificateIdentity,
    verifyHostname,
    verifyWildcard,
  },
  X509: {
    Store,
    StoreContext,
    StoreError,
    Name,
    Certificate,
    CertificateError,
    CRL,
    CRLError,
    ExtensionError,
    NameError,
    Revoked,
    Extension,
    ExtensionFactory,
    ...X509_VERIFY_RESULTS,
    ...X509_VERIFY_FLAGS,
  },
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl.c:1073 */
  get OPENSSL_VERSION(): string {
    return `OpenSSL ${_opensslVersion()}`;
  },
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl.c:1094 */
  get OPENSSL_VERSION_NUMBER(): number {
    const [major, minor, patch] = _opensslVersion()
      .split(".")
      .map((part) => parseInt(part, 10));
    return major * 0x10000000 + minor * 0x100000 + patch * 0x10;
  },
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/lib/openssl/version.rb:4 */
  VERSION: "3.2.2",
  /**
   * vendor/ruby/v3.3.11/ext/openssl/ossl.c:1079
   *
   * @noRailsEquivalent PERMANENT
   */
  get OPENSSL_LIBRARY_VERSION(): string {
    return `OpenSSL ${_opensslVersion()}`;
  },
  PKey: { PKey, RSA, RSAError, EC, PKeyError, ECError, read: pkeyRead, generateKey },
  PKCS12,
  BN,
  BNError,
  ASN1,
  KDF,
  HMAC,
  HMACError,
  fixedLengthSecureCompare,
  secureCompare,
  Random,
  Digest: {
    /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_digest.c:119 */
    new(type: string, data: string | Uint8Array | null = null): DigestInstance {
      getCrypto();
      const digest = new DigestInstance(type);
      try {
        digest.update("");
      } catch {
        throw new RuntimeError(`Unsupported digest algorithm (${type}).`);
      }
      if (data !== null) return digest.update(data);
      return digest;
    },
    /**
     * vendor/ruby/v3.3.11/ext/openssl/lib/openssl/digest.rb:25-27
     *
     * @noRailsEquivalent PERMANENT
     */
    digest(name: string, data: string | Uint8Array): Bytes {
      return OpenSSL.Digest.new(name).update(data).digest();
    },
    /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_digest.c:400 */
    MD5: new DigestClass("md5", "OpenSSL::Digest::MD5"),
    /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_digest.c:400 */
    SHA1: new DigestClass("sha1", "OpenSSL::Digest::SHA1"),
    /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_digest.c:400 */
    SHA256: new DigestClass("sha256", "OpenSSL::Digest::SHA256"),
    /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_digest.c:400 */
    SHA384: new DigestClass("sha384", "OpenSSL::Digest::SHA384"),
    /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_digest.c:400 */
    SHA512: new DigestClass("sha512", "OpenSSL::Digest::SHA512"),
  },
};

constSet(TopLevel, "OpenSSL", OpenSSL);
constSet(OpenSSL, "PKey", OpenSSL.PKey);
constSet(OpenSSL.PKey, "PKey", PKey);
constSet(OpenSSL.PKey, "RSA", RSA);
constSet(OpenSSL.PKey, "EC", EC);
