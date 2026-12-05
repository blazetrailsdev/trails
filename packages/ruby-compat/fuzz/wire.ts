import { b } from "../lib/string/b.js";
import { BigDecimal } from "../lib/big-decimal.js";
import { Complex } from "../lib/complex.js";
import { rbInspect, rbModName } from "../lib/object.js";
import { Range } from "../lib/range.js";
import { Rational } from "../lib/rational.js";
import { Set as RbSet } from "../lib/set.js";
import { isStruct, Struct, type StructInstance } from "../lib/struct.js";

export type Wire =
  | { t: "nil" }
  | { t: "bool"; v: boolean }
  | { t: "int"; v: string }
  | { t: "float"; v: string }
  | { t: "str"; v: string }
  | { t: "sym"; v: string }
  | { t: "bytes"; v: string }
  | { t: "arr"; v: Wire[] }
  | { t: "hash"; v: [Wire, Wire][] }
  | { t: "range"; b: Wire; e: Wire; x: boolean }
  | { t: "set"; v: Wire[] }
  | { t: "rational"; n: string; d: string }
  | { t: "complex"; re: Wire; im: Wire }
  | { t: "bigdec"; v: string }
  | { t: "struct"; m: string[]; v: Wire[] }
  | { t: "obj"; v: string };

const structClasses = new Map<string, new (...values: unknown[]) => StructInstance>();

export function children(w: Wire): Wire[] {
  switch (w.t) {
    case "arr":
    case "set":
    case "struct":
      return w.v;
    case "hash":
      return w.v.flat();
    case "range":
      return [w.b, w.e];
    case "complex":
      return [w.re, w.im];
    default:
      return [];
  }
}

export function floatWire(n: number): Wire {
  if (Number.isNaN(n)) return { t: "float", v: "NaN" };
  if (n === Infinity) return { t: "float", v: "Infinity" };
  if (n === -Infinity) return { t: "float", v: "-Infinity" };
  return { t: "float", v: Object.is(n, -0) ? "-0.0" : String(n) };
}

export function decode(w: Wire): unknown {
  switch (w.t) {
    case "nil":
      return null;
    case "bool":
      return w.v;
    case "int": {
      const b = BigInt(w.v);
      return b >= BigInt(Number.MIN_SAFE_INTEGER) && b <= BigInt(Number.MAX_SAFE_INTEGER)
        ? Number(b)
        : b;
    }
    case "float":
      return Number(w.v);
    case "str":
    case "sym":
      return w.v;
    case "bytes":
      return Uint8Array.from(Buffer.from(w.v, "base64"));
    case "arr":
      return w.v.map(decode);
    case "hash":
      return Object.fromEntries(w.v.map(([k, v]) => [String(decode(k)), decode(v)]));
    case "range":
      return new Range(decode(w.b), decode(w.e), w.x);
    case "set":
      return new RbSet(w.v.map(decode));
    case "rational":
      return new Rational(BigInt(w.n), BigInt(w.d));
    case "complex":
      return new Complex(decode(w.re), decode(w.im));
    case "bigdec":
      return new BigDecimal(w.v);
    case "struct": {
      const key = w.m.join(",");
      let klass = structClasses.get(key);
      if (!klass) structClasses.set(key, (klass = Struct.new(...w.m)));
      return new klass(...w.v.map(decode));
    }
    case "obj":
      throw new TypeError(`cannot decode opaque ${w.v}`);
  }
}

export function encode(x: unknown): Wire {
  if (x === null || x === undefined) return { t: "nil" };
  if (typeof x === "boolean") return { t: "bool", v: x };
  if (typeof x === "bigint") return { t: "int", v: String(x) };
  if (typeof x === "number") {
    return Number.isInteger(x) && !Object.is(x, -0) ? { t: "int", v: String(x) } : floatWire(x);
  }
  if (x instanceof Number) return floatWire(x.valueOf());
  if (typeof x === "string" && /[\udc80-\udcff]/u.test(x)) return encode(b(x));
  if (typeof x === "string") return { t: "str", v: x };
  if (x instanceof Uint8Array) return { t: "bytes", v: Buffer.from(x).toString("base64") };
  if (Array.isArray(x)) return { t: "arr", v: x.map(encode) };
  if (x instanceof Range) {
    return { t: "range", b: encode(x.begin), e: encode(x.end), x: x.excludeEnd };
  }
  if (x instanceof RbSet) return { t: "set", v: [...x].map(encode) };
  if (x instanceof Rational)
    return { t: "rational", n: String(x.numerator), d: String(x.denominator) };
  if (x instanceof Complex) return { t: "complex", re: encode(x.real), im: encode(x.imaginary) };
  if (x instanceof BigDecimal) return { t: "bigdec", v: x.toString() };
  if (isStruct(x)) return { t: "struct", m: x.members(), v: x.toA().map(encode) };
  if (x instanceof Map) return { t: "hash", v: [...x].map(([k, v]) => [encode(k), encode(v)]) };
  if (typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype) {
    return { t: "hash", v: Object.entries(x).map(([k, v]) => [{ t: "str", v: k }, encode(v)]) };
  }
  return { t: "obj", v: safeInspect(x) };
}

export function safeInspect(x: unknown): string {
  try {
    return rbInspect(x);
  } catch (e) {
    return `#<inspect raised ${(e as Error).message}>`;
  }
}

export function errorClass(e: unknown): string {
  if (e !== null && typeof e === "object") {
    const name = rbModName(e.constructor);
    if (name) return name;
    return e.constructor.name;
  }
  return typeof e;
}

export function wireEqual(a: Wire, b: Wire): boolean {
  if (a.t === "str" && b.t === "sym") return a.v === `:${b.v}`;
  if (a.t !== b.t) return false;
  switch (a.t) {
    case "float": {
      const x = Number(a.v);
      const y = Number((b as typeof a).v);
      return Object.is(x, y);
    }
    case "arr": {
      const bv = (b as typeof a).v;
      return a.v.length === bv.length && a.v.every((w, i) => wireEqual(w, bv[i]));
    }
    case "hash": {
      const bv = (b as typeof a).v;
      return (
        a.v.length === bv.length &&
        a.v.every(([k, v], i) => wireEqual(k, bv[i][0]) && wireEqual(v, bv[i][1]))
      );
    }
    case "set": {
      const bv = [...(b as typeof a).v];
      return (
        a.v.length === bv.length &&
        a.v.every((w) => {
          const i = bv.findIndex((o) => wireEqual(w, o));
          return i >= 0 && bv.splice(i, 1).length === 1;
        })
      );
    }
    case "struct": {
      const o = b as typeof a;
      return (
        a.m.join(",") === o.m.join(",") &&
        a.v.length === o.v.length &&
        a.v.every((w, i) => wireEqual(w, o.v[i]))
      );
    }
    case "range": {
      const o = b as typeof a;
      return a.x === o.x && wireEqual(a.b, o.b) && wireEqual(a.e, o.e);
    }
    case "complex": {
      const o = b as typeof a;
      return wireEqual(a.re, o.re) && wireEqual(a.im, o.im);
    }
    case "rational": {
      const o = b as typeof a;
      return a.n === o.n && a.d === o.d;
    }
    case "nil":
      return true;
    default:
      return a.v === (b as typeof a).v;
  }
}

export function withoutEncoding(w: Wire): Wire {
  switch (w.t) {
    case "bytes":
      return { t: "str", v: Buffer.from(w.v, "base64").toString("utf8") };
    case "arr":
      return { t: "arr", v: w.v.map(withoutEncoding) };
    case "hash":
      return { t: "hash", v: w.v.map(([k, v]) => [withoutEncoding(k), withoutEncoding(v)]) };
    case "set":
    case "struct":
      return { ...w, v: w.v.map(withoutEncoding) };
    case "range":
      return { ...w, b: withoutEncoding(w.b), e: withoutEncoding(w.e) };
    case "complex":
      return { ...w, re: withoutEncoding(w.re), im: withoutEncoding(w.im) };
    default:
      return w;
  }
}
