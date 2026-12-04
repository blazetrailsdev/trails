/**
 * The C library's `sin` and `cos`, correctly rounded. MRI calls glibc's
 * (`vendor/ruby/v3.3.11/complex.c:690-698`, `math.c`), whose results
 * (`sysdeps/ieee754/dbl-64/s_sin.c`) are within 0.55 ulp and round as the
 * exact value does, where V8's fdlibm-derived `Math.sin` / `Math.cos` differ
 * from them in the last digit on some inputs. The argument is reduced against
 * π to as many bits as its exponent needs (Payne–Hanek, as `branred.c` does),
 * and the series is summed in fixed point before one final rounding.
 */

const P = 400;
const ONE = 1n << BigInt(P);

let piBits = 0;
let piFixed = 0n;

function pi(bits: number): bigint {
  if (bits > piBits) {
    const n = bits + 64;
    const scale = 1n << BigInt(n);
    const atanInv = (q: bigint): bigint => {
      let sum = 0n;
      let term = scale / q;
      const q2 = q * q;
      for (let k = 1n; term !== 0n; k += 2n) {
        sum += ((k / 2n) % 2n === 0n ? 1n : -1n) * (term / k);
        term /= q2;
      }
      return sum;
    };
    piFixed = 16n * atanInv(5n) - 4n * atanInv(239n);
    piBits = n;
  }
  return piFixed >> BigInt(piBits - bits);
}

function frexpExact(x: number): [bigint, number] {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const hi = view.getUint32(0);
  const lo = view.getUint32(4);
  const biased = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  if (biased !== 0) m |= 1n << 52n;
  const e = (biased === 0 ? 1 : biased) - 1075;
  return [hi >>> 31 ? -m : m, e];
}

function fixedToDouble(v: bigint): number {
  if (v === 0n) return 0;
  const neg = v < 0n;
  if (neg) v = -v;
  const len = v.toString(2).length;
  const shift = len - 53;
  let mant = v >> BigInt(shift);
  const rest = v - (mant << BigInt(shift));
  const half = 1n << BigInt(shift - 1);
  if (rest > half || (rest === half && (mant & 1n) === 1n)) mant += 1n;
  const r = Number(mant) * 2 ** (shift - P);
  return neg ? -r : r;
}

function sinCosFixed(r: bigint): [bigint, bigint] {
  let s = 0n;
  let c = 0n;
  let term = ONE;
  for (let k = 0n; term !== 0n; k += 1n) {
    const signed = (k / 2n) % 2n === 0n ? term : -term;
    if (k % 2n === 0n) c += signed;
    else s += signed;
    term = (term * r) / ONE / (k + 1n);
  }
  return [s, c];
}

function reduce(x: number): [bigint, number] {
  const [m, e] = frexpExact(x);
  const extra = Math.max(0, e + 53) + 64;
  const xs = m << BigInt(e + P + extra);
  const halfPi = pi(P + extra) >> 1n;
  let k = xs / halfPi;
  let r = xs - k * halfPi;
  if (2n * (r < 0n ? -r : r) > halfPi) {
    const step = r < 0n ? -1n : 1n;
    k += step;
    r -= step * halfPi;
  }
  return [r >> BigInt(extra), Number(((k % 4n) + 4n) % 4n)];
}

/** @noRailsEquivalent PERMANENT */
export function sin(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  if (Math.abs(x) < 2 ** -26) return x;
  const [r, q] = reduce(x);
  const [s, c] = sinCosFixed(r);
  return fixedToDouble([s, c, -s, -c][q]);
}

/** @noRailsEquivalent PERMANENT */
export function cos(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  if (Math.abs(x) < 2 ** -27) return 1;
  const [r, q] = reduce(x);
  const [s, c] = sinCosFixed(r);
  return fixedToDouble([c, -s, -c, s][q]);
}
