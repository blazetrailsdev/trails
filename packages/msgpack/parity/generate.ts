import { evaluate } from "./surfaces.js";
import {
  STREAM_FACTORIES,
  STREAM_OPTIONS,
  STREAM_READS,
  float,
  hex,
  int,
  str,
  sym,
  type Case,
  type ObjectClass,
  type Pair,
  type Spec,
  type StreamOp,
  type Surface,
} from "./value-spec.js";

export class Random {
  #state: number;

  constructor(seed: number, iteration: number) {
    this.#state = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(iteration, 0xc2b2ae35)) | 0;
    this.next();
  }

  next(): number {
    this.#state = (this.#state + 0x6d2b79f5) | 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  }

  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length - 1)];
  }

  bits(count: number): bigint {
    let n = 0n;
    for (let i = 0; i < count; i += 16) n = (n << 16n) | BigInt(this.int(0, 0xffff));
    return n & ((1n << BigInt(count)) - 1n);
  }

  bytes(length: number): Uint8Array {
    return Uint8Array.from({ length }, () => this.int(0, 255));
  }

  list<T>(max: number, make: () => T): T[] {
    return Array.from({ length: this.int(0, max) }, make);
  }
}

export interface Family {
  surfaces: readonly Surface[];
  edges: Case[];
  random(r: Random, depth?: number): Spec;
}

const NIL: Spec = { t: "nil" };
const TRUE: Spec = { t: "bool", v: "true" };
const FALSE: Spec = { t: "bool", v: "false" };

const NATIVE = ["native", "extensions"] as const;
const TIMES = ["timestamp", "extensions"] as const;
const EXTENSIONS = ["extensions"] as const;

const INTEGER_BOUNDARIES: readonly bigint[] = [
  0n,
  127n,
  128n,
  255n,
  256n,
  65535n,
  65536n,
  2n ** 32n - 1n,
  2n ** 32n,
  2n ** 53n - 1n,
  2n ** 53n,
  2n ** 53n + 1n,
  2n ** 63n - 1n,
  2n ** 63n,
  2n ** 64n - 1n,
  -1n,
  -32n,
  -33n,
  -128n,
  -129n,
  -32768n,
  -32769n,
  -(2n ** 31n),
  -(2n ** 31n) - 1n,
  -(2n ** 53n) + 1n,
  -(2n ** 53n),
  -(2n ** 53n) - 1n,
  -(2n ** 63n),
];

const OVERSIZED: readonly bigint[] = [
  2n ** 64n,
  2n ** 64n + 1n,
  2n ** 96n,
  2n ** 512n,
  -(2n ** 63n) - 1n,
  -(2n ** 64n),
  -(2n ** 512n),
];

const FLOATS = [
  "0.0",
  "-0.0",
  "1.0",
  "-1.0",
  "127.0",
  "128.0",
  "256.0",
  "65536.0",
  "4294967296.0",
  "9007199254740992.0",
  "-9007199254740992.0",
  "1.8446744073709552e+19",
  "NaN",
  "Infinity",
  "-Infinity",
  "5.0e-324",
  "-5.0e-324",
  "2.2250738585072014e-308",
  "2.225073858507201e-308",
  "1.7976931348623157e+308",
  "2.220446049250313e-16",
  "0.1",
  "1.5",
];

const LENGTHS = [0, 1, 31, 32, 255, 256, 65535, 65536];

const CHARACTERS = [
  ..."abcXYZ019 _-./\"'\\{}[]",
  "\0",
  "\n",
  "é",
  "ß",
  "€",
  "日",
  "\ufeff",
  "\uffff",
  "😀",
  "𝕏",
];

const INVALID_UTF8 = ["FF", "80", "C3", "EDA080", "EDB080", "F0908D", "C080", "F4908080", "61FF62"];

const ZONES = [
  "UTC",
  "Tokyo",
  "Eastern Time (US & Canada)",
  "Kathmandu",
  "Newfoundland",
  "Chatham Is.",
  "Kyiv",
  "America/New_York",
  "Australia/Lord_Howe",
  "Etc/UTC",
];

const PARTS = ["years", "months", "weeks", "days", "hours", "minutes", "seconds"];

const PART_SECONDS = [31556952, 2629746, 604800, 86400, 3600, 60, 1];

const OBJECTS: ObjectClass[] = [
  "ParityFromMsgpackExt",
  "ParityJsonCreate",
  "ParityUnserializable",
  "ParityMissing",
];

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const on = (surfaces: readonly Surface[], specs: Spec[]): Case[] =>
  surfaces.flatMap((surface) => specs.map((spec) => ({ surface, spec })));

const packed = (bytes: string): Spec => ({ t: "packed", bytes });

const map = (v: Pair[]): Spec => ({ t: "map", v });

const array = (...v: Spec[]): Spec => ({ t: "array", v });

const set = (...v: Spec[]): Spec => ({ t: "set", v });

const hwia = (v: Pair[]): Spec => ({ t: "hwia", v });

const date = (y: number, m: number, d: number): Spec => ({
  t: "date",
  y: String(y),
  m: String(m),
  d: String(d),
});

const datetime = (...[y, m, d, h, mi, s, ns, off]: number[]): Spec => ({
  t: "datetime",
  y: String(y),
  m: String(m),
  d: String(d),
  h: String(h),
  mi: String(mi),
  s: String(s),
  ns: String(ns),
  off: String(off),
});

const time = (sec: number | string, nsec: number, off: number): Spec => ({
  t: "time",
  sec: String(sec),
  nsec: String(nsec),
  off: String(off),
});

const twz = (sec: number, nsec: number, zone: string): Spec => ({
  t: "twz",
  sec: String(sec),
  nsec: String(nsec),
  zone,
});

const rational = (n: number | bigint, d: number | bigint): Spec => ({
  t: "rational",
  n: String(n),
  d: String(d),
});

const complex = (re: Spec, im: Spec): Spec => ({ t: "complex", re, im });

const range = (begin: Spec, end: Spec, excl: boolean): Spec => ({
  t: "range",
  begin,
  end,
  excl: excl ? "true" : "false",
});

const duration = (value: Spec, ...parts: [string, Spec][]): Spec => ({
  t: "duration",
  value,
  parts,
});

const regexp = (source: string, opts = ""): Spec => ({ t: "regexp", source, opts });

const text = (t: "uri" | "ipaddr" | "pathname" | "bigdecimal", v: string): Spec => ({ t, v });

const object = (klass: ObjectClass, v: string): Spec => ({ t: "object", class: klass, v });

const message = (p: Spec, ...h: [string, Spec][]): Spec => ({ t: "message", p, h });

const entry = (
  v: Spec,
  expiresAt: Spec = NIL,
  version: Spec = NIL,
  threshold = "Infinity",
): Spec => ({
  t: "entry",
  v,
  expiresAt,
  version,
  threshold,
});

function integer(r: Random, oversized = false): bigint {
  if (r.chance(0.5)) {
    const base = r.pick(oversized ? [...INTEGER_BOUNDARIES, ...OVERSIZED] : INTEGER_BOUNDARIES);
    const n = base + BigInt(r.int(-2, 2));
    return oversized ? n : BigInt.asIntN(64, n) === n || BigInt.asUintN(64, n) === n ? n : base;
  }
  const n = r.bits(r.int(1, oversized ? 160 : 63));
  return r.chance(0.5) ? -n : n;
}

function floating(r: Random): string {
  if (r.chance(0.3)) return r.pick(FLOATS);
  if (r.chance(0.4)) return `${integer(r)}.0`;
  const view = new DataView(new ArrayBuffer(8));
  view.setBigUint64(0, r.bits(64));
  const n = view.getFloat64(0);
  return Object.is(n, -0) ? "-0.0" : String(n);
}

function characters(r: Random, max = 12): string {
  return r.list(max, () => r.pick(CHARACTERS)).join("");
}

function utf8(r: Random): Spec {
  if (r.chance(0.1)) {
    return { t: "str", enc: "UTF-8", bytes: "61", times: String(r.pick(LENGTHS.slice(0, 6))) };
  }
  if (r.chance(0.1)) return str("a".repeat(r.int(0, 40)), "US-ASCII");
  return str(characters(r));
}

function key(r: Random): Spec {
  if (r.chance(0.2)) return sym(r.chance(0.3) ? String(r.int(0, 20)) : characters(r, 4));
  if (r.chance(0.3)) return str(String(r.int(0, 20)));
  if (r.chance(0.2)) return int(integer(r));
  if (r.chance(0.1)) return r.pick([NIL, TRUE, FALSE, array(int(1)), map([[int(1), NIL]])]);
  return str(characters(r, 4));
}

function pairs(r: Random, depth: number, value: typeof native = native): Pair[] {
  return r.list(4, () => [key(r), value(r, depth + 1)] as Pair);
}

function native(r: Random, depth = 0): Spec {
  switch (r.int(0, depth > 3 ? 5 : 8)) {
    case 0:
      return NIL;
    case 1:
      return r.pick([TRUE, FALSE]);
    case 2:
      return int(integer(r));
    case 3:
      return float(floating(r));
    case 4:
      return utf8(r);
    case 5:
      return { t: "bin", bytes: hex(r.bytes(r.int(0, 8))) };
    case 6:
      return { t: "ext", type: String(r.int(20, 126)), bytes: hex(r.bytes(r.int(0, 20))) };
    case 7:
      return { t: "array", v: r.list(4, () => native(r, depth + 1)) };
    default:
      return map(pairs(r, depth));
  }
}

function withoutExt(r: Random, depth = 0): Spec {
  const spec = native(r, depth);
  return JSON.stringify(spec).includes('"t":"ext"') ? int(integer(r)) : spec;
}

function numeric(r: Random): Spec {
  return r.chance(0.6) ? int(integer(r)) : float(floating(r));
}

function rich(r: Random, depth = 0): Spec {
  if (depth > 2 || r.chance(0.4)) return withoutExt(r, depth);
  if (r.chance(0.2)) return { t: "array", v: r.list(4, () => rich(r, depth + 1)) };
  if (r.chance(0.25)) return map(pairs(r, depth, rich));
  return EXT_FAMILIES[r.pick(COMPOSABLE)].random(r, depth);
}

function randomDate(r: Random): number[] {
  const y = r.chance(0.7) ? r.int(1500, 2100) : r.int(-4712, 9999);
  const m = r.int(1, 12);
  return [y, m, r.int(1, DAYS_IN_MONTH[m - 1])];
}

function seconds(r: Random): number {
  return r.chance(0.3)
    ? r.pick([0, -1, 2 ** 31 - 1, 2 ** 31, 2 ** 32 - 1, 2 ** 32, 2 ** 34, -(2 ** 31)]) +
        r.int(-1, 1)
    : r.int(-(2 ** 33), 2 ** 34);
}

const nanoseconds = (r: Random): number =>
  r.chance(0.3) ? r.pick([0, 1, 100, 999_999_999, 500_000_000]) : r.int(0, 999_999_999);

const offset = (r: Random): number =>
  r.chance(0.5) ? r.pick([0, 19800, 20700, -12600, 45900, -43200, 50400]) : r.int(-86399, 86399);

export const NATIVE_FAMILIES: Record<string, Family> = {
  nil: { surfaces: NATIVE, edges: on(NATIVE, [NIL]), random: () => NIL },
  bool: {
    surfaces: NATIVE,
    edges: on(NATIVE, [TRUE, FALSE]),
    random: (r) => r.pick([TRUE, FALSE]),
  },
  int: {
    surfaces: NATIVE,
    edges: [
      ...on(NATIVE, INTEGER_BOUNDARIES.map(int)),
      ...on(
        ["native"],
        INTEGER_BOUNDARIES.map((n): Spec => ({ t: "int", v: String(n), js: "bigint" })),
      ),
      ...on(NATIVE, [int(2n ** 64n), int(-(2n ** 63n) - 1n)]),
    ],
    random: (r) =>
      r.chance(0.3)
        ? { t: "int", v: String(integer(r)), js: "bigint" }
        : int(integer(r, r.chance(0.2))),
  },
  float: {
    surfaces: NATIVE,
    edges: [
      ...on(["native"], FLOATS.map(float)),
      ...on(["native"], [int(0), int(1), int(127), int(256), int(2n ** 53n)]),
      ...on(["float32"], ["1.5", "0.0", "-0.0", "0.1", "NaN", "Infinity"].map(float)),
      ...on(["float32"], [int(1)]),
    ],
    random: (r) => float(floating(r)),
  },
  str: {
    surfaces: NATIVE,
    edges: [
      ...on(
        ["native"],
        LENGTHS.map((n): Spec => ({ t: "str", enc: "UTF-8", bytes: "61", times: String(n) })),
      ),
      ...on(
        ["native"],
        [
          ["C3A9", 16],
          ["E282AC", 11],
          ["F09F9880", 8],
          ["C3A9", 128],
          ["F09F9880", 16384],
        ].map(([bytes, n]): Spec => ({
          t: "str",
          enc: "UTF-8",
          bytes: String(bytes),
          times: String(n),
        })),
      ),
      ...on(NATIVE, [str("abc"), str("é"), str("€"), str("😀"), str("\ufeffa"), str("\0")]),
      ...on(NATIVE, [str("abc", "US-ASCII"), str("", "US-ASCII"), str("abc", "ASCII-8BIT")]),
      ...on(NATIVE, [str(":"), str(":abc"), str(":)"), str("::1")]),
      ...on(
        ["native"],
        INVALID_UTF8.map((bytes): Spec => ({ t: "str", enc: "UTF-8", bytes })),
      ),
      ...on(["native"], [{ t: "str", enc: "US-ASCII", bytes: "80" }]),
      ...on(
        ["native"],
        INVALID_UTF8.map((bytes) => packed(`A${bytes.length / 2}${bytes}`)),
      ),
    ],
    random: utf8,
  },
  bin: {
    surfaces: NATIVE,
    edges: [
      ...on(
        ["native"],
        LENGTHS.map((n): Spec => ({ t: "bin", bytes: "FF", times: String(n) })),
      ),
      ...on(NATIVE, [{ t: "bin", bytes: "00FF80C328" }]),
    ],
    random: (r) => ({ t: "bin", bytes: hex(r.bytes(r.int(0, 300))) }),
  },
  array: {
    surfaces: NATIVE,
    edges: [
      ...on(
        ["native"],
        [0, 1, 15, 16, 65535, 65536].map(
          (n): Spec => ({ ...array(NIL), times: String(n) }) as Spec,
        ),
      ),
      ...on(
        ["native"],
        [1, 126, 127, 128, 129, 1000].map((n): Spec => ({
          t: "nest",
          depth: String(n),
          v: int(1),
        })),
      ),
      ...on(NATIVE, [
        array(NIL, TRUE, FALSE, int(-1), float("1.0"), str("a"), { t: "bin", bytes: "FF" }),
        array(array(), map([]), array(map([[str("a"), array(int(1))]]))),
        array(int(1), float("1.0")),
      ]),
    ],
    random: (r) =>
      r.chance(0.1)
        ? { t: "nest", depth: String(r.int(1, 140)), v: withoutExt(r, 3) }
        : { t: "array", v: r.list(20, () => withoutExt(r, 1)) },
  },
  map: {
    surfaces: NATIVE,
    edges: [
      ...on(
        ["native"],
        [0, 1, 15, 16, 65535, 65536].map((n): Spec => ({ t: "map", v: [], times: String(n) })),
      ),
      ...on(NATIVE, [
        map([
          [str("2"), int(1)],
          [str("1"), int(2)],
        ]),
        map([
          [int(2), str("a")],
          [int(1), str("b")],
          [str("1"), str("c")],
        ]),
        map([
          [str("b"), NIL],
          [str("10"), NIL],
          [str("9"), NIL],
          [str("a"), NIL],
        ]),
        map([
          [str("a"), int(1)],
          [sym("1"), int(2)],
        ]),
        map([[NIL, int(1)]]),
        map([
          [TRUE, int(1)],
          [FALSE, int(0)],
        ]),
        map([[array(int(1), int(2)), str("array")]]),
        map([[map([[str("a"), int(1)]]), str("map")]]),
        map([[float("1.0"), str("float")]]),
        map([
          [int(1), str("int")],
          [float("1.0"), str("float")],
        ]),
        map([[{ t: "bin", bytes: "FF" }, str("bin")]]),
        map([[str("__proto__"), int(1)]]),
        map([[str("a"), map([[str("2"), map([[str("1"), NIL]])]])]]),
      ]),
    ],
    random: (r) => map(r.list(20, () => [key(r), withoutExt(r, 1)] as Pair)),
  },
  ext: {
    surfaces: ["native"],
    edges: on(
      ["native"],
      [
        ...[0, 1, 2, 3, 4, 5, 8, 15, 16, 17, 255, 256].map((n): Spec => ({
          t: "ext",
          type: "1",
          bytes: "AB".repeat(n),
        })),
        { t: "ext", type: "-1", bytes: "00" },
        { t: "ext", type: "-128", bytes: "00" },
        { t: "ext", type: "127", bytes: "00" },
        { t: "ext", type: "128", bytes: "00" },
      ],
    ),
    random: (r) => ({
      t: "ext",
      type: String(r.int(-128, 127)),
      bytes: hex(r.bytes(r.int(0, 20))),
    }),
  },
};

const COMPOSABLE = Array.from({ length: 19 }, (_, type) => String(type));

export const EXT_FAMILIES: Record<string, Family> = {
  "0": {
    surfaces: EXTENSIONS,
    edges: [
      ...on(NATIVE, [sym("abc"), sym("é😀"), sym("needs quoting"), sym(":"), sym("")]),
      ...on(EXTENSIONS, [
        str("abc"),
        sym("1"),
        { ...array(sym("same")), times: "300" } as Spec,
        ...[31, 32, 255, 256, 65536].map((n): Spec => ({
          t: "sym",
          bytes: "61",
          times: String(n),
        })),
        map([
          [sym("a"), int(1)],
          [str("a"), int(2)],
        ]),
      ]),
    ],
    random: (r) =>
      r.chance(0.1)
        ? ({ ...array(sym(characters(r))), times: String(r.int(1, 40)) } as Spec)
        : sym(characters(r)),
  },
  "1": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [...OVERSIZED, 2n ** 64n - 1n, -(2n ** 63n)].map(int)),
    random: (r) => int(integer(r, true)),
  },
  "2": {
    surfaces: EXTENSIONS,
    edges: on(
      EXTENSIONS,
      [
        "0",
        "-0",
        "1",
        "-1",
        "0.1",
        "1.5e-20",
        "9876543210.0123456789",
        "123456789",
        "1234567890",
        "1000000000",
        "1e1000",
        "1e-1000",
        "1.0000000000000000000000000000000000001",
        `0.${"123456789".repeat(12)}`,
        "00001.10000",
        "NaN",
        "Infinity",
        "-Infinity",
      ].map((v) => text("bigdecimal", v)),
    ),
    random: (r) => {
      const digits = (max: number) => r.list(max, () => String(r.int(0, 9))).join("");
      const exponent = r.chance(0.5) ? `e${r.int(-60, 60)}` : "";
      return text(
        "bigdecimal",
        `${r.pick(["", "-"])}${r.int(0, 9)}${digits(30)}.${r.int(0, 9)}${digits(30)}${exponent}`,
      );
    },
  },
  "3": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      rational(0, 1),
      rational(0, -5),
      rational(1, 3),
      rational(1, -3),
      rational(2, 4),
      rational(5, 1),
      rational(2n ** 53n + 1n, 2n ** 60n),
      rational(-(2n ** 70n), 3),
      rational(1, 2n ** 80n),
    ]),
    random: (r) => rational(integer(r, r.chance(0.2)), integer(r, r.chance(0.2)) || 1n),
  },
  "4": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      complex(int(1), int(0)),
      complex(int(1), int(-1)),
      complex(float("1.0"), float("0.0")),
      complex(float("-0.0"), float("-0.0")),
      complex(int(1), float("1.0")),
      complex(int(2n ** 53n + 1n), int(-(2n ** 60n))),
      complex(int(2n ** 70n), int(0)),
      complex(rational(1, 2), float("1.5")),
    ]),
    random: (r) => complex(numeric(r), numeric(r)),
  },
  "5": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      datetime(1999, 12, 31, 12, 34, 56, 789_000_000, -43200),
      datetime(2000, 1, 1, 0, 0, 0, 0, 0),
      datetime(2000, 1, 1, 24, 0, 0, 0, 0),
      datetime(1999, 12, 31, 23, 59, 59, 999_999_999, 0),
      datetime(2000, 1, 1, 0, 0, 0, 1, 19800),
      datetime(2000, 1, 1, 0, 0, 0, 120, 20700),
      datetime(2000, 1, 1, 0, 0, 0, 0, 50400),
      datetime(2000, 1, 1, 0, 0, 0, 0, -12600),
      datetime(1582, 10, 15, 0, 0, 0, 0, 0),
      datetime(1582, 10, 4, 0, 0, 0, 0, 0),
      datetime(1582, 10, 10, 0, 0, 0, 0, 0),
      datetime(0, 1, 1, 0, 0, 0, 0, 0),
      datetime(-4712, 1, 1, 12, 0, 0, 0, 0),
      datetime(1999, 12, 31, 0, 0, 0, 0, 0),
      datetime(2001, 2, 29, 0, 0, 0, 0, 0),
    ]),
    random: (r) =>
      datetime(
        ...randomDate(r),
        r.int(0, 23),
        r.int(0, 59),
        r.int(0, 59),
        nanoseconds(r),
        offset(r),
      ),
  },
  "6": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      date(1999, 12, 31),
      date(1970, 1, 1),
      date(1582, 10, 15),
      date(1582, 10, 4),
      ...["C70506CE00231518", "C70506CE00231519", "D40600", "D506CCFF"].map(packed),
      date(1582, 10, 10),
      date(1500, 2, 29),
      date(0, 1, 1),
      date(-1, 1, 1),
      date(-4712, 1, 1),
      date(2000, 2, 29),
      date(1900, 2, 29),
      date(2001, 2, 29),
      date(9999, 12, 31),
      date(-271820, 1, 1),
      date(275760, 9, 13),
      date(275760, 9, 14),
      date(1000000, 1, 1),
    ]),
    random: (r) => date(...(randomDate(r) as [number, number, number])),
  },
  "7": {
    surfaces: TIMES,
    edges: on(TIMES, [
      time(0, 0, 0),
      time(946684800, 0, 0),
      time(2 ** 32 - 1, 0, 0),
      time(2 ** 32, 1, 0),
      time(2 ** 34 - 1, 999_999_999, 0),
      time(2 ** 34, 0, 0),
      time(-1, 0, 0),
      time(-1, 999_999_999, 0),
      time(2 ** 31, 0, 0),
      time(253402300800, 0, 0),
      time(1, 100, 19800),
      time(1, 123_456_000, -12600),
      time(946684800, 0, 50400),
      time(-62135596800, 0, 0),
      time("8640000000001", 0, 0),
    ]),
    random: (r) => time(seconds(r), nanoseconds(r), offset(r)),
  },
  "8": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      twz(946684800, 0, "UTC"),
      twz(946684800, 0, "Tokyo"),
      twz(1710053999, 0, "Eastern Time (US & Canada)"),
      twz(1710054000, 0, "Eastern Time (US & Canada)"),
      twz(1730613599, 0, "Eastern Time (US & Canada)"),
      twz(1730613600, 0, "Eastern Time (US & Canada)"),
      twz(1712415600, 789_000_000, "Australia/Lord_Howe"),
      twz(1, 5, "Kathmandu"),
      twz(-1, 999_999_999, "Newfoundland"),
    ]),
    random: (r) => twz(seconds(r), nanoseconds(r), r.pick(ZONES)),
  },
  "9": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      ...ZONES.map((name): Spec => ({ t: "timezone", name })),
      packed("C70A09546F6B796F2F4E6F6E65"),
      packed("C7040941424344"),
    ]),
    random: (r) => ({ t: "timezone", name: r.pick(ZONES) }),
  },
  "10": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      ...PARTS.map((part, i) => duration(int(PART_SECONDS[i]), [part, int(1)])),
      duration(int(0), ["seconds", int(0)]),
      duration(int(0)),
      duration(int(-86400), ["days", int(-1)]),
      duration(float("7200.0"), ["hours", float("2.0")]),
      duration(float("5400.0"), ["hours", float("1.5")]),
      duration(float("0.0"), ["seconds", float("0.0")]),
      duration(float("1.5"), ["seconds", float("1.5")]),
      duration(rational(1, 3), ["seconds", rational(1, 3)]),
      duration(int(2716146), ["months", int(1)], ["days", int(1)]),
      duration(int(2716146), ["days", int(1)], ["months", int(1)]),
      duration(int(10), ["years", int(3)]),
    ]),
    random: (r) => {
      const parts = PARTS.filter(() => r.chance(0.4)).map((part): [string, Spec] => [
        part,
        r.chance(0.8) ? int(r.int(-50, 50)) : numeric(r),
      ]);
      return duration(numeric(r), ...parts);
    },
  },
  "11": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      range(int(1), int(2), false),
      range(int(1), int(2), true),
      range(int(1), NIL, false),
      range(NIL, int(2), true),
      range(NIL, NIL, false),
      range(int(2), int(1), false),
      range(float("1.0"), float("2.5"), false),
      range(str("a"), str("z"), false),
      range(str("a"), str("z"), true),
      range(date(2000, 1, 1), date(2000, 12, 31), false),
      range(rational(1, 2), int(3), true),
      range(time(0, 0, 0), time(1, 0, 0), false),
      range(sym("a"), sym("z"), false),
      range(int(1), str("a"), false),
      range(int(1), float("NaN"), false),
    ]),
    random: (r) => {
      const end = r.pick<(r: Random) => Spec>([
        numeric,
        utf8,
        EXT_FAMILIES["6"].random,
        EXT_FAMILIES["7"].random,
      ]);
      const open = r.int(0, 9);
      return range(open === 0 ? NIL : end(r), open === 1 ? NIL : end(r), r.chance(0.5));
    },
  },
  "12": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      set(),
      set(int(1)),
      array(int(1)),
      set(int(3), int(1), int(2)),
      set(int(1), int(1)),
      set(int(1), float("1.0")),
      set(float("1.0"), float("1.0")),
      set(str("a"), str("a")),
      set(array(int(1)), array(int(1))),
      set(rational(1, 2), rational(1, 2)),
      set(text("pathname", "a"), text("pathname", "a")),
      set(range(int(1), int(2), false), range(int(1), int(2), false)),
      set(range(float("1.0"), float("2.0"), false), range(float("1.0"), float("2.0"), false)),
      set(str("a"), { t: "safebuffer", v: "a", safe: "true" }),
      set({ t: "safebuffer", v: "a", safe: "true" }, { t: "bin", bytes: "61" }),
      set({ t: "safebuffer", v: "é", safe: "true" }, { t: "bin", bytes: "C3A9" }),
      set(text("uri", "http://example.com"), text("bigdecimal", "1")),
      set(NIL, TRUE, int(2), str("three"), sym("four"), date(2000, 1, 1)),
      set(set(int(1)), set(int(1))),
    ]),
    random: (r, depth = 0) => ({ t: "set", v: r.list(6, () => rich(r, depth + 1)) }),
  },
  "13": {
    surfaces: EXTENSIONS,
    edges: on(
      EXTENSIONS,
      [
        "https://user:pw@example.com:8443/a/b;c?x=1&y=2#frag",
        "http://example.com",
        "http://@example.com/",
        "http://example.com:80/",
        "https://example.com:443",
        "http://example.com/?q",
        "http://example.com/?",
        "http://example.com/#",
        "http://example.com?q=1",
        "//example.com/a",
        "/a/b",
        "",
        "mailto:a@example.com",
        "ftp://example.com/a;type=i",
        "file:///etc/hosts",
        "urn:isbn:0451450523",
        "HTTP://EXAMPLE.com/A",
        "http://[::1]:3000/",
        "http://example.com/é",
        "http://example.com/a%20b",
        "http://example.com/a b",
      ].map((v) => text("uri", v)),
    ),
    random: (r) => {
      const word = () => r.list(6, () => r.pick([..."abcXYZ019-_.~"])).join("");
      const optional = (value: string) => (r.chance(0.4) ? value : "");
      return text(
        "uri",
        `${r.pick(["http", "https", "ftp", "custom"])}://${optional(`u${word()}@`)}h${word()}.test` +
          optional(`:${r.pick([80, 443, 21, r.int(1, 65535)])}`) +
          `/${word()}${optional(`/${word()}`)}${optional(`?${word()}=${word()}`)}${optional(`#${word()}`)}`,
      );
    },
  },
  "14": {
    surfaces: EXTENSIONS,
    edges: on(
      EXTENSIONS,
      [
        "127.0.0.1",
        "1.1.1.1/16",
        "0.0.0.0",
        "0.0.0.0/0",
        "255.255.255.255",
        "10.0.0.1/32",
        "::",
        "::/0",
        "::1",
        "ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff",
        "1:1:1:1:1:1:1:1/64",
        "1:2::3/128",
        "::ffff:1.2.3.4",
        "::1.2.3.4",
        "fe80::1%eth0",
        "2001:db8::/32",
        "1:0:0:2:0:0:0:3",
      ].map((v) => text("ipaddr", v)),
    ),
    random: (r) => {
      const v6 = r.chance(0.5);
      const address = v6
        ? Array.from({ length: 8 }, () => (r.chance(0.4) ? 0 : r.int(0, 65535)).toString(16)).join(
            ":",
          )
        : Array.from({ length: 4 }, () => r.int(0, 255)).join(".");
      return text("ipaddr", r.chance(0.5) ? address : `${address}/${r.int(0, v6 ? 128 : 32)}`);
    },
  },
  "15": {
    surfaces: EXTENSIONS,
    edges: on(
      EXTENSIONS,
      ["", "a", "a/b", "/", "/a/b", "a/", "a//b", ".", "..", "./a/../b", "é/日", ":a"].map((v) =>
        text("pathname", v),
      ),
    ),
    random: (r) =>
      text("pathname", r.list(8, () => r.pick(["a", "b", "/", ".", "..", "é", " "])).join("")),
  },
  "16": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      ...["", "m", "i", "x", "mi", "mx", "ix", "mix"].map((opts) => regexp("a.b", opts)),
      ...[
        "",
        "^a$",
        "[]a]",
        "[^\\]]",
        "((a)(b))",
        "(?<name>a)",
        "a/b",
        "a\\/b",
        "é日",
        "(?i:a)",
      ].map((source) => regexp(source)),
      ...["(?:a)", "(?:a)(?:b)", "(?m:a)", "\\Aa\\z", "\\h", "\n", "(?<!a)b"].map((source) =>
        regexp(source),
      ),
    ]),
    random: (r) =>
      regexp(
        r
          .list(5, () => r.pick(["a", ".", "\\d+", "[a-z]*", "(b)", "(?:c|d)?", "é", "\\/"]))
          .join(""),
        r.pick(["", "m", "i", "mi"]),
      ),
  },
  "17": {
    surfaces: EXTENSIONS,
    edges: on(EXTENSIONS, [
      hwia([]),
      hwia([
        [str("a"), TRUE],
        [str("b"), int(2)],
      ]),
      map([
        [str("a"), TRUE],
        [str("b"), int(2)],
      ]),
      hwia([
        [sym("a"), int(1)],
        [str("a"), int(2)],
      ]),
      hwia([
        [str("2"), int(1)],
        [str("1"), int(2)],
      ]),
      hwia([[int(1), int(2)]]),
      hwia([
        [str("a"), int(1)],
        [sym("1"), int(2)],
      ]),
      ...[(v: Spec) => v, (v: Spec) => array(v), (v: Spec) => map([[str("m"), v]])].map((inside) =>
        hwia([
          [
            str("a"),
            inside(
              map([
                [str("2"), int(1)],
                [str("1"), int(2)],
              ]),
            ),
          ],
        ]),
      ),
      hwia([
        [
          NIL,
          map([
            [str(""), NIL],
            [sym("1"), NIL],
          ]),
        ],
      ]),
      hwia([[str("a"), map([[sym("b"), int(1)]])]]),
      hwia([[str("a"), hwia([[str("b"), date(2000, 1, 1)]])]]),
      hwia([[str("a"), array(map([[str("b"), int(1)]]))]]),
      hwia([[str("a"), set(int(1))]]),
      { t: "hwia", v: [[str("a"), int(1)]], default: int(5) },
      { t: "hwia", v: [[str("a"), int(1)]], proc: "true" },
    ]),
    random: (r, depth = 0) => hwia(pairs(r, depth, rich)),
  },
  "18": {
    surfaces: EXTENSIONS,
    edges: on(
      EXTENSIONS,
      (["true", "false"] as const).flatMap((safe) =>
        ["", "a", "Mäßig", "<b>", ":a"].map((v): Spec => ({ t: "safebuffer", v, safe })),
      ),
    ),
    random: (r) => ({
      t: "safebuffer",
      v: characters(r),
      safe: r.chance(0.8) ? "true" : "false",
    }),
  },
  "127": {
    surfaces: ["error", "fallback"],
    edges: [
      ...on(
        ["extensions", "error", "fallback"],
        OBJECTS.flatMap((klass) => [
          object(klass, "foo"),
          array(object(klass, "foo")),
          set(object(klass, "")),
        ]),
      ),
      ...on(
        ["extensions", "error", "fallback"],
        [
          "C7007F",
          "C70003",
          "C70009",
          "D47F02",
          "D47F00",
          "D41300",
          "D47E01",
          "D4FF00",
          "D48000",
          "C70112FF",
        ].map(packed),
      ),
      ...on(["native"], ["D47F02", "D4FF00", "D40061"].map(packed)),
      ...on(["error", "fallback"], [{ t: "ext", type: "1", bytes: "00" }]),
    ],
    random: (r) => {
      const inner = object(r.pick(OBJECTS), characters(r, 5));
      return r.pick([
        inner,
        array(inner),
        set(inner),
        hwia([[str("a"), inner]]),
        range(NIL, NIL, true),
      ]);
    },
  },
};

const HEADERS: [string, Spec][] = [
  ["k", message(str("key"))],
  ["i", str("key-id")],
  ["c", TRUE],
  ["iv", { t: "bin", bytes: "000102030405060708090A0B" }],
  ["at", { t: "bin", bytes: "F0F1F2F3F4F5F6F7F8F9FAFBFCFDFEFF" }],
  ["e", str("UTF-8")],
];

const SERIALIZED: Spec[] = [
  NIL,
  int(1),
  float("1.0"),
  str("a"),
  str(""),
  { t: "bin", bytes: "FF80" },
  array(int(1), str("a"), sym("b")),
  map([[str("a"), date(2000, 1, 1)]]),
];

export const LAYER_FAMILIES: Record<string, Family> = {
  serializer: {
    surfaces: ["serializer"],
    edges: on(
      ["serializer"],
      [
        ...SERIALIZED,
        object("ParityFromMsgpackExt", "foo"),
        packed("CC8001"),
        packed("01"),
        packed("CC81C0"),
        packed("CC80"),
        packed("CC800101"),
        packed(""),
      ],
    ),
    random: (r) => rich(r),
  },
  cache: {
    surfaces: ["cache"],
    edges: on(
      ["cache"],
      [
        ...SERIALIZED,
        ...OBJECTS.map((klass) => object(klass, "foo")),
        ...OBJECTS.map((klass) => entry(object(klass, "foo"))),
        entry(int(1)),
        entry(NIL),
        entry(str("a"), float("1735689600.0")),
        entry(str("a"), float("1735689600.5"), str("v1")),
        entry(str("a"), NIL, str("v1")),
        entry(FALSE, NIL, str("")),
      ],
    ),
    random: (r) =>
      r.chance(0.5)
        ? rich(r)
        : entry(rich(r), r.pick([NIL, float(`${r.int(0, 2 ** 31)}.5`)]), r.pick([NIL, utf8(r)])),
  },
  coder: {
    surfaces: ["coder"],
    edges: on(
      ["coder"],
      [
        entry(int(1)),
        entry(NIL),
        entry(int(1), float("1735689600.5")),
        entry(int(1), NIL, str("v1")),
        entry(int(1), NIL, str("")),
        entry(int(1), float("1735689600.0"), str("é")),
        entry(int(1), NIL, { t: "bin", bytes: "FF" }),
        entry(int(1), NIL, str("abc", "US-ASCII")),
        entry(str("a")),
        entry(sym("a")),
        entry(str("é")),
        entry(str("a", "US-ASCII")),
        entry({ t: "bin", bytes: "FF" }),
        entry(object("ParityFromMsgpackExt", "foo")),
        entry(object("ParityUnserializable", "foo")),
        ...["99", "100", "101"].map((threshold) =>
          entry({ t: "str", enc: "UTF-8", bytes: "61", times: "100" }, NIL, NIL, threshold),
        ),
        ...["104", "105", "106"].map((threshold) =>
          entry({ ...array(NIL), times: "100" } as Spec, NIL, str("v1"), threshold),
        ),
        entry(str("abc"), NIL, NIL, "0.0"),
      ],
    ),
    random: (r) =>
      entry(rich(r), r.pick([NIL, float(`${r.int(0, 2 ** 31)}.5`)]), r.pick([NIL, utf8(r)])),
  },
  encryption: {
    surfaces: ["encryption"],
    edges: on(
      ["encryption"],
      [
        message(NIL),
        message(str("payload")),
        message({ t: "bin", bytes: "807F00FF" }),
        ...HEADERS.map((header) => message(str("p"), header)),
        packed("CC8082A170A170A16881D5006976C40C000102030405060708090A0B"),
        packed("CC8082A170A170A16881D4006B82A170A16BA16881D40065A55554462D38"),
        message({ t: "bin", bytes: "FF80" }, ...HEADERS),
        message(str("p"), ["n", int(1)], ["f", float("1.0")], ["d", text("bigdecimal", "1.5")]),
        message(str("p"), ["k", message(str("key"), ["k", message(str("deep"))])]),
        message(str("p"), ["bad", array(int(1))]),
        message(int(1)),
        str("not a message"),
        NIL,
        packed("CC8080"),
        packed("CC8081A17001"),
        packed("CC8081A170A161"),
        packed("CC80C0"),
        packed("01"),
      ],
    ),
    random: (r) =>
      message(
        r.pick<Spec>([utf8(r), { t: "bin", bytes: hex(r.bytes(r.int(0, 40))) }]),
        ...HEADERS.filter(() => r.chance(0.4)),
        ...(r.chance(0.3) ? ([["n", numeric(r)]] as [string, Spec][]) : []),
      ),
  },
};

const CORRUPTED = [
  "C70007",
  "C7030A0101",
  "C7050A0191A161",
  "D40C01",
  "D50CA161",
  "D40380",
  "D403C0",
  "D50301C0",
  "C70304A16101",
  "D504C0C0",
  "D50480C0",
  "C70604A331406901",
  "D506A161",
  "D406FF",
  "C703070000C3",
  "C70307000080",
  "C703070080C0",
  "C707070000CE00015180",
  "C70707000000A141",
  "C706070000A34E6F70",
  "D708000000A44E6F7065",
  "C70B05CACE00256859000000000000",
  "C7030B0102C0",
  "C7040B01A161C2",
  "C70A0B93010203C0C2",
  "D40E01",
  "C7060EA5312E322E33",
  "D50D1020",
  "C7020DC3A9",
  "D5102861",
  "C70510283F6B3A29",
  "C70910283F3C6E29613E6229",
  "C70C10283F2D6D69783A5B622D615D29",
  "C71610283F6D692D783A2E29283F3A637C64293F5C642B612E",
  "D710283F692D2D783A29",
  "D810283F2D6D69783A283F3E637C64293F29",
  "D510283F",
  "C71307D3FFFFFFFE0B85EE54C0CE2317434C",
  "C71405CE00241AFB161128CE01896459CE03B9ACD8E80C",
  "C71A05CE00246DAC061811CE029A8205CE0BEBC200CDB53701",
  "C72008CF000001BE6B28CE051BEACF00B0416D65726963",
  "D50C80",
  "C7070231383A2D305F30",
  "C71103C70D04010100",
  "C71103C70D0401020307",
  "C7050ED512A161",
  "C7120ACB406000000000000097C040FAC0C0D0DDFE",
  "C71508CF000000023D8CFD5E01A3293D00",
  "C7080912C2A74DC3A4C383",
  "C7060231383A302E20",
  "C70D0BC70307000000C76A03070100",
  "C70C0CC40830F617C0A6EC7BAF",
  "C70E03CE4B8D30CFC50000",
  "C70403A33A3A3A",
  "C7030F613A3A",
  "C70B10282F2D6D69783A61623B29",
  "C7120700CA3F000000CA3F00000000",
  "C71107D3FFFFFEB35595BECE19CA8CD1CEC8",
  "C7140535003680E903",
  "D40200",
  "D400FF",
];

const PAYLOAD_LIMIT = 2000;

function payload(r: Random): Uint8Array {
  const families = { ...NATIVE_FAMILIES, ...EXT_FAMILIES };
  for (;;) {
    const family = families[r.pick(Object.keys(families))];
    const spec = r.chance(0.3) ? r.pick(family.edges).spec : family.random(r);
    const text = JSON.stringify(spec);
    if (text.length > PAYLOAD_LIMIT || /"(?:times|depth)":/.test(text)) continue;
    const { bytes } = evaluate({ surface: "extensions", spec });
    if (bytes !== undefined && bytes.length <= PAYLOAD_LIMIT) return Buffer.from(bytes, "base64");
  }
}

function corrupted(r: Random, source: Uint8Array): Uint8Array {
  let bytes = [...source];
  for (let edits = r.int(1, 3); edits > 0; edits--) {
    const at = r.int(0, Math.max(0, bytes.length - 1));
    switch (r.int(0, 4)) {
      case 0:
        bytes = bytes.slice(0, at);
        break;
      case 1:
        bytes[at] = r.int(0, 255);
        break;
      case 2:
        bytes.splice(at, 0, r.int(0, 255));
        break;
      case 3:
        bytes.splice(at, 1);
        break;
      default:
        bytes[at] = (bytes[at] ?? 0) ^ (1 << r.int(0, 7));
    }
  }
  return Uint8Array.from(bytes);
}

function chunks(r: Random, bytes: Uint8Array): string[] {
  const cut: string[] = [];
  for (let at = 0; at < bytes.length;) {
    const size = r.int(1, r.pick([2, 8, Math.max(1, bytes.length >> 1)]));
    cut.push(hex(bytes.subarray(at, at + size)));
    at += size;
  }
  return cut;
}

function streamed(r: Random): Spec {
  const source = r.chance(0.3) ? corrupted(r, payload(r)) : payload(r);
  const cut = chunks(r, source);
  const read = (): StreamOp => [r.pick(STREAM_READS)];
  const spec = {
    t: "stream",
    factory: r.pick(STREAM_FACTORIES),
    opts: STREAM_OPTIONS.filter(() => r.chance(0.25)),
  } as const;
  if (r.chance(0.3)) {
    return { ...spec, io: cut, ops: Array.from({ length: r.int(1, 5) }, read) };
  }
  const ops = cut.flatMap((bytes): StreamOp[] => [
    ["feed", bytes],
    ...(r.chance(0.5) ? [read()] : []),
  ]);
  return { ...spec, ops: [...ops, ["read"], ["read"]] };
}

const stream = (ops: StreamOp[], rest: object = {}): Spec => ({
  t: "stream",
  factory: "extensions",
  opts: [],
  ops,
  ...rest,
});

export const BYTE_FAMILIES: Record<string, Family> = {
  corrupt: {
    surfaces: ["native", "timestamp", "extensions", "error", "fallback", "serializer", "cache"],
    edges: on(["extensions"], CORRUPTED.map(packed)),
    random: (r) => packed(hex(corrupted(r, payload(r)))),
  },
  stream: {
    surfaces: ["stream"],
    edges: on(
      ["stream"],
      [
        stream([["feed", "93"], ["read"], ["feed", "0102"], ["read"], ["feed", "03"], ["read"]]),
        stream([["feed", "D9"], ["read"], ["feed", "0361"], ["read"], ["feed", "6263"], ["read"]]),
        stream([["feed", "C70A03"], ["read"], ["feed", "01"], ["read"], ["feed", "02"], ["read"]]),
        stream([["feed", "0102"], ["full_unpack"], ["read"]]),
        stream([
          ["feed", "920102C003"],
          ["read_array_header"],
          ["skip"],
          ["read"],
          ["skip_nil"],
          ["read"],
        ]),
        stream([["feed", "81A16101"], ["read_map_header"], ["read"], ["read"], ["read"]]),
        stream([["feed", "01"], ["read_array_header"], ["read_map_header"], ["read"]]),
        stream([["feed", "010203A2"], ["each"], ["feed", "6162"], ["each"]]),
        stream([["feed", "92A161"], ["read"], ["reset"], ["feed", "02"], ["read"]]),
        stream([["read"], ["each"], ["read"]], { io: ["93", "01", "02", "03", "04", "A1"] }),
        stream([["full_unpack"], ["read"]], { io: ["01", "02"] }),
        stream([["feed", "81A16191A162"], ["read"]], { opts: ["symbolize_keys", "freeze"] }),
        stream([["feed", "81C40161C3"], ["read"]], { opts: ["symbolize_keys"] }),
        stream([["feed", "81A1FFC3"], ["read"]], { opts: ["symbolize_keys"] }),
        stream([["feed", "D4F000C70010"], ["read"], ["read"]], { opts: ["allow_unknown_ext"] }),
      ],
    ),
    random: streamed,
  },
};

export const FAMILIES: Record<string, Family> = {
  ...NATIVE_FAMILIES,
  ...EXT_FAMILIES,
  ...LAYER_FAMILIES,
  ...BYTE_FAMILIES,
};

export interface Generated extends Case {
  family: string;
  iteration: number;
}

export function* generate(
  seed: number,
  iterations: number,
  only?: string,
  { shard, shards } = { shard: 1, shards: 1 },
): Generator<Generated> {
  const names = only === undefined ? Object.keys(FAMILIES) : [only];
  const edges = names.flatMap((family) => {
    if (!Object.hasOwn(FAMILIES, family)) {
      throw new Error(`no family ${family}; one of ${Object.keys(FAMILIES).join(", ")}`);
    }
    return FAMILIES[family].edges.map((kase) => ({ ...kase, family }));
  });
  for (let iteration = shard - 1; iteration < iterations; iteration += shards) {
    if (iteration < edges.length) {
      yield { ...edges[iteration], iteration };
      continue;
    }
    const r = new Random(seed, iteration);
    const family = r.pick(names);
    const { surfaces, random } = FAMILIES[family];
    yield { family, iteration, surface: r.pick(surfaces), spec: random(r) };
  }
}
