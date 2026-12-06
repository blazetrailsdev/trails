import { SINCOSTAB } from "./sincostab.js";

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const s1 = -0.16666666666666666;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const s2 = 0.0083333333333323288;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const s3 = -0.00019841269834414642;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const s4 = 2.755729806860771e-6;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const s5 = -2.5022014848318398e-8;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const big = 52776558133248;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const hp0 = 1.5707963267948966;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const hp1 = 6.123233995736766e-17;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const mp1 = 1.5707963407039642;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const mp2 = -1.3909067564377153e-8;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const pp3 = -4.9789962314799099e-17;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const pp4 = -1.9034889620193266e-25;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const hpinv = 0.63661977236758138;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const toint = 6755399441055744;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const sn3 = -0.16666666666666488;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const sn5 = 0.008333332142857223;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const cs2 = 0.5;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const cs4 = -0.04166666666666644;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const cs6 = 0.001388888740079376;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _view = new DataView(new ArrayBuffer(8));

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _highHalf(x: number): number {
  _view.setFloat64(0, x);
  return _view.getInt32(0);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _lowHalf(x: number): number {
  _view.setFloat64(0, x);
  return _view.getInt32(4);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _withHighHalf(x: number, hi: number): number {
  _view.setFloat64(0, x);
  _view.setInt32(0, hi);
  return _view.getFloat64(0);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _decompose(x: number): [bigint, number] {
  _view.setFloat64(0, x);
  const hi = _view.getUint32(0);
  const biased = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(_view.getUint32(4));
  if (biased !== 0) m |= 1n << 52n;
  return [hi >>> 31 ? -m : m, (biased === 0 ? 1 : biased) - 1075];
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _fma(x: number, y: number, z: number): number {
  const [mx, ex] = _decompose(x);
  const [my, ey] = _decompose(y);
  const [mz, ez] = _decompose(z);
  const ep = ex + ey;
  const e = Math.min(ep, ez);
  let sum = ((mx * my) << BigInt(ep - e)) + (mz << BigInt(ez - e));
  if (sum === 0n) return x * y === 0 && z === 0 ? x * y + z : 0;
  const neg = sum < 0n;
  if (neg) sum = -sum;
  const lsb = Math.max(e + sum.toString(2).length - 53, -1074);
  let r: number;
  if (lsb <= e) {
    r = Number(sum) * 2 ** (e - lsb) * 2 ** lsb;
  } else {
    const shift = BigInt(lsb - e);
    let q = sum >> shift;
    const rest = sum - (q << shift);
    const half = 1n << (shift - 1n);
    if (rest > half || (rest === half && (q & 1n) === 1n)) q += 1n;
    r = Number(q) * 2 ** lsb;
  }
  return neg ? -r : r;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function taylorSin(xx: number, x: number, dx: number): number {
  const polynomial = _fma(xx, _fma(xx, _fma(xx, _fma(xx, s5, s4), s3), s2), s1);
  const t = _fma(xx, _fma(polynomial, x, -(0.5 * dx)), dx);
  const res = x + t;
  return res;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function doCos(x: number, dx: number): number {
  if (x < 0) dx = -dx;

  const u = big + Math.abs(x);
  x = Math.abs(x) - (u - big) + dx;

  const xx = x * x;
  const s = _fma(x * xx, _fma(xx, sn5, sn3), x);
  const c = xx * _fma(xx, _fma(xx, cs6, cs4), cs2);
  const k = _lowHalf(u) << 2;
  const sn = SINCOSTAB[k];
  const ssn = SINCOSTAB[k + 1];
  const cs = SINCOSTAB[k + 2];
  const ccs = SINCOSTAB[k + 3];
  const cor = _fma(-s, sn, _fma(-c, cs, _fma(-s, ssn, ccs)));
  return cs + cor;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function doSin(x: number, dx: number): number {
  const xold = x;
  if (Math.abs(x) < 0.126) return taylorSin(x * x, x, dx);

  if (x <= 0) dx = -dx;
  const u = big + Math.abs(x);
  x = Math.abs(x) - (u - big);

  const xx = x * x;
  const s = x + _fma(x * xx, _fma(xx, sn5, sn3), dx);
  const c = _fma(x, dx, xx * _fma(xx, _fma(xx, cs6, cs4), cs2));
  const k = _lowHalf(u) << 2;
  const sn = SINCOSTAB[k];
  const ssn = SINCOSTAB[k + 1];
  const cs = SINCOSTAB[k + 2];
  const ccs = SINCOSTAB[k + 3];
  const cor = _fma(s, cs, _fma(-c, sn, _fma(s, ccs, ssn)));
  return _copysign(sn + cor, xold);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _copysign(x: number, y: number): number {
  return y < 0 || Object.is(y, -0) ? -Math.abs(x) : Math.abs(x);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function reduceSincos(x: number): [number, number, number] {
  const t = _fma(x, hpinv, toint);
  const xn = t - toint;
  const y = _fma(-xn, mp2, _fma(-xn, mp1, x));
  const n = _lowHalf(t) & 3;

  const t2 = _fma(-xn, pp3, y);
  let db = _fma(-xn, pp3, y - t2);

  const b = _fma(-xn, pp4, t2);
  db += _fma(-xn, pp4, t2 - b);

  return [n, b, db];
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function doSincos(a: number, da: number, n: number): number {
  let retval: number;

  if (n & 1) retval = doCos(a, da);
  else retval = doSin(a, da);

  return n & 2 ? -retval : retval;
}

/**
 * `__sin` (`s_sin.c:195-253`, glibc 2.39), the C library's `sin` that MRI's
 * `math_sin` (`vendor/ruby/v3.3.11/math.c:140-143`) and
 * `rb_dbl_complex_new_polar_pi` (`vendor/ruby/v3.3.11/complex.c:690-721`)
 * call. This file ports `sysdeps/ieee754/dbl-64/s_sin.c` with `usncs.h`'s
 * constants, `sincostab.c`'s table and `branred.c`'s reduction. On x86_64
 * glibc runs `__sin_fma` / `__cos_fma`, `s_sin.c` built with `-mfma -mavx2`,
 * so GCC fuses some products with the add that follows them. Each `_fma`
 * stands where GCC 13 emits `.FMA` / `.FMS` / `.FNMA` for that expression, so
 * the results match MRI's bit for bit. `__branred` is shared with the SSE2
 * build and has no fused operations.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function sin(x: number): number {
  let retval: number;

  const m = _highHalf(x);
  const k = 0x7fffffff & m;
  if (k < 0x3e500000) {
    retval = x;
  } else if (k < 0x3feb6000) {
    retval = doSin(x, 0);
  } else if (k < 0x400368fd) {
    const t = hp0 - Math.abs(x);
    retval = _copysign(doCos(t, hp1), x);
  } else if (k < 0x419921fb) {
    const [n, a, da] = reduceSincos(x);
    retval = doSincos(a, da, n);
  } else if (k < 0x7ff00000) {
    const [n, a, da] = branred(x);
    retval = doSincos(a, da, n);
  } else {
    retval = x / x;
  }

  return retval;
}

/**
 * `__cos` (`s_sin.c:261-317`, glibc 2.39), the C library's `cos` that MRI's
 * `math_cos` (`vendor/ruby/v3.3.11/math.c:113-116`) calls.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function cos(x: number): number {
  let retval: number;

  const m = _highHalf(x);
  const k = 0x7fffffff & m;

  if (k < 0x3e400000) {
    retval = 1.0;
  } else if (k < 0x3feb6000) {
    retval = doCos(x, 0);
  } else if (k < 0x400368fd) {
    const y = hp0 - Math.abs(x);
    const a = y + hp1;
    const da = y - a + hp1;
    retval = doSin(a, da);
  } else if (k < 0x419921fb) {
    const [n, a, da] = reduceSincos(x);
    retval = doSincos(a, da, n + 1);
  } else if (k < 0x7ff00000) {
    const [n, a, da] = branred(x);
    retval = doSincos(a, da, n + 1);
  } else {
    retval = x / x;
  }

  return retval;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const t576 = 2 ** 576;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const tm600 = 2 ** -600;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const tm24 = 2 ** -24;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const bigBr = 6755399441055744;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const big1 = 27021597764222976;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const mp2Br = -1.3909067675399456e-8;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const split = 134217729.0;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const toverp: readonly number[] = [
  10680707.0, 7228996.0, 1387004.0, 2578385.0, 16069853.0, 12639074.0, 9804092.0, 4427841.0,
  16666979.0, 11263675.0, 12935607.0, 2387514.0, 4345298.0, 14681673.0, 3074569.0, 13734428.0,
  16653803.0, 1880361.0, 10960616.0, 8533493.0, 3062596.0, 8710556.0, 7349940.0, 6258241.0,
  3772886.0, 3769171.0, 3798172.0, 8675211.0, 12450088.0, 3874808.0, 9961438.0, 366607.0,
  15675153.0, 9132554.0, 7151469.0, 3571407.0, 2607881.0, 12013382.0, 4155038.0, 6285869.0,
  7677882.0, 13102053.0, 15825725.0, 473591.0, 9065106.0, 15363067.0, 6271263.0, 9264392.0,
  5636912.0, 4652155.0, 7056368.0, 13614112.0, 10155062.0, 1944035.0, 9527646.0, 15080200.0,
  6658437.0, 6231200.0, 6832269.0, 16767104.0, 5075751.0, 3212806.0, 1398474.0, 7579849.0,
  6349435.0, 12618859.0, 4703257.0, 12806093.0, 14477321.0, 2786137.0, 12875403.0, 9837734.0,
  14528324.0, 13719321.0, 343717.0,
];

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _branredPart(xi: number): [number, number, number] {
  const r: number[] = new Array(6);
  let sum = 0;
  let k = (_highHalf(xi) >> 20) & 2047;
  k = Math.trunc((k - 450) / 24);
  if (k < 0) k = 0;
  let gor = _withHighHalf(t576, _highHalf(t576) - ((k * 24) << 20));
  for (let i = 0; i < 6; i++) {
    r[i] = xi * toverp[k + i] * gor;
    gor *= tm24;
  }
  for (let i = 0; i < 3; i++) {
    const s = r[i] + bigBr - bigBr;
    sum += s;
    r[i] -= s;
  }
  let t = 0;
  for (let i = 0; i < 6; i++) t += r[5 - i];
  let bb = r[0] - t + r[1] + r[2] + r[3] + r[4] + r[5];
  let s = t + bigBr - bigBr;
  sum += s;
  t -= s;
  const b = t + bb;
  bb = t - b + bb;
  s = sum + big1 - big1;
  sum -= s;
  return [b, bb, sum];
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function branred(x: number): [number, number, number] {
  x *= tm600;
  let t = x * split;
  const x1 = t - (t - x);
  const x2 = x - x1;

  const [b1, bb1, sum1] = _branredPart(x1);
  const [b2, bb2, sum2] = _branredPart(x2);

  let sum = sum1 + sum2;
  let b = b1 + b2;
  let bb = Math.abs(b1) > Math.abs(b2) ? b1 - b + b2 : b2 - b + b1;
  if (b > 0.5) {
    b -= 1.0;
    sum += 1.0;
  } else if (b < -0.5) {
    b += 1.0;
    sum -= 1.0;
  }
  let s = b + (bb + bb1 + bb2);
  t = b - s + bb + (bb1 + bb2);
  b = s * split;
  const t1 = b - (b - s);
  const t2 = s - t1;
  b = s * hp0;
  bb = t1 * mp1 - b + t1 * mp2Br + t2 * mp1 + (t2 * mp2Br + s * hp1 + t * hp0);
  s = b + bb;
  t = b - s + bb;
  return [Math.trunc(sum) & 3, s, t];
}
