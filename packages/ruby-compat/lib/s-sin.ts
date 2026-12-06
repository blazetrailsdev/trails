import { branred } from "./branred.js";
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
function _taylorSin(xx: number, x: number, dx: number): number {
  const polynomial = _fma(xx, _fma(xx, _fma(xx, _fma(xx, s5, s4), s3), s2), s1);
  const t = _fma(xx, _fma(polynomial, x, -(0.5 * dx)), dx);
  const res = x + t;
  return res;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _doCos(x: number, dx: number): number {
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
function _doSin(x: number, dx: number): number {
  const xold = x;
  if (Math.abs(x) < 0.126) return _taylorSin(x * x, x, dx);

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
function _reduceSincos(x: number): [number, number, number] {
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
function _doSincos(a: number, da: number, n: number): number {
  let retval: number;

  if (n & 1) retval = _doCos(a, da);
  else retval = _doSin(a, da);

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
    retval = _doSin(x, 0);
  } else if (k < 0x400368fd) {
    const t = hp0 - Math.abs(x);
    retval = _copysign(_doCos(t, hp1), x);
  } else if (k < 0x419921fb) {
    const [n, a, da] = _reduceSincos(x);
    retval = _doSincos(a, da, n);
  } else if (k < 0x7ff00000) {
    const [n, a, da] = branred(x);
    retval = _doSincos(a, da, n);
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
    retval = _doCos(x, 0);
  } else if (k < 0x400368fd) {
    const y = hp0 - Math.abs(x);
    const a = y + hp1;
    const da = y - a + hp1;
    retval = _doSin(a, da);
  } else if (k < 0x419921fb) {
    const [n, a, da] = _reduceSincos(x);
    retval = _doSincos(a, da, n + 1);
  } else if (k < 0x7ff00000) {
    const [n, a, da] = branred(x);
    retval = _doSincos(a, da, n + 1);
  } else {
    retval = x / x;
  }

  return retval;
}
