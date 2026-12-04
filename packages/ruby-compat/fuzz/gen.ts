import { floatWire, type Wire } from "./wire.js";

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Gen {
  edges: Wire[];
  sample(r: () => number): Wire;
}

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const intBetween = (r: () => number, lo: number, hi: number) =>
  lo + Math.floor(r() * (hi - lo + 1));

const STRING_EDGES = [
  "",
  " ",
  "  a  ",
  " ",
  "　",
  "\t\n\r\v\f",
  "\0",
  "a",
  "A",
  "abc",
  "ABC",
  "hello world",
  "ß",
  "ǅ",
  "ﬀ",
  "İ",
  "ı",
  "é",
  "é",
  "Ω",
  "ΣΑΣ",
  "😀",
  "a😀b",
  "1",
  "-1",
  "1.5",
  "0x1A",
  "1_000",
  "1e5",
  " 42 ",
  "nil",
  "true",
  '"quoted"',
  "back\\slash",
  "#{x}",
];
const CHARSETS = {
  ascii: Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)),
  alpha: [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"],
  digits: [..."0123456789"],
  unicode: [..."aZ09 _-.\t\n ßǅéÉΣσςИиßİı😀ﬀ́​日本"],
} as const;

const anyCodePoint = (r: () => number): string => {
  const plane = r();
  const cp =
    plane < 0.4
      ? intBetween(r, 0, 0x7f)
      : plane < 0.8
        ? intBetween(r, 0x80, 0x2fff)
        : plane < 0.95
          ? intBetween(r, 0x3000, 0xffff)
          : intBetween(r, 0x10000, 0x1ffff);
  return cp >= 0xd800 && cp <= 0xdfff ? "?" : String.fromCodePoint(cp);
};

export const gen = {
  string(
    opts: { charset?: keyof typeof CHARSETS | "any"; maxLen?: number; edges?: boolean } = {},
  ): Gen {
    const charset = opts.charset ?? "unicode";
    const next = charset === "any" ? anyCodePoint : (r: () => number) => pick(r, CHARSETS[charset]);
    const maxLen = opts.maxLen ?? 16;
    return {
      edges: opts.edges === false ? [] : STRING_EDGES.map((v) => ({ t: "str", v })),
      sample: (r) => ({
        t: "str",
        v: Array.from({ length: intBetween(r, 0, maxLen) }, () => next(r)).join(""),
      }),
    };
  },
  int(opts: { min?: number; max?: number; edges?: boolean } = {}): Gen {
    const min = opts.min ?? -1_000_000;
    const max = opts.max ?? 1_000_000;
    const edges = [
      "0",
      "1",
      "-1",
      "2147483647",
      "-2147483648",
      "9007199254740991",
      "9007199254740993",
      "-9223372036854775808",
    ];
    return {
      edges:
        opts.edges === false
          ? []
          : edges
              .filter(
                (v) =>
                  (opts.min === undefined || BigInt(v) >= BigInt(Math.ceil(opts.min))) &&
                  (opts.max === undefined || BigInt(v) <= BigInt(Math.floor(opts.max))),
              )
              .map((v) => ({ t: "int", v })),
      sample: (r) => ({ t: "int", v: String(intBetween(r, min, max)) }),
    };
  },
  float(opts: { edges?: boolean; integral?: boolean } = {}): Gen {
    const edges = [
      0,
      -0,
      1,
      -1,
      0.1,
      0.5,
      1.5,
      2.5,
      1e21,
      1e-7,
      5e-324,
      1.7976931348623157e308,
      NaN,
      Infinity,
      -Infinity,
    ];
    const keep = (n: number) => opts.integral !== false || !Number.isInteger(n);
    return {
      edges: opts.edges === false ? [] : edges.filter(keep).map(floatWire),
      sample: (r) => {
        if (opts.integral === false) {
          for (let i = 0; i < 8; i++) {
            const n = sampleFloat(r);
            if (!Number.isInteger(n)) return floatWire(n);
          }
          return floatWire(0.5);
        }
        return floatWire(sampleFloat(r));
      },
    };
    function sampleFloat(r: () => number): number {
      const mode = r();
      if (mode < 0.3) return Math.round((r() - 0.5) * 2000) / 8;
      if (mode < 0.6) return (r() - 0.5) * 10 ** intBetween(r, -10, 25);
      return (r() - 0.5) * 1000;
    }
  },
  bool: (): Gen => ({ edges: [], sample: (r) => ({ t: "bool", v: r() < 0.5 }) }),
  nil: (): Gen => ({ edges: [{ t: "nil" }], sample: () => ({ t: "nil" }) }),
  sym(): Gen {
    const s = gen.string({ charset: "alpha", maxLen: 8, edges: false });
    return {
      edges: [{ t: "sym", v: "a" }],
      sample: (r) => ({ t: "sym", v: (s.sample(r) as { v: string }).v || "x" }),
    };
  },
  constant: (...values: Wire[]): Gen => ({ edges: values, sample: (r) => pick(r, values) }),
  oneOf(...gens: Gen[]): Gen {
    return { edges: gens.flatMap((g) => g.edges), sample: (r) => pick(r, gens).sample(r) };
  },
  array(of: Gen, maxLen = 5): Gen {
    return {
      edges: [
        { t: "arr", v: [] },
        ...of.edges.slice(0, 3).map((e) => ({ t: "arr" as const, v: [e] })),
      ],
      sample: (r) => ({
        t: "arr",
        v: Array.from({ length: intBetween(r, 0, maxLen) }, () => of.sample(r)),
      }),
    };
  },
  hash(key: Gen, value: Gen, maxLen = 4): Gen {
    return {
      edges: [{ t: "hash", v: [] }],
      sample: (r) => ({
        t: "hash",
        v: Array.from(
          { length: intBetween(r, 0, maxLen) },
          () => [key.sample(r), value.sample(r)] as [Wire, Wire],
        ),
      }),
    };
  },
  any(): Gen {
    return gen.oneOf(gen.nil(), gen.bool(), gen.int(), gen.float(), gen.string());
  },
};

export function generateCases(args: Gen[], count: number, seed: number): Wire[][] {
  const r = rng(seed);
  const cases: Wire[][] = [];
  const seen = new Set<string>();
  const push = (c: Wire[]) => {
    const key = JSON.stringify(c);
    if (seen.has(key) || cases.length >= count) return;
    seen.add(key);
    cases.push(c);
  };
  if (args.length === 0) return [[]];
  for (let i = 0; i < args.length; i++) {
    for (const e of args[i].edges) push(args.map((g, j) => (j === i ? e : g.sample(r))));
  }
  for (let tries = 0; cases.length < count && tries < count * 20; tries++)
    push(args.map((g) => g.sample(r)));
  return cases;
}
