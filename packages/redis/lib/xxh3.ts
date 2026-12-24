import { pack, unpack1 } from "@blazetrails/ruby-compat/array";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";

const MASK64 = (1n << 64n) - 1n;
const MASK32 = 0xffffffffn;

const PRIME32_1 = 0x9e3779b1n;
const PRIME32_2 = 0x85ebca77n;
const PRIME32_3 = 0xc2b2ae3dn;
const PRIME64_1 = 0x9e3779b185ebca87n;
const PRIME64_2 = 0xc2b2ae3d27d4eb4fn;
const PRIME64_3 = 0x165667b19e3779f9n;
const PRIME64_4 = 0x85ebca77c2b2ae63n;
const PRIME64_5 = 0x27d4eb2f165667c5n;
const PRIME_MX1 = 0x165667919e3779f9n;
const PRIME_MX2 = 0x9fb21c651e98df25n;

const SECRET = pack(
  [
    0xb8, 0xfe, 0x6c, 0x39, 0x23, 0xa4, 0x4b, 0xbe, 0x7c, 0x01, 0x81, 0x2c, 0xf7, 0x21, 0xad, 0x1c,
    0xde, 0xd4, 0x6d, 0xe9, 0x83, 0x90, 0x97, 0xdb, 0x72, 0x40, 0xa4, 0xa4, 0xb7, 0xb3, 0x67, 0x1f,
    0xcb, 0x79, 0xe6, 0x4e, 0xcc, 0xc0, 0xe5, 0x78, 0x82, 0x5a, 0xd0, 0x7d, 0xcc, 0xff, 0x72, 0x21,
    0xb8, 0x08, 0x46, 0x74, 0xf7, 0x43, 0x24, 0x8e, 0xe0, 0x35, 0x90, 0xe6, 0x81, 0x3a, 0x26, 0x4c,
    0x3c, 0x28, 0x52, 0xbb, 0x91, 0xc3, 0x00, 0xcb, 0x88, 0xd0, 0x65, 0x8b, 0x1b, 0x53, 0x2e, 0xa3,
    0x71, 0x64, 0x48, 0x97, 0xa2, 0x0d, 0xf9, 0x4e, 0x38, 0x19, 0xef, 0x46, 0xa9, 0xde, 0xac, 0xd8,
    0xa8, 0xfa, 0x76, 0x3f, 0xe3, 0x9c, 0x34, 0x3f, 0xf9, 0xdc, 0xbb, 0xc7, 0xc7, 0x0b, 0x4f, 0x1d,
    0x8a, 0x51, 0xe0, 0x4b, 0xcd, 0xb4, 0x59, 0x31, 0xc8, 0x9f, 0x7e, 0xc9, 0xd9, 0x78, 0x73, 0x64,
    0xea, 0xc5, 0xac, 0x83, 0x34, 0xd3, 0xeb, 0xc3, 0xc5, 0x81, 0xa0, 0xff, 0xfa, 0x13, 0x63, 0xeb,
    0x17, 0x0d, 0xdd, 0x51, 0xb7, 0xf0, 0xda, 0x49, 0xd3, 0x16, 0x55, 0x26, 0x29, 0xd4, 0x68, 0x9e,
    0x2b, 0x16, 0xbe, 0x58, 0x7d, 0x47, 0xa1, 0xfc, 0x8f, 0xf8, 0xb8, 0xd1, 0x7a, 0xd0, 0x31, 0xce,
    0x45, 0xcb, 0x3a, 0x8f, 0x95, 0x16, 0x04, 0x28, 0xaf, 0xd7, 0xfb, 0xca, 0xbb, 0x4b, 0x40, 0x7e,
  ],
  "C*",
);

const STRIPE_LEN = 64;
const SECRET_CONSUME_RATE = 8;
const SECRET_SIZE_MIN = 136;
const MIDSIZE_MAX = 240;
const MIDSIZE_STARTOFFSET = 3;
const MIDSIZE_LASTOFFSET = 17;
const SECRET_LASTACC_START = 7;
const SECRET_MERGEACCS_START = 11;

const INIT_ACC = Object.freeze([
  PRIME32_3,
  PRIME64_1,
  PRIME64_2,
  PRIME64_3,
  PRIME64_4,
  PRIME32_2,
  PRIME64_5,
  PRIME32_1,
]);

/** @missingRailsArgs b — PERMANENT */
export function hexdigest(value: unknown): string {
  return format("%016x", hash64(b(rbObjAsString(value))));
}

/** @internal */
export function hash64(input: Uint8Array): bigint {
  const len = input.length;
  if (len <= 16) {
    return len0to1664b(input, len);
  } else if (len <= 128) {
    return len17to12864b(input, len);
  } else if (len <= MIDSIZE_MAX) {
    return len129to24064b(input, len);
  } else {
    return hashLong64b(input, len);
  }
}

/** @internal */
export function readLe32(str: Uint8Array, offset: number): bigint {
  return BigInt(unpack1(str, "V", { offset })!);
}

/** @internal */
export function readLe64(str: Uint8Array, offset: number): bigint {
  return BigInt(unpack1(str, "Q<", { offset })!);
}

/** @internal */
export function rotl64(x: bigint, r: bigint): bigint {
  return ((x << r) | (x >> (64n - r))) & MASK64;
}

/** @internal */
export function swap64(x: bigint): bigint {
  return (
    ((x << 56n) & 0xff00000000000000n) |
    ((x << 40n) & 0x00ff000000000000n) |
    ((x << 24n) & 0x0000ff0000000000n) |
    ((x << 8n) & 0x000000ff00000000n) |
    ((x >> 8n) & 0x00000000ff000000n) |
    ((x >> 24n) & 0x0000000000ff0000n) |
    ((x >> 40n) & 0x000000000000ff00n) |
    ((x >> 56n) & 0x00000000000000ffn)
  );
}

/** @internal */
export function mul128Fold64(lhs: bigint, rhs: bigint): bigint {
  const product = lhs * rhs;
  return (product & MASK64) ^ (product >> 64n);
}

/** @internal */
export function xorshift64(v: bigint, shift: bigint): bigint {
  return (v ^ (v >> shift)) & MASK64;
}

/** @internal */
export function avalanche(h64: bigint): bigint {
  h64 = xorshift64(h64, 37n);
  h64 = (h64 * PRIME_MX1) & MASK64;
  return xorshift64(h64, 32n);
}

/** @internal */
export function avalanche64(h: bigint): bigint {
  h ^= h >> 33n;
  h = (h * PRIME64_2) & MASK64;
  h ^= h >> 29n;
  h = (h * PRIME64_3) & MASK64;
  h ^= h >> 32n;
  return h & MASK64;
}

/** @internal */
export function rrmxmx(h64: bigint, len: number): bigint {
  h64 ^= rotl64(h64, 49n) ^ rotl64(h64, 24n);
  h64 = (h64 * PRIME_MX2) & MASK64;
  h64 ^= (h64 >> 35n) + BigInt(len);
  h64 = (h64 * PRIME_MX2) & MASK64;
  return xorshift64(h64, 28n);
}

/** @internal */
export function len0to1664b(input: Uint8Array, len: number): bigint {
  if (len > 8) {
    return len9to1664b(input, len);
  } else if (len >= 4) {
    return len4to864b(input, len);
  } else if (len > 0) {
    return len1to364b(input, len);
  } else {
    return avalanche64(readLe64(SECRET, 56) ^ readLe64(SECRET, 64));
  }
}

/** @internal */
export function len1to364b(input: Uint8Array, len: number): bigint {
  const c1 = BigInt(input[0]);
  const c2 = BigInt(input[len >> 1]);
  const c3 = BigInt(input[len - 1]);
  const combined = (c1 << 16n) | (c2 << 24n) | c3 | (BigInt(len) << 8n);
  const bitflip = readLe32(SECRET, 0) ^ readLe32(SECRET, 4);
  return avalanche64((combined ^ bitflip) & MASK64);
}

/** @internal */
export function len4to864b(input: Uint8Array, len: number): bigint {
  const input1 = readLe32(input, 0);
  const input2 = readLe32(input, len - 4);
  const bitflip = readLe64(SECRET, 8) ^ readLe64(SECRET, 16);
  const input64 = (input2 + (input1 << 32n)) & MASK64;
  return rrmxmx(input64 ^ bitflip, len);
}

/** @internal */
export function len9to1664b(input: Uint8Array, len: number): bigint {
  const bitflip1 = readLe64(SECRET, 24) ^ readLe64(SECRET, 32);
  const bitflip2 = readLe64(SECRET, 40) ^ readLe64(SECRET, 48);
  const inputLo = readLe64(input, 0) ^ bitflip1;
  const inputHi = readLe64(input, len - 8) ^ bitflip2;
  const acc = (BigInt(len) + swap64(inputLo) + inputHi + mul128Fold64(inputLo, inputHi)) & MASK64;
  return avalanche(acc);
}

/** @internal */
export function mix16b(input: Uint8Array, inputOff: number, secretOff: number): bigint {
  const inputLo = readLe64(input, inputOff);
  const inputHi = readLe64(input, inputOff + 8);
  const keyedLo = inputLo ^ readLe64(SECRET, secretOff);
  const keyedHi = inputHi ^ readLe64(SECRET, secretOff + 8);
  return mul128Fold64(keyedLo, keyedHi);
}

/** @internal */
export function len17to12864b(input: Uint8Array, len: number): bigint {
  let acc = (BigInt(len) * PRIME64_1) & MASK64;
  if (len > 32) {
    if (len > 64) {
      if (len > 96) {
        acc = (acc + mix16b(input, 48, 96)) & MASK64;
        acc = (acc + mix16b(input, len - 64, 112)) & MASK64;
      }
      acc = (acc + mix16b(input, 32, 64)) & MASK64;
      acc = (acc + mix16b(input, len - 48, 80)) & MASK64;
    }
    acc = (acc + mix16b(input, 16, 32)) & MASK64;
    acc = (acc + mix16b(input, len - 32, 48)) & MASK64;
  }
  acc = (acc + mix16b(input, 0, 0)) & MASK64;
  acc = (acc + mix16b(input, len - 16, 16)) & MASK64;
  return avalanche(acc);
}

/** @internal */
export function len129to24064b(input: Uint8Array, len: number): bigint {
  let acc = (BigInt(len) * PRIME64_1) & MASK64;
  const nbRounds = Math.floor(len / 16);
  for (let i = 0; i < 8; i++) acc = (acc + mix16b(input, 16 * i, 16 * i)) & MASK64;
  acc = avalanche(acc);
  let accEnd = mix16b(input, len - 16, SECRET_SIZE_MIN - MIDSIZE_LASTOFFSET);
  for (let i = 8; i < nbRounds; i++) {
    accEnd = (accEnd + mix16b(input, 16 * i, 16 * (i - 8) + MIDSIZE_STARTOFFSET)) & MASK64;
  }
  return avalanche((acc + accEnd) & MASK64);
}

/** @internal */
export function hashLong64b(input: Uint8Array, len: number): bigint {
  const acc = [...INIT_ACC];
  hashLongInternalLoop(acc, input, len);
  return finalizeLong64b(acc, len);
}

/** @internal */
export function hashLongInternalLoop(acc: bigint[], input: Uint8Array, len: number): void {
  const secretSize = SECRET.length;
  const nbStripesPerBlock = Math.floor((secretSize - STRIPE_LEN) / SECRET_CONSUME_RATE);
  const blockLen = STRIPE_LEN * nbStripesPerBlock;
  const nbBlocks = Math.floor((len - 1) / blockLen);

  for (let n = 0; n < nbBlocks; n++) {
    accumulate(acc, input, n * blockLen, nbStripesPerBlock);
    scrambleAcc(acc, secretSize - STRIPE_LEN);
  }

  const nbStripes = Math.floor((len - 1 - blockLen * nbBlocks) / STRIPE_LEN);
  accumulate(acc, input, nbBlocks * blockLen, nbStripes);

  accumulate512(acc, input, len - STRIPE_LEN, secretSize - STRIPE_LEN - SECRET_LASTACC_START);
}

/** @internal */
export function accumulate(
  acc: bigint[],
  input: Uint8Array,
  inputOff: number,
  nbStripes: number,
): void {
  for (let n = 0; n < nbStripes; n++) {
    accumulate512(acc, input, inputOff + n * STRIPE_LEN, n * SECRET_CONSUME_RATE);
  }
}

/** @internal */
export function accumulate512(
  acc: bigint[],
  input: Uint8Array,
  inputOff: number,
  secretOff: number,
): void {
  for (let lane = 0; lane < 8; lane++) {
    const dataVal = readLe64(input, inputOff + lane * 8);
    const dataKey = dataVal ^ readLe64(SECRET, secretOff + lane * 8);
    acc[lane ^ 1] = (acc[lane ^ 1] + dataVal) & MASK64;
    acc[lane] = ((dataKey & MASK32) * ((dataKey >> 32n) & MASK32) + acc[lane]) & MASK64;
  }
}

/** @internal */
export function scrambleAcc(acc: bigint[], secretOff: number): void {
  for (let lane = 0; lane < 8; lane++) {
    const key64 = readLe64(SECRET, secretOff + lane * 8);
    let acc64 = xorshift64(acc[lane], 47n);
    acc64 ^= key64;
    acc[lane] = (acc64 * PRIME32_1) & MASK64;
  }
}

/** @internal */
export function finalizeLong64b(acc: bigint[], len: number): bigint {
  return mergeAccs(acc, SECRET_MERGEACCS_START, (BigInt(len) * PRIME64_1) & MASK64);
}

/** @internal */
export function mergeAccs(acc: bigint[], secretOff: number, start: bigint): bigint {
  let result = start;
  for (let i = 0; i < 4; i++) {
    const lo = acc[2 * i] ^ readLe64(SECRET, secretOff + 16 * i);
    const hi = acc[2 * i + 1] ^ readLe64(SECRET, secretOff + 16 * i + 8);
    result = (result + mul128Fold64(lo, hi)) & MASK64;
  }
  return avalanche(result);
}
