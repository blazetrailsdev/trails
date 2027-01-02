import { ArgumentError } from "./argument-error.js";
import { OpenSSLError } from "./openssl-error.js";
import { rbHash } from "./rb-hash.js";

/**
 * `OpenSSL::BNError` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:1216`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class BNError extends OpenSSLError {}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:251
 */
function _bytesToBigint(bytes: Uint8Array): bigint {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  return n;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:333
 */
function _bigintToBytes(n: bigint): Uint8Array {
  if (n < 0n) n = -n;
  if (n === 0n) return new Uint8Array(0);
  let hex = n.toString(16);
  if (hex.length % 2) hex = `0${hex}`;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:251
 */
function _binaryBytes(value: string | Uint8Array): Uint8Array {
  if (value instanceof Uint8Array) return value;
  const out = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i++) out[i] = value.charCodeAt(i) & 0xff;
  return out;
}

/** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:1218 */
export class BN {
  /** @internal */
  protected readonly _value: bigint;

  /**
   * `ossl_bn_initialize` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:251`).
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(value?: BN | bigint | number | string | Uint8Array | null, base: number = 10) {
    if (value == null) throw new ArgumentError("wrong argument type nil");
    if (value instanceof BN) {
      this._value = value._value;
    } else if (typeof value === "bigint") {
      this._value = value;
    } else if (typeof value === "number") {
      if (!Number.isInteger(value)) throw new ArgumentError("invalid value for BN");
      this._value = BigInt(value);
    } else {
      switch (base) {
        case 0: {
          const mpi = _binaryBytes(value);
          const body = mpi.subarray(4).slice();
          const negative = body.length > 0 && (body[0] & 0x80) !== 0;
          if (negative) body[0] &= 0x7f;
          const magnitude = _bytesToBigint(body);
          this._value = negative ? -magnitude : magnitude;
          break;
        }
        case 2:
          this._value = _bytesToBigint(_binaryBytes(value));
          break;
        case 10:
          if (!/^-?\d+$/.test(value as string)) throw new BNError("invalid BN string");
          this._value = BigInt(value as string);
          break;
        case 16: {
          const s = value as string;
          if (!/^-?[0-9A-Fa-f]+$/.test(s)) throw new BNError("invalid BN string");
          this._value = s.startsWith("-") ? -BigInt(`0x${s.slice(1)}`) : BigInt(`0x${s}`);
          break;
        }
        default:
          throw new ArgumentError(`invalid radix ${base}`);
      }
    }
  }

  /**
   * `ossl_bn_to_bn` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:395`).
   *
   * @noRailsEquivalent PERMANENT
   */
  toBn(): BN {
    return this;
  }

  /**
   * `ossl_bn_to_s` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:333`).
   *
   * @noRailsEquivalent PERMANENT
   */
  toS(base: 0 | 2): Uint8Array;
  toS(base?: 10 | 16): string;
  toS(base: number = 10): string | Uint8Array {
    switch (base) {
      case 0: {
        const body = Array.from(_bigintToBytes(this._value));
        if (body.length > 0 && body[0] & 0x80) body.unshift(0);
        if (this._value < 0n) body[0] |= 0x80;
        const n = body.length;
        return Uint8Array.from([
          (n >>> 24) & 0xff,
          (n >>> 16) & 0xff,
          (n >>> 8) & 0xff,
          n & 0xff,
          ...body,
        ]);
      }
      case 2:
        return _bigintToBytes(this._value);
      case 10:
        return this._value.toString(10);
      case 16: {
        if (this._value === 0n) return "0";
        const neg = this._value < 0n;
        let hex = (neg ? -this._value : this._value).toString(16).toUpperCase();
        if (hex.length % 2) hex = `0${hex}`;
        return neg ? `-${hex}` : hex;
      }
      default:
        throw new ArgumentError(`invalid radix ${base}`);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  toString(): string {
    return this.toS(10);
  }

  /**
   * `ossl_bn_to_i` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:377`).
   *
   * @noRailsEquivalent PERMANENT
   */
  toI(): bigint {
    return this._value;
  }

  /**
   * `BIGNUM_NUM(num_bytes)` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:924`).
   *
   * @noRailsEquivalent PERMANENT
   */
  numBytes(): number {
    return _bigintToBytes(this._value).length;
  }

  /**
   * `BIGNUM_NUM(num_bits)` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:931`).
   *
   * @noRailsEquivalent PERMANENT
   */
  numBits(): number {
    const v = this._value < 0n ? -this._value : this._value;
    return v === 0n ? 0 : v.toString(2).length;
  }

  /**
   * `BIGNUM_CMP(cmp)` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:1029`).
   *
   * @noRailsEquivalent PERMANENT
   */
  compareTo(other: unknown): number {
    const o = new BN(other as BN);
    return this._value < o._value ? -1 : this._value > o._value ? 1 : 0;
  }

  /**
   * `ossl_bn_eq` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:1046`).
   *
   * @noRailsEquivalent PERMANENT
   */
  equals(other: unknown): boolean {
    try {
      return this.compareTo(other) === 0;
    } catch {
      return false;
    }
  }

  /**
   * `ossl_bn_eql` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:1071`).
   *
   * @noRailsEquivalent PERMANENT
   */
  eql(other: unknown): boolean {
    if (!(other instanceof BN)) return false;
    return this._value === other._value;
  }

  /**
   * `ossl_bn_hash` (`vendor/ruby/v3.3.11/ext/openssl/ossl_bn.c:1092`), over the
   * magnitude alone.
   *
   * @noRailsEquivalent PERMANENT
   */
  hash(): number {
    return rbHash(this._value < 0n ? -this._value : this._value);
  }
}
