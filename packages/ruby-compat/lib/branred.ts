/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _view = new DataView(new ArrayBuffer(8));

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
const big = 6755399441055744;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const big1 = 27021597764222976;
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
const mp2 = -1.3909067675399456e-8;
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
 * `__branred` (`branred.c:46-143`, glibc 2.39): `[n, a, aa]` for its result
 * and its two out-parameters, reducing `x` by π/2 for the `sin` / `cos` that
 * MRI's `math_sin` (`vendor/ruby/v3.3.11/math.c:140-143`) calls.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function branred(x: number): [number, number, number] {
  let i: number, k: number;
  let gor: number;
  const r: number[] = new Array(6);
  let s: number, t: number, sum: number, b: number, bb: number;

  x *= tm600;
  t = x * split;
  const x1 = t - (t - x);
  const x2 = x - x1;
  sum = 0;
  _view.setFloat64(0, x1);
  k = (_view.getInt32(0) >> 20) & 2047;
  k = Math.trunc((k - 450) / 24);
  if (k < 0) k = 0;
  _view.setFloat64(0, t576);
  _view.setInt32(0, _view.getInt32(0) - ((k * 24) << 20));
  gor = _view.getFloat64(0);
  for (i = 0; i < 6; i++) {
    r[i] = x1 * toverp[k + i] * gor;
    gor *= tm24;
  }
  for (i = 0; i < 3; i++) {
    s = r[i] + big - big;
    sum += s;
    r[i] -= s;
  }
  t = 0;
  for (i = 0; i < 6; i++) t += r[5 - i];
  bb = r[0] - t + r[1] + r[2] + r[3] + r[4] + r[5];
  s = t + big - big;
  sum += s;
  t -= s;
  b = t + bb;
  bb = t - b + bb;
  s = sum + big1 - big1;
  sum -= s;
  const b1 = b;
  const bb1 = bb;
  const sum1 = sum;
  sum = 0;

  _view.setFloat64(0, x2);
  k = (_view.getInt32(0) >> 20) & 2047;
  k = Math.trunc((k - 450) / 24);
  if (k < 0) k = 0;
  _view.setFloat64(0, t576);
  _view.setInt32(0, _view.getInt32(0) - ((k * 24) << 20));
  gor = _view.getFloat64(0);
  for (i = 0; i < 6; i++) {
    r[i] = x2 * toverp[k + i] * gor;
    gor *= tm24;
  }
  for (i = 0; i < 3; i++) {
    s = r[i] + big - big;
    sum += s;
    r[i] -= s;
  }
  t = 0;
  for (i = 0; i < 6; i++) t += r[5 - i];
  bb = r[0] - t + r[1] + r[2] + r[3] + r[4] + r[5];
  s = t + big - big;
  sum += s;
  t -= s;
  b = t + bb;
  bb = t - b + bb;
  s = sum + big1 - big1;
  sum -= s;

  const b2 = b;
  const bb2 = bb;
  const sum2 = sum;

  sum = sum1 + sum2;
  b = b1 + b2;
  bb = Math.abs(b1) > Math.abs(b2) ? b1 - b + b2 : b2 - b + b1;
  if (b > 0.5) {
    b -= 1.0;
    sum += 1.0;
  } else if (b < -0.5) {
    b += 1.0;
    sum -= 1.0;
  }
  s = b + (bb + bb1 + bb2);
  t = b - s + bb + (bb1 + bb2);
  b = s * split;
  const t1 = b - (b - s);
  const t2 = s - t1;
  b = s * hp0;
  bb = t1 * mp1 - b + t1 * mp2 + t2 * mp1 + (t2 * mp2 + s * hp1 + t * hp0);
  s = b + bb;
  t = b - s + bb;
  return [Math.trunc(sum) & 3, s, t];
}
