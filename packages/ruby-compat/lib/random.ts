import { getCrypto } from "./crypto-adapter.js";

const N = 624;
const M = 397;
const MATRIX_A = 0x9908b0df;
const UMASK = 0x80000000;
const LMASK = 0x7fffffff;
const DEFAULT_SEED_CNT = 4;

/**
 * `struct MT` (`vendor/ruby/v3.3.11/missing/mt19937.c:62-67`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
interface _MT {
  state: Uint32Array;
  next: number;
  left: number;
}

/**
 * `TWIST` (`vendor/ruby/v3.3.11/missing/mt19937.c:57-58`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _twist(u: number, v: number): number {
  return ((((u & UMASK) | (v & LMASK)) >>> 1) ^ (v & 1 ? MATRIX_A : 0)) >>> 0;
}

/**
 * `init_genrand` (`vendor/ruby/v3.3.11/missing/mt19937.c:76-91`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _initGenrand(mt: _MT, s: number): void {
  mt.state[0] = s >>> 0;
  for (let j = 1; j < N; j++) {
    const prev = mt.state[j - 1];
    mt.state[j] = Math.imul(1812433253, prev ^ (prev >>> 30)) + j;
  }
  mt.left = 1;
  mt.next = N;
}

/**
 * `init_by_array` (`vendor/ruby/v3.3.11/missing/mt19937.c:97-121`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _initByArray(mt: _MT, initKey: Uint32Array, keyLength: number): void {
  _initGenrand(mt, 19650218);
  let i = 1;
  let j = 0;
  let k = N > keyLength ? N : keyLength;
  for (; k; k--) {
    const prev = mt.state[i - 1];
    mt.state[i] = (mt.state[i] ^ Math.imul(prev ^ (prev >>> 30), 1664525)) + initKey[j] + j;
    i++;
    j++;
    if (i >= N) {
      mt.state[0] = mt.state[N - 1];
      i = 1;
    }
    if (j >= keyLength) j = 0;
  }
  for (k = N - 1; k; k--) {
    const prev = mt.state[i - 1];
    mt.state[i] = (mt.state[i] ^ Math.imul(prev ^ (prev >>> 30), 1566083941)) - i;
    i++;
    if (i >= N) {
      mt.state[0] = mt.state[N - 1];
      i = 1;
    }
  }

  mt.state[0] = 0x80000000;
}

/**
 * `next_state` (`vendor/ruby/v3.3.11/missing/mt19937.c:123-139`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _nextState(mt: _MT): void {
  const state = mt.state;
  let p = 0;
  let j: number;

  mt.left = N;
  mt.next = 0;

  for (j = N - M + 1; --j; p++) state[p] = state[p + M] ^ _twist(state[p], state[p + 1]);

  for (j = M; --j; p++) state[p] = state[p + M - N] ^ _twist(state[p], state[p + 1]);

  state[p] = state[p + M - N] ^ _twist(state[p], state[0]);
}

/**
 * `genrand_int32` (`vendor/ruby/v3.3.11/missing/mt19937.c:142-158`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _genrandInt32(mt: _MT): number {
  if (--mt.left <= 0) _nextState(mt);
  let y = mt.state[mt.next++];

  y ^= y >>> 11;
  y ^= (y << 7) & 0x9d2c5680;
  y ^= (y << 15) & 0xefc60000;
  y ^= y >>> 18;

  return y >>> 0;
}

/**
 * `rand_init` (`vendor/ruby/v3.3.11/random.c:366-390`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _randInit(mt: _MT, seed: number | bigint): number | bigint {
  let abs = BigInt(seed);
  if (abs < 0n) abs = -abs;
  const words: number[] = [];
  for (; abs > 0n; abs >>= 32n) words.push(Number(abs & 0xffffffffn));
  let len = words.length;
  if (len === 0) len = 1;
  const buf = new Uint32Array(len);
  buf.set(words);
  if (len <= 1) {
    _initGenrand(mt, buf[0]);
  } else {
    if (buf[len - 1] === 1) len--;
    _initByArray(mt, buf, len);
  }
  return seed;
}

/**
 * Ruby core `Random` (`vendor/ruby/v3.3.11/random.c:1857`), the Mersenne
 * Twister generator.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Random {
  private readonly _mt: _MT = { state: new Uint32Array(N), next: 0, left: 0 };
  private readonly _seed: number | bigint;

  /**
   * `random_init` (`vendor/ruby/v3.3.11/random.c:403-430`). With no seed it
   * is `rand_init_default` (`:351-363`), whose `fill_random_seed` (`:696-726`)
   * reads the system random device; the clock, pid and stack address MRI
   * mixes in on top of those bytes have no source here.
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(seed?: number | bigint) {
    if (seed === undefined) {
      let len = DEFAULT_SEED_CNT;
      const buf = new Uint32Array(len + 1);
      const bytes = getCrypto().randomBytes(len * 4);
      buf.set(new Uint32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + len * 4)));
      _initByArray(this._mt, buf, len);
      if (buf[len - 1] <= 1) buf[len++] = 1;
      let value = 0n;
      for (let i = len; i--; ) value = (value << 32n) | BigInt(buf[i]);
      this._seed = value;
    } else {
      this._seed = _randInit(this._mt, seed);
    }
  }

  /**
   * `random_get_seed` (`vendor/ruby/v3.3.11/random.c:808-811`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get seed(): number | bigint {
    return this._seed;
  }

  /**
   * `random_bytes` (`vendor/ruby/v3.3.11/random.c:1287-1291`), over
   * `rb_rand_bytes_int32` (`:1294-1314`).
   *
   * @noRailsEquivalent PERMANENT
   */
  bytes(len: number): Uint8Array {
    let n = len;
    const bytes = new Uint8Array(n);
    let ptr = 0;
    let r: number;
    let i: number;
    for (; n >= 4; n -= 4) {
      r = _genrandInt32(this._mt);
      i = 4;
      do {
        bytes[ptr++] = r;
        r >>>= 8;
      } while (--i);
    }
    if (n > 0) {
      r = _genrandInt32(this._mt);
      do {
        bytes[ptr++] = r;
        r >>>= 8;
      } while (--n);
    }
    return bytes;
  }
}
