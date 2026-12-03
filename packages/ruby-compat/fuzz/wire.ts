import { rbInspect, rbModName } from "../lib/object.js";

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
  | { t: "obj"; v: string };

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
  if (typeof x === "string") return { t: "str", v: x };
  if (x instanceof Uint8Array) return { t: "bytes", v: Buffer.from(x).toString("base64") };
  if (Array.isArray(x)) return { t: "arr", v: x.map(encode) };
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
    default:
      return w;
  }
}
