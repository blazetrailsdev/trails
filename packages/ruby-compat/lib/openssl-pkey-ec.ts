import { getCrypto, type EcdhAdapter } from "./crypto-adapter.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { ASN1, ASN1Data, ObjectId, type BitString, type OctetString } from "./openssl-asn1.js";
import { BN } from "./openssl-bn.js";
import { DigestInstance } from "./digest.js";
import { OpenSSLError } from "./openssl-error.js";
import { PKey, PKeyError, _hostVerify, _pem, _unpem } from "./openssl-pkey.js";

/**
 * `OpenSSL::PKey::ECError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1581`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class ECError extends PKeyError {}

/**
 * `OpenSSL::PKey::EC::Point::Error` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1602`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class PointError extends OpenSSLError {}

interface Curve {
  name: string;
  p: bigint;
  a: bigint;
  b: bigint;
  n: bigint;
  gx: bigint;
  gy: bigint;
  bytes: number;
  bits: number;
  binary?: true;
}

const CURVES: Record<string, Curve> = {
  prime256v1: {
    name: "prime256v1",
    p: 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn,
    a: 0xffffffff00000001000000000000000000000000fffffffffffffffffffffffcn,
    b: 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn,
    n: 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n,
    gx: 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n,
    gy: 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n,
    bytes: 32,
    bits: 256,
  },
  secp384r1: {
    name: "secp384r1",
    p: 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffeffffffff0000000000000000ffffffffn,
    a: 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffeffffffff0000000000000000fffffffcn,
    b: 0xb3312fa7e23ee7e4988e056be3f82d19181d9c6efe8141120314088f5013875ac656398d8a2ed19d2a85c8edd3ec2aefn,
    n: 0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973n,
    gx: 0xaa87ca22be8b05378eb1c71ef320ad746e1d3b628ba79b9859f741e082542a385502f25dbf55296c3a545e3872760ab7n,
    gy: 0x3617de4a96262c6f5d9e98bf9292dc29f8f41dbd289a147ce9da3113b5f0b8c00a60b1ce1d7e819d7a431d7c90ea0e5fn,
    bytes: 48,
    bits: 384,
  },
  secp521r1: {
    name: "secp521r1",
    p: (1n << 521n) - 1n,
    a: (1n << 521n) - 4n,
    b: 0x51953eb9618e1c9a1f929a21a0b68540eea2da725b99b315f3b8b489918ef109e156193951ec7e937b1652c0bd3bb1bf073573df883d2c34f1ef451fd46b503f00n,
    n: 0x1fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffa51868783bf2f966b7fcc0148f709a5d03bb5c9b8899c47aebb6fb71e91386409n,
    gx: 0xc6858e06b70404e9cd9e3ecb662395b4429c648139053fb521f828af606b4d3dbaa14b5e77efe75928fe1dc127a2ffa8de3348b3c1856a429bf97e7e31c2e5bd66n,
    gy: 0x11839296a789a3bc0045c8a5fb42c7d1bd998f54449579b446817afbd17273e662c97ee72995ef42640c550b9013fad0761353c7086a272c24088be94769fd16650n,
    bytes: 66,
    bits: 521,
  },
  secp256k1: {
    name: "secp256k1",
    p: 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn,
    a: 0n,
    b: 7n,
    n: 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n,
    gx: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
    gy: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n,
    bytes: 32,
    bits: 256,
  },
  prime239v2: {
    name: "prime239v2",
    p: 0x7fffffffffffffffffffffff7fffffffffff8000000000007fffffffffffn,
    a: 0x7fffffffffffffffffffffff7fffffffffff8000000000007ffffffffffcn,
    b: 0x617fab6832576cbbfed50d99f0249c3fee58b94ba0038c7ae84c8c832f2cn,
    n: 0x7fffffffffffffffffffffff800000cfa7e8594377d414c03821bc582063n,
    gx: 0x38af09d98727705120c921bb5e9e26296a3cdcf2f35757a0eafd87b830e7n,
    gy: 0x5b0125e4dbea0ec7206da0fc01d9b081329fb555de6ef460237dff8be4ban,
    bytes: 30,
    bits: 239,
  },
  sect571r1: {
    name: "sect571r1",
    binary: true,
    p: (1n << 571n) | (1n << 10n) | (1n << 5n) | (1n << 2n) | 1n,
    a: 1n,
    b: 0x2f40e7e2221f295de297117b7f3d62f5c6a97ffcb8ceff1cd6ba8ce4a9a18ad84ffabbd8efa59332be7ad6756a66e294afd185a78ff12aa520e4de739baca0c7ffeff7f2955727an,
    n: 0x3ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe661ce18ff55987308059b186823851ec7dd9ca1161de93d5174d66e8382e9bb2fe84e47n,
    gx: 0x303001d34b856296c16c0d40d3cd7750a93d1d2955fa80aa5f40fc8db7b2abdbde53950f4c0d293cdd711a35b67fb1499ae60038614f1394abfa3b4c850d927e1e7769c8eec2d19n,
    gy: 0x37bf27342da639b6dccfffeb73d69d78c6c27a6009cbbca1980f8533921e8a684423e43bab08a576291af8f461bb2a8b3531d2f0485c19b16e2f1516e23dd3c1a4827af1b8ac15bn,
    bytes: 72,
    bits: 571,
  },
};
const ALIASES: Record<string, string> = { secp256r1: "prime256v1", "P-256": "prime256v1" };

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:625
 */
function _curveFor(name: string): Curve {
  const canonical = Object.hasOwn(ALIASES, name) ? ALIASES[name] : name;
  if (!Object.hasOwn(CURVES, canonical)) throw new ECError(`unknown curve name (${name})`);
  return CURVES[canonical];
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1495
 */
function _mod(a: bigint, m: bigint): bigint {
  const r = a % m;
  return r < 0n ? r + m : r;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1456
 */
function _inv(a: bigint, m: bigint): bigint {
  let [oldR, r] = [_mod(a, m), m];
  let [oldS, s] = [1n, 0n];
  while (r !== 0n) {
    const q = oldR / r;
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
  }
  return _mod(oldS, m);
}

/**
 * GF(2^m) product modulo the reduction polynomial `f`.
 *
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1456
 */
function _gfMul(a: bigint, b: bigint, f: bigint): bigint {
  const m = BigInt(f.toString(2).length - 1);
  let r = 0n;
  while (b > 0n) {
    if (b & 1n) r ^= a;
    b >>= 1n;
    a <<= 1n;
    if ((a >> m) & 1n) a ^= f;
  }
  return r;
}

/**
 * GF(2^m) inverse by the polynomial extended Euclidean algorithm.
 *
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1456
 */
function _gfInv(a: bigint, f: bigint): bigint {
  let [u, v] = [a, f];
  let [g1, g2] = [1n, 0n];
  while (u !== 1n) {
    let j = u.toString(2).length - v.toString(2).length;
    if (j < 0) {
      [u, v] = [v, u];
      [g1, g2] = [g2, g1];
      j = -j;
    }
    u ^= v << BigInt(j);
    g1 ^= g2 << BigInt(j);
  }
  return g1;
}

type Affine = { x: bigint; y: bigint } | null;

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1456
 */
function _add(c: Curve, P: Affine, Q: Affine): Affine {
  if (P === null) return Q;
  if (Q === null) return P;
  if (c.binary) {
    const f = c.p;
    if (P.x === Q.x && (P.y ^ Q.y) === P.x) return null;
    let lambda: bigint;
    let x: bigint;
    if (P.x === Q.x && P.y === Q.y) {
      lambda = P.x ^ _gfMul(P.y, _gfInv(P.x, f), f);
      x = _gfMul(lambda, lambda, f) ^ lambda ^ c.a;
    } else {
      lambda = _gfMul(P.y ^ Q.y, _gfInv(P.x ^ Q.x, f), f);
      x = _gfMul(lambda, lambda, f) ^ lambda ^ P.x ^ Q.x ^ c.a;
    }
    return { x, y: _gfMul(lambda, P.x ^ x, f) ^ x ^ P.y };
  }
  if (P.x === Q.x && _mod(P.y + Q.y, c.p) === 0n) return null;
  const l =
    P.x === Q.x && P.y === Q.y
      ? _mod((3n * P.x * P.x + c.a) * _inv(2n * P.y, c.p), c.p)
      : _mod((Q.y - P.y) * _inv(Q.x - P.x, c.p), c.p);
  const x = _mod(l * l - P.x - Q.x, c.p);
  return { x, y: _mod(l * (P.x - x) - P.y, c.p) };
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1495
 */
function _mul(c: Curve, k: bigint, P: Affine): Affine {
  let R: Affine = null;
  let A = P;
  while (k > 0n) {
    if (k & 1n) R = _add(c, R, A);
    A = _add(c, A, A);
    k >>= 1n;
  }
  return R;
}

/**
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1212
 */
export function _toInt(bytes: Uint8Array): bigint {
  return new BN(bytes, 2).toI();
}

/**
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1427
 */
export function _fixed(n: bigint, len: number): Uint8Array {
  const raw = new BN(n).toS(2);
  const out = new Uint8Array(len);
  out.set(raw, len - raw.length);
  return out;
}

/**
 * @internal
 * vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1338-1353
 *
 * @noRailsEquivalent PERMANENT
 */
function _isOnCurve(c: Curve, P: { x: bigint; y: bigint }): boolean {
  return c.binary
    ? (_gfMul(P.y, P.y ^ P.x, c.p) ^ _gfMul(_gfMul(P.x, P.x, c.p), P.x ^ c.a, c.p) ^ c.b) === 0n
    : _mod(P.y * P.y - (P.x * P.x * P.x + c.a * P.x + c.b), c.p) === 0n;
}

/**
 * @internal
 * vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1194
 *
 * @noRailsEquivalent PERMANENT
 */
function _isEcdsaSigValue(sig: Uint8Array): boolean {
  try {
    const seq = ASN1.decode(sig);
    const ints = seq.value as ASN1Data[];
    if (!(seq instanceof ASN1.Sequence) || seq.indefiniteLength || ints.length !== 2) return false;
    if (!ints.every((i) => i instanceof ASN1.Integer && (i.value as BN).toI() >= 0n)) return false;
    const der = seq.toDer();
    return der.length === sig.length && der.every((byte, i) => byte === sig[i]);
  } catch {
    return false;
  }
}

/**
 * @internal
 * vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1090
 *
 * @noRailsEquivalent PERMANENT
 */
function _digestName(digest: string | { algorithm: string } | null): string {
  return digest === null ? "sha256" : typeof digest === "string" ? digest : digest.algorithm;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1212
 */
function _decodePoint(c: Curve, bytes: Uint8Array): Affine {
  if (bytes.length === 1 && bytes[0] === 0) return null;
  if (bytes[0] !== 4 || bytes.length !== 1 + 2 * c.bytes) {
    throw new PointError("EC_POINT_oct2point: invalid encoding");
  }
  const P = { x: _toInt(bytes.subarray(1, 1 + c.bytes)), y: _toInt(bytes.subarray(1 + c.bytes)) };
  if (c.binary && (P.x >> BigInt(c.bits) !== 0n || P.y >> BigInt(c.bits) !== 0n)) {
    throw new PointError("EC_POINT_oct2point: invalid encoding");
  }
  if (!_isOnCurve(c, P)) {
    throw new PointError("EC_POINT_oct2point: point is not on curve");
  }
  return P;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1427
 */
function _encodePoint(c: Curve, P: Affine): Uint8Array {
  if (P === null) return Uint8Array.of(0);
  const out = new Uint8Array(1 + 2 * c.bytes);
  out[0] = 4;
  out.set(_fixed(P.x, c.bytes), 1);
  out.set(_fixed(P.y, c.bytes), 1 + c.bytes);
  return out;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1488
 */
function _ecdh(curve: string): EcdhAdapter {
  const crypto = getCrypto();
  if (crypto.createECDH === undefined) {
    throw new NotImplementedError("the crypto adapter has no ECDH");
  }
  return crypto.createECDH(curve);
}

/**
 * `OpenSSL::PKey::EC::Group` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:625`),
 * for named curves.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Group {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _curve: Curve;

  /** @noRailsEquivalent PERMANENT */
  constructor(arg: string | Group | Uint8Array) {
    if (arg instanceof Group) this._curve = arg._curve;
    else if (arg instanceof Uint8Array) this._curve = _curveFor(String(ASN1.decode(arg).value));
    else this._curve = _curveFor(arg);
  }

  /**
   * `ossl_ec_group_get_curve_name` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:851`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get curveName(): string {
    return this._curve.name;
  }

  /**
   * `ossl_ec_group_get_degree` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1069`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get degree(): number {
    return this._curve.bits;
  }

  /**
   * `ossl_ec_group_get_order` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:801`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get order(): BN {
    return new BN(this._curve.n);
  }

  /** @noRailsEquivalent PERMANENT */
  equals(other: unknown): boolean {
    return other instanceof Group && other._curve === this._curve;
  }

  /** @noRailsEquivalent PERMANENT */
  toDer(): Uint8Array {
    return new ObjectId(this.curveName).toDer();
  }
}

/**
 * `OpenSSL::PKey::EC::Point` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1212`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class Point {
  /** @noRailsEquivalent PERMANENT */
  readonly group: Group;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _point: Affine;

  /**
   * `vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1602`
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly Error = PointError;

  /**
   * `ossl_ec_point_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1212`).
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(...args: [group: Group, encoded: BN | Uint8Array] | [point: Point]) {
    if (args.length === 1) {
      this.group = args[0].group;
      this._point = args[0]._point;
      return;
    }
    const [group, encoded] = args;
    this.group = group;
    const bytes = encoded instanceof BN ? encoded.toS(2) : encoded;
    this._point = _decodePoint(group._curve, bytes);
  }

  /**
   * `ossl_ec_point_to_octet_string` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:1427`).
   *
   * @noRailsEquivalent PERMANENT
   */
  toOctetString(_conversionForm: "uncompressed" = "uncompressed"): Uint8Array {
    return _encodePoint(this.group._curve, this._point);
  }

  /**
   * `EC::Point#to_bn` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/pkey.rb:307`).
   *
   * @noRailsEquivalent PERMANENT
   */
  toBn(conversionForm: "uncompressed" = "uncompressed"): BN {
    return new BN(this.toOctetString(conversionForm), 2);
  }

  /** @noRailsEquivalent PERMANENT */
  equals(other: unknown): boolean {
    return (
      other instanceof Point &&
      this.group.equals(other.group) &&
      this._point?.x === other._point?.x &&
      this._point?.y === other._point?.y
    );
  }
}

/**
 * `OpenSSL::PKey::EC` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:139`).
 * Key agreement goes through the host's ECDH, and `sign` and `verify` through its
 * ECDSA where it has one. ECDSA over a digest is computed here, as Node's
 * `crypto.sign` always hashes its input.
 *
 * @noRailsEquivalent PERMANENT
 */
export class EC extends PKey {
  static readonly Group = Group;
  static readonly Point = Point;

  /** @noRailsEquivalent PERMANENT */
  group: Group;
  private _privateKey: BN | null = null;
  private _publicKey: Point | null = null;

  /**
   * `ossl_ec_key_s_generate` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:105`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static generate(arg: string | Group): EC {
    /** @noRailsEquivalent PERMANENT */
    const group = new Group(arg);
    const e = _ecdh(group.curveName);
    const pub = e.generateKeys();
    const key = new EC(group);
    key._privateKey = new BN(e.getPrivateKey(), 2);
    key._publicKey = new Point(group, pub);
    return key;
  }

  /**
   * `ossl_ec_key_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:139`).
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(arg: string | Uint8Array | Group | EC) {
    super();
    if (arg instanceof EC) {
      this.group = arg.group;
      this._privateKey = arg._privateKey;
      this._publicKey = arg._publicKey;
    } else if (arg instanceof Group) {
      this.group = arg;
    } else if (typeof arg === "string" && !arg.includes("-----BEGIN")) {
      this.group = new Group(arg);
    } else {
      const parsed = typeof arg === "string" ? _unpem(arg) : { label: "", der: arg };
      if (parsed === null) throw new ECError("invalid curve name");
      const loaded = EC._fromDer(parsed.der);
      this.group = loaded.group;
      this._privateKey = loaded._privateKey;
      this._publicKey = loaded._publicKey;
    }
  }

  /** @internal */
  protected static _fromDer(der: Uint8Array, curve = "prime256v1"): EC {
    let node: ASN1Data;
    try {
      node = ASN1.decode(der);
    } catch {
      throw new ECError("invalid curve name");
    }
    const items = node.value as ASN1Data[];
    if (!Array.isArray(items)) throw new ECError("invalid curve name");
    if (items[0] instanceof ASN1.Integer && items[1] instanceof ASN1.OctetString) {
      const params = items.find((i) => i.tagClass === "CONTEXT_SPECIFIC" && i.tag === 0);
      const pub = items.find((i) => i.tagClass === "CONTEXT_SPECIFIC" && i.tag === 1);
      const oid = (params?.value as ASN1Data[] | undefined)?.[0] as ObjectId | undefined;
      const key = new EC(new Group(String(oid?.value ?? curve)));
      key._privateKey = new BN(items[1].value as Uint8Array, 2);
      const bits = (pub?.value as ASN1Data[] | undefined)?.[0] as BitString | undefined;
      key._publicKey = bits
        ? new Point(key.group, bits.value as Uint8Array)
        : key._derivePublicKey();
      return key;
    }
    if (items[0] instanceof ASN1.Integer && items[1] instanceof ASN1.Sequence) {
      const alg = EC._checkAlgorithm(items[1]);
      return EC._fromSec1Wrapped(
        String(alg[1].value),
        (items[2] as OctetString).value as Uint8Array,
      );
    }
    if (items[0] instanceof ASN1.Sequence && items[1] instanceof ASN1.BitString) {
      const alg = EC._checkAlgorithm(items[0]);
      const key = new EC(new Group(String(alg[1].value)));
      key._publicKey = new Point(key.group, items[1].value as Uint8Array);
      return key;
    }
    throw new ECError("invalid curve name");
  }

  private static _checkAlgorithm(algorithm: ASN1Data): ObjectId[] {
    const alg = algorithm.value as ObjectId[];
    if (alg[0]?.value !== "id-ecPublicKey" || !(alg[1] instanceof ObjectId)) {
      throw new ECError("invalid curve name");
    }
    return alg;
  }

  private static _fromSec1Wrapped(curve: string, sec1: Uint8Array): EC {
    const key = EC._fromDer(sec1, curve);
    if (key.group.curveName !== new Group(curve).curveName) throw new ECError("invalid curve name");
    return key;
  }

  private _derivePublicKey(): Point {
    const c = this.group._curve;
    return new Point(
      this.group,
      _encodePoint(c, _mul(c, this._privateKey!.toI(), { x: c.gx, y: c.gy })),
    );
  }

  /**
   * `ossl_ec_key_get_private_key` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:273`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get privateKey(): BN | null {
    return this._privateKey;
  }

  /**
   * `ossl_ec_key_set_private_key` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:291`).
   *
   * @noRailsEquivalent PERMANENT
   */
  set privateKey(privateKey: BN | null) {
    this._privateKey = privateKey;
  }

  /**
   * `ossl_ec_key_get_public_key` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:324`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get publicKey(): Point | null {
    return this._publicKey;
  }

  /**
   * `ossl_ec_key_set_public_key` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:342`).
   *
   * @noRailsEquivalent PERMANENT
   */
  set publicKey(publicKey: Point | null) {
    this._publicKey = publicKey;
  }

  /**
   * `ossl_ec_key_is_public` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:376`).
   *
   * @noRailsEquivalent PERMANENT
   */
  isPublic(): boolean {
    return this._publicKey !== null;
  }

  /**
   * `ossl_ec_key_is_private` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:392`).
   *
   * @noRailsEquivalent PERMANENT
   */
  isPrivate(): boolean {
    return this._privateKey !== null;
  }

  /**
   * `EC#dh_compute_key` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/pkey.rb:284`).
   *
   * @noRailsEquivalent PERMANENT
   */
  dhComputeKey(pubkey: Point): Uint8Array {
    if (!this._privateKey) throw new ECError("private key needed");
    const e = _ecdh(this.group.curveName);
    e.setPrivateKey(_fixed(this._privateKey.toI(), this.group._curve.bytes));
    return new Uint8Array(e.computeSecret(pubkey.toOctetString("uncompressed")));
  }

  /**
   * `EC#dsa_sign_asn1` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/pkey.rb:259`).
   *
   * @noRailsEquivalent PERMANENT
   */
  dsaSignAsn1(data: Uint8Array): Uint8Array {
    if (!this._privateKey) throw new ECError("Private EC key needed!");
    const c = this.group._curve;
    const z = this._digestInt(data);
    const d = this._privateKey.toI();
    for (;;) {
      const k = _mod(_toInt(getCrypto().randomBytes(c.bytes + 8)), c.n - 1n) + 1n;
      const R = _mul(c, k, { x: c.gx, y: c.gy })!;
      const r = _mod(R.x, c.n);
      if (r === 0n) continue;
      const s = _mod(_inv(k, c.n) * (z + r * d), c.n);
      if (s === 0n) continue;
      return new ASN1.Sequence([new ASN1.Integer(new BN(r)), new ASN1.Integer(new BN(s))]).toDer();
    }
  }

  /**
   * `EC#dsa_verify_asn1` (`vendor/ruby/v3.3.11/ext/openssl/lib/openssl/pkey.rb:270`).
   *
   * @noRailsEquivalent PERMANENT
   */
  dsaVerifyAsn1(data: Uint8Array, sig: Uint8Array): boolean {
    const c = this.group._curve;
    let r: bigint;
    let s: bigint;
    try {
      const seq = ASN1.decode(sig).value as InstanceType<typeof ASN1.Integer>[];
      r = (seq[0].value as BN).toI();
      s = (seq[1].value as BN).toI();
    } catch {
      throw new ECError("invalid signature");
    }
    if (r <= 0n || r >= c.n || s <= 0n || s >= c.n) return false;
    const w = _inv(s, c.n);
    const z = this._digestInt(data);
    const X = _add(
      c,
      _mul(c, _mod(z * w, c.n), { x: c.gx, y: c.gy }),
      _mul(c, _mod(r * w, c.n), this._publicKey!._point),
    );
    return X !== null && _mod(X.x, c.n) === r;
  }

  /**
   * `PKey#sign` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1090`).
   *
   * @noRailsEquivalent PERMANENT
   */
  override sign(
    digest: string | { algorithm: string } | null,
    data: Uint8Array | string,
  ): Uint8Array {
    if (!this._privateKey) throw new ECError("Private EC key needed!");
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const name = _digestName(digest);
    const crypto = getCrypto();
    if (crypto.sign !== undefined && this._publicKey !== null) {
      return new Uint8Array(crypto.sign(name, bytes, this.toPem()));
    }
    return this.dsaSignAsn1(new DigestInstance(name).update(bytes).digest());
  }

  /**
   * `PKey#verify` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:1194`). OpenSSL
   * answers an error, and not a mismatch, for a signature that is not the DER of
   * an `ECDSA-Sig-Value`.
   *
   * @noRailsEquivalent PERMANENT
   */
  override verify(
    digest: string | { algorithm: string } | null,
    signature: Uint8Array | string,
    data: Uint8Array | string,
  ): boolean {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const sig = typeof signature === "string" ? new TextEncoder().encode(signature) : signature;
    const name = _digestName(digest);
    if (sig.length === 0) return false;
    if (!_isEcdsaSigValue(sig)) throw new PKeyError("EVP_DigestVerify");
    return (
      _hostVerify(name, this, sig, bytes) ??
      this.dsaVerifyAsn1(new DigestInstance(name).update(bytes).digest(), sig)
    );
  }

  /**
   * `ossl_ec_key_check_key` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:537-573`).
   *
   * @noRailsEquivalent PERMANENT
   */
  checkKey(): true {
    const c = this.group._curve;
    const pub = this._publicKey;
    if (pub === null) throw new ECError("EVP_PKEY_public_check: passed a null parameter");
    const Q = pub._point;
    if (!pub.group.equals(this.group) || Q === null || !_isOnCurve(c, Q)) {
      throw new ECError("EVP_PKEY_public_check: point is not on curve");
    }
    if (_mul(c, c.n, Q) !== null) throw new ECError("EVP_PKEY_public_check: invalid public key");
    if (this._privateKey !== null) {
      const d = this._privateKey.toI();
      if (d < 1n || d >= c.n || !this._derivePublicKey().equals(pub)) {
        throw new ECError("EVP_PKEY_check: invalid private key");
      }
    }
    return true;
  }

  private _digestInt(data: Uint8Array): bigint {
    const c = this.group._curve;
    let z = _toInt(data);
    const excess = data.length * 8 - c.bytes * 8;
    if (excess > 0) z >>= BigInt(excess);
    return z;
  }

  /**
   * `ossl_ec_key_export` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey_ec.c:460`), traditional SEC1.
   *
   * @noRailsEquivalent PERMANENT
   */
  toDer(): Uint8Array {
    if (!this._privateKey) return this.publicToDer();
    const items: ASN1Data[] = [
      new ASN1.Integer(1),
      new ASN1.OctetString(_fixed(this._privateKey.toI(), this.group._curve.bytes)),
      new ASN1.ObjectId(this.group.curveName, 0, "EXPLICIT"),
    ];
    if (this._publicKey) {
      items.push(new ASN1.BitString(this._publicKey.toOctetString("uncompressed"), 1, "EXPLICIT"));
    }
    return new ASN1.Sequence(items).toDer();
  }

  /** @noRailsEquivalent PERMANENT */
  toPem(): string {
    return this._privateKey ? _pem("EC PRIVATE KEY", this.toDer()) : this.publicToPem();
  }

  /** @noRailsEquivalent PERMANENT */
  override get oid(): string {
    return "id-ecPublicKey";
  }

  /** @noRailsEquivalent PERMANENT */
  override privateToDer(): Uint8Array {
    if (!this._privateKey) throw new PKeyError("i2d_PKCS8PrivateKey_bio");
    const items = (ASN1.decode(this.toDer()).value as ASN1Data[]).filter(
      (item) => item.tagClass === "UNIVERSAL" || item.tag !== 0,
    );
    return new ASN1.Sequence([
      new ASN1.Integer(0),
      (ASN1.decode(this.publicToDer()).value as ASN1Data[])[0],
      new ASN1.OctetString(new ASN1.Sequence(items).toDer()),
    ]).toDer();
  }

  /** @noRailsEquivalent PERMANENT */
  override publicToDer(): Uint8Array {
    return new ASN1.Sequence([
      new ASN1.Sequence([
        new ASN1.ObjectId("id-ecPublicKey"),
        new ASN1.ObjectId(this.group.curveName),
      ]),
      new ASN1.BitString(this._publicKey!.toOctetString("uncompressed")),
    ]).toDer();
  }
}

/**
 * `ossl_pkey_new_from_data`, Ruby's `OpenSSL::PKey.read` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkey.c:230`), for EC keys.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function pkeyRead(data: string | Uint8Array): EC {
  try {
    return new EC(
      data instanceof Uint8Array
        ? data
        : data.includes("-----BEGIN")
          ? data
          : new TextEncoder().encode(data),
    );
  } catch (e) {
    if (e instanceof ECError || e instanceof PointError) {
      throw new PKeyError("Could not parse PKey");
    }
    throw e;
  }
}
