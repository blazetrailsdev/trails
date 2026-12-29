/** @internal */
export function columnText(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "number") return String(value);
  const [mantissa, exponent] = value.toExponential(14).split("e");
  const exp = Number(exponent);
  if (value !== 0 && Number.isFinite(value) && (exp < -4 || exp >= 15)) {
    const m = String(Number(mantissa));
    const sign = exp < 0 ? "-" : "+";
    return `${m.includes(".") ? m : `${m}.0`}e${sign}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  const text = String(Number(value.toPrecision(15)));
  return /^-?\d+$/.test(text) ? `${text}.0` : text;
}

const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

/** @internal */
export function columnIntegers(row: unknown[]): unknown[] {
  for (let i = 0; i < row.length; i++) {
    const value = row[i];
    if (typeof value === "bigint" && value >= MIN_SAFE && value <= MAX_SAFE) row[i] = Number(value);
  }
  return row;
}
