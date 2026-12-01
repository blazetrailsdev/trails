import { getCrypto } from "./crypto-adapter.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { ASN1, type ASN1Data } from "./openssl-asn1.js";
import { BN } from "./openssl-bn.js";
import { rbObjClassname } from "./object.js";
import { TypeError } from "./type-error.js";
import { DigestInstance } from "./digest.js";
import {
  PKeyError,
  _fixed,
  _pem,
  _toInt,
  _unpem,
  pkeyRead as ecPkeyRead,
  type EC,
} from "./openssl-pkey-ec.js";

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
export class RSA {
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
   * generates a key, a PEM String or a binary String (`Uint8Array`) of DER reads one.
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(arg: number | string | Uint8Array | null = null, exp: number = 0x10001) {
    if (arg === null) return;
    if (typeof arg === "number") return RSA.generate(arg, exp);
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
  sign(digest: DigestArg, data: string | Uint8Array): Uint8Array {
    if (!this.isPrivate()) throw new RSAError("Private RSA key needed!");
    return this._private(this._emsaPkcs1(_digestName(digest), data));
  }

  /**
   * `PKey#verify` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1194`), PKCS #1 v1.5.
   *
   * @noRailsEquivalent PERMANENT
   */
  verify(digest: DigestArg, signature: string | Uint8Array, data: string | Uint8Array): boolean {
    const name = _digestName(digest);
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
  publicToDer(): Uint8Array {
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
    throw new TypeError(`no implicit conversion of ${rbObjClassname(value)} into Integer`);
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
 * (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:230`), for RSA and EC keys.
 *
 * @noRailsEquivalent PERMANENT
 */
export function pkeyRead<K extends RSA | EC = RSA | EC>(data: string | Uint8Array): K {
  try {
    return new RSA(data) as K;
  } catch (e) {
    if (!(e instanceof RSAError)) throw e;
  }
  return ecPkeyRead(data) as K;
}
