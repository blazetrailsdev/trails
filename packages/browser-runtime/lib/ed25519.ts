import { sha512 } from "@noble/hashes/sha2.js";

const P = 2n ** 255n - 19n;
const L = 2n ** 252n + 27742317777372353535851937790883648493n;
const SPKI_PREFIX = [0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00];

type Point = readonly [x: bigint, y: bigint, z: bigint, t: bigint];

const mod = (a: bigint, m = P) => ((a % m) + m) % m;

function pow(base: bigint, exponent: bigint): bigint {
  let result = 1n;
  for (let b = base, e = exponent; e > 0n; e >>= 1n, b = (b * b) % P)
    if (e & 1n) result = (result * b) % P;
  return result;
}

const D = mod(-121665n * pow(121666n, P - 2n));
const SQRT_M1 = pow(2n, (P - 1n) / 4n);
const IDENTITY: Point = [0n, 1n, 1n, 0n];

function littleEndian(bytes: Uint8Array): bigint {
  return bytes.reduceRight((n, byte) => (n << 8n) | BigInt(byte), 0n);
}

function add([x1, y1, z1, t1]: Point, [x2, y2, z2, t2]: Point): Point {
  const a = mod((y1 - x1) * (y2 - x2));
  const b = mod((y1 + x1) * (y2 + x2));
  const c = mod(2n * D * t1 * t2);
  const d = mod(2n * z1 * z2);
  const [e, f, g, h] = [b - a, d - c, d + c, b + a];
  return [mod(e * f), mod(g * h), mod(f * g), mod(e * h)];
}

function decodePoint(bytes: Uint8Array): Point | null {
  const encoded = littleEndian(bytes);
  const sign = encoded >> 255n;
  const y = encoded & (2n ** 255n - 1n);
  if (y >= P) return null;
  const u = mod(y * y - 1n);
  const v = mod(D * y * y + 1n);
  const square = mod(u * pow(v, P - 2n));
  let x = pow(square, (P + 3n) / 8n);
  if (mod(x * x) !== square) x = mod(x * SQRT_M1);
  if (mod(x * x) !== square || (x === 0n && sign === 1n)) return null;
  if ((x & 1n) !== sign) x = P - x;
  return [x, y, 1n, mod(x * y)];
}

const BASE = decodePoint(Uint8Array.from([0x58, ...Array<number>(31).fill(0x66)]))!;

function multiplyAdd(s: bigint, a: Point, h: bigint, b: Point): Point {
  const both = add(a, b);
  let sum = IDENTITY;
  for (let bit = 252n; bit >= 0n; bit--) {
    sum = add(sum, sum);
    const [inS, inH] = [(s >> bit) & 1n, (h >> bit) & 1n];
    if (inS && inH) sum = add(sum, both);
    else if (inS) sum = add(sum, a);
    else if (inH) sum = add(sum, b);
  }
  return sum;
}

export function ed25519PublicKey(der: Uint8Array): Uint8Array | null {
  return der.length === 44 && SPKI_PREFIX.every((byte, i) => der[i] === byte)
    ? der.subarray(12)
    : null;
}

export function verifyEd25519(
  publicKey: Uint8Array,
  data: Uint8Array,
  signature: Uint8Array,
): boolean {
  if (signature.length !== 64) return false;
  const a = decodePoint(publicKey);
  const r = decodePoint(signature.subarray(0, 32));
  const s = littleEndian(signature.subarray(32));
  if (a === null || r === null || s >= L) return false;
  const hash = sha512.create().update(signature.subarray(0, 32)).update(publicKey).update(data);
  const h = mod(littleEndian(hash.digest()), L);
  const minusA: Point = [mod(-a[0]), a[1], 1n, mod(-a[3])];
  const [x, y, z] = multiplyAdd(s, BASE, h, minusA);
  return x === mod(r[0] * z) && y === mod(r[1] * z);
}
