import { BN } from "./openssl-bn.js";
import { OpenSSLError } from "./openssl-error.js";

/**
 * `OpenSSL::ASN1::ASN1Error` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1548`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class ASN1Error extends OpenSSLError {}

type TagClass = "UNIVERSAL" | "CONTEXT_SPECIFIC" | "APPLICATION" | "PRIVATE";
type Tagging = "EXPLICIT" | "IMPLICIT" | null;

const TAG_CLASS_BITS: Record<TagClass, number> = {
  UNIVERSAL: 0x00,
  APPLICATION: 0x40,
  CONTEXT_SPECIFIC: 0x80,
  PRIVATE: 0xc0,
};

const OIDS: Record<string, string> = {
  prime256v1: "1.2.840.10045.3.1.7",
  secp384r1: "1.3.132.0.34",
  secp521r1: "1.3.132.0.35",
  sect571r1: "1.3.132.0.39",
  secp256k1: "1.3.132.0.10",
  prime239v2: "1.2.840.10045.3.1.5",
  "id-ecPublicKey": "1.2.840.10045.2.1",
};

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:729
 */
function _concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:729
 */
function _encodeLength(n: number): Uint8Array {
  if (n < 0x80) return Uint8Array.of(n);
  const bytes: number[] = [];
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n = Math.floor(n / 256);
  }
  return Uint8Array.of(0x80 | bytes.length, ...bytes);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:729
 */
function _tlv(identifier: number, content: Uint8Array): Uint8Array {
  return _concat([Uint8Array.of(identifier), _encodeLength(content.length), content]);
}

/**
 * `vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:671`
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _indefinite(identifier: number, content: Uint8Array): Uint8Array {
  return _concat([Uint8Array.of(identifier, 0x80), content, Uint8Array.of(0, 0)]);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:729
 */
function _encodeInteger(value: BN | bigint | number): Uint8Array {
  let n = value instanceof BN ? value.toI() : BigInt(value);
  if (n >= 0n) {
    const bytes = Array.from(new BN(n).toS(2));
    if (bytes.length === 0 || bytes[0] & 0x80) bytes.unshift(0);
    return Uint8Array.from(bytes);
  }
  const bytes: number[] = [];
  do {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  } while (n < -1n || (n === -1n && !(bytes[0] & 0x80)));
  return Uint8Array.from(bytes);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:729
 */
function _encodeOid(value: string): Uint8Array {
  const dotted = Object.hasOwn(OIDS, value) ? OIDS[value] : value;
  if (!/^\d+(\.\d+)+$/.test(dotted)) throw new ASN1Error(`invalid OBJECT ID ${value}`);
  const arcs = dotted.split(".").map((a) => BigInt(a));
  const out: number[] = [];
  const parts = [arcs[0] * 40n + arcs[1], ...arcs.slice(2)];
  for (let arc of parts) {
    const chunk: number[] = [Number(arc & 0x7fn)];
    arc >>= 7n;
    while (arc > 0n) {
      chunk.unshift(Number(arc & 0x7fn) | 0x80);
      arc >>= 7n;
    }
    out.push(...chunk);
  }
  return Uint8Array.from(out);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1331
 */
function _decodeOid(bytes: Uint8Array): string {
  const arcs: bigint[] = [];
  let v = 0n;
  for (const b of bytes) {
    v = (v << 7n) | BigInt(b & 0x7f);
    if (!(b & 0x80)) {
      arcs.push(v);
      v = 0n;
    }
  }
  const first = arcs.shift()!;
  const head = first < 80n ? [first / 40n, first % 40n] : [2n, first - 80n];
  const dotted = [...head, ...arcs].join(".");
  const sn = Object.entries(OIDS).find(([, oid]) => oid === dotted);
  return sn ? sn[0] : dotted;
}

/**
 * `OpenSSL::ASN1::ASN1Data` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1651`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class ASN1Data {
  /** @noRailsEquivalent PERMANENT */
  value: unknown;
  /** @noRailsEquivalent PERMANENT */
  tag: number;
  /** @noRailsEquivalent PERMANENT */
  tagClass: TagClass;
  /** @noRailsEquivalent PERMANENT */
  indefiniteLength = false;

  /** @noRailsEquivalent PERMANENT */
  constructor(value: unknown, tag: number, tagClass: TagClass) {
    this.value = value;
    this.tag = tag;
    this.tagClass = tagClass;
  }

  /** @noRailsEquivalent PERMANENT */
  toDer(): Uint8Array {
    const content = Array.isArray(this.value)
      ? _concat((this.value as ASN1Data[]).map((v) => v.toDer()))
      : (this.value as Uint8Array);
    const constructed = Array.isArray(this.value) ? 0x20 : 0;
    const identifier = TAG_CLASS_BITS[this.tagClass] | constructed | this.tag;
    if (this.indefiniteLength) {
      if (!constructed) {
        throw new ASN1Error("indefinite length form cannot be used with primitive encoding");
      }
      return _indefinite(identifier, content);
    }
    return _tlv(identifier, content);
  }
}

/**
 * `OpenSSL::ASN1::Primitive` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1754`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class Primitive extends ASN1Data {
  /** @noRailsEquivalent PERMANENT */
  static readonly UNIVERSAL_TAG: number = 0;

  /** @noRailsEquivalent PERMANENT */
  tagging: Tagging;

  /** @noRailsEquivalent PERMANENT */
  constructor(
    /** @noRailsEquivalent PERMANENT */
    value: unknown,
    /** @noRailsEquivalent PERMANENT */
    tag: number | null = null,
    /** @noRailsEquivalent PERMANENT */
    tagging: Tagging = null,
    /** @noRailsEquivalent PERMANENT */
    tagClass: TagClass | null = null,
  ) {
    const klass = new.target;
    super(
      value,
      tag ?? klass.UNIVERSAL_TAG,
      tagClass ?? (tag == null ? "UNIVERSAL" : "CONTEXT_SPECIFIC"),
    );
    this.tagging = tagging;
  }

  /** @internal */
  protected _contents(): Uint8Array {
    return this.value as Uint8Array;
  }

  override toDer(): Uint8Array {
    const klass = this.constructor as typeof Primitive;
    const encode = this.indefiniteLength && this._constructedBit() ? _indefinite : _tlv;
    const cls = TAG_CLASS_BITS[this.tagClass];
    if (this.tagging === "EXPLICIT") {
      const inner = encode(klass.UNIVERSAL_TAG | this._constructedBit(), this._contents());
      return encode(cls | 0x20 | this.tag, inner);
    }
    return encode(cls | this._constructedBit() | this.tag, this._contents());
  }

  /** @internal */
  protected _constructedBit(): number {
    return 0;
  }
}

/**
 * `OpenSSL::ASN1::Constructive` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1794`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class Constructive extends Primitive {
  protected override _contents(): Uint8Array {
    return _concat((this.value as ASN1Data[]).map((v) => v.toDer()));
  }

  protected override _constructedBit(): number {
    return 0x20;
  }
}

/**
 * `OpenSSL::ASN1::Integer` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1814`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class ASN1Integer extends Primitive {
  static override readonly UNIVERSAL_TAG = 2;

  protected override _contents(): Uint8Array {
    return _encodeInteger(this.value as BN | bigint | number);
  }
}

/**
 * `OpenSSL::ASN1::Enumerated` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1815`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class Enumerated extends Primitive {
  static override readonly UNIVERSAL_TAG = 10;

  protected override _contents(): Uint8Array {
    return _encodeInteger(this.value as BN | bigint | number);
  }
}

/**
 * `OpenSSL::ASN1::OctetString` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1817`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class OctetString extends Primitive {
  static override readonly UNIVERSAL_TAG = 4;
}

/**
 * `OpenSSL::ASN1::UTF8String` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1818`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class UTF8String extends Primitive {
  static override readonly UNIVERSAL_TAG = 12;

  protected override _contents(): Uint8Array {
    return typeof this.value === "string"
      ? new TextEncoder().encode(this.value)
      : (this.value as Uint8Array);
  }
}

/**
 * `OpenSSL::ASN1::BitString` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1816`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class BitString extends Primitive {
  static override readonly UNIVERSAL_TAG = 3;

  /** @noRailsEquivalent PERMANENT */
  unusedBits = 0;

  protected override _contents(): Uint8Array {
    return _concat([Uint8Array.of(this.unusedBits), this.value as Uint8Array]);
  }
}

/**
 * `OpenSSL::ASN1::ObjectId` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1830`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class ObjectId extends Primitive {
  static override readonly UNIVERSAL_TAG = 6;

  protected override _contents(): Uint8Array {
    return _encodeOid(this.value as string);
  }

  /**
   * `ossl_asn1obj_get_oid` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1331`).
   *
   * @noRailsEquivalent PERMANENT
   */
  oid(): string {
    const v = this.value as string;
    return Object.hasOwn(OIDS, v) ? OIDS[v] : v;
  }
}

/**
 * `OpenSSL::ASN1::Null` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1829`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class ASN1Null extends Primitive {
  static override readonly UNIVERSAL_TAG = 5;

  protected override _contents(): Uint8Array {
    return new Uint8Array(0);
  }
}

/**
 * `OpenSSL::ASN1::Sequence` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1834`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class Sequence extends Constructive {
  static override readonly UNIVERSAL_TAG = 16;
}

/**
 * `OpenSSL::ASN1::Set` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1835`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class ASN1Set extends Constructive {
  static override readonly UNIVERSAL_TAG = 17;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:871
 */
function _readLength(der: Uint8Array, offset: number): [number, number] {
  const first = der[offset];
  if (first === undefined) throw new ASN1Error("too long");
  if (first < 0x80) return [first, offset + 1];
  const n = first & 0x7f;
  let len = 0;
  for (let i = 0; i < n; i++) {
    const b = der[offset + 1 + i];
    if (b === undefined) throw new ASN1Error("too long");
    len = len * 256 + b;
  }
  return [len, offset + 1 + n];
}

/**
 * The object at `offset`, and the offset it ends at.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:871
 */
export function _decodeAt(der: Uint8Array, offset: number): [ASN1Data, number] {
  const id = der[offset];
  if (id === undefined) throw new ASN1Error("too long");
  const constructed = (id & 0x20) !== 0;
  /** @noRailsEquivalent PERMANENT */
  const tag = id & 0x1f;
  /** @noRailsEquivalent PERMANENT */
  const tagClass = (Object.entries(TAG_CLASS_BITS).find(([, bits]) => bits === (id & 0xc0))![0] ??
    "UNIVERSAL") as TagClass;
  if (constructed) return _decodeCons(der, offset, tag, tagClass);
  if (der[offset + 1] === 0x80) throw new ASN1Error("indefinite length for primitive value");
  const [len, start] = _readLength(der, offset + 1);
  const end = start + len;
  if (end > der.length) throw new ASN1Error("too long");
  const content = der.subarray(start, end);
  if (tagClass !== "UNIVERSAL") return [new ASN1Data(content.slice(), tag, tagClass), end];
  switch (tag) {
    case 2:
    case 10: {
      let n = new BN(content.slice(), 2).toI();
      if (content.length > 0 && content[0] & 0x80) n -= 1n << BigInt(content.length * 8);
      return [tag === 2 ? new ASN1Integer(new BN(n)) : new Enumerated(new BN(n)), end];
    }
    case 3: {
      const bits = new BitString(content.slice(1));
      bits.unusedBits = content[0];
      return [bits, end];
    }
    case 4:
      return [new OctetString(content.slice()), end];
    case 5:
      return [new ASN1Null(null), end];
    case 6:
      return [new ObjectId(_decodeOid(content)), end];
    case 12:
      return [new UTF8String(new TextDecoder().decode(content)), end];
    default:
      return [new Primitive(content.slice(), tag, null, tagClass), end];
  }
}

/**
 * `vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:818`
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _decodeCons(
  der: Uint8Array,
  offset: number,
  tag: number,
  tagClass: TagClass,
): [ASN1Data, number] {
  const indefinite = der[offset + 1] === 0x80;
  const [len, start] = indefinite
    ? [der.length - offset - 2, offset + 2]
    : _readLength(der, offset + 1);
  let end = start + len;
  if (end > der.length) throw new ASN1Error("too long");
  const available = der.subarray(0, end);
  const ary: ASN1Data[] = [];
  let off = start;
  while (indefinite || off < end) {
    if (indefinite && available[off] === 0 && available[off + 1] === 0) {
      end = off + 2;
      break;
    }
    const [value, next] = _decodeAt(available, off);
    ary.push(value);
    off = next;
  }
  let asn1data: ASN1Data;
  if (tagClass !== "UNIVERSAL") asn1data = new ASN1Data(ary, tag, tagClass);
  else if (tag === 16) asn1data = new Sequence(ary);
  else if (tag === 17) asn1data = new ASN1Set(ary);
  else asn1data = new Constructive(ary, tag, null, tagClass);
  asn1data.indefiniteLength = indefinite;
  return [asn1data, end];
}

/** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:1541 */
export const ASN1 = {
  ASN1Error,
  ASN1Data,
  Primitive,
  Constructive,
  Integer: ASN1Integer,
  Enumerated,
  OctetString,
  UTF8String,
  BitString,
  ObjectId,
  Null: ASN1Null,
  Sequence,
  Set: ASN1Set,

  /**
   * `ossl_asn1_decode` (`vendor/ruby/v3.3.11/ext/openssl/ossl_asn1.c:995`).
   *
   * @noRailsEquivalent PERMANENT
   */
  decode(der: Uint8Array): ASN1Data {
    const [node, end] = _decodeAt(der, 0);
    if (end !== der.length) throw new ASN1Error("extra data bytes");
    return node;
  },
};
