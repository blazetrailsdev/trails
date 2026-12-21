import { format } from "../../lib/kernel-format.js";
import { gen, rng, type Gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

const integer = gen.oneOf(
  gen.int({ min: -100_000, max: 100_000 }),
  gen.constant(
    ...["0", "-1", "2147483648", "-9007199254740993", "18446744073709551616"].map((v): Wire => ({
      t: "int",
      v,
    })),
  ),
);

const CONVERSIONS: Record<string, Gen> = {
  d: integer,
  i: integer,
  u: integer,
  o: integer,
  x: integer,
  X: integer,
  b: integer,
  B: integer,
  c: gen.int({ min: 32, max: 0x2fff, edges: false }),
  e: gen.float(),
  E: gen.float(),
  f: gen.float(),
  g: gen.float(),
  G: gen.float(),
  a: gen.float(),
  A: gen.float(),
  s: gen.oneOf(gen.string(), gen.int(), gen.nil()),
  p: gen.oneOf(gen.string(), gen.int(), gen.nil()),
};

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

const directive: Gen = {
  edges: [],
  sample(r) {
    const conv = pick(r, Object.keys(CONVERSIONS));
    const flags = [..."-+ 0#"].filter(() => r() < 0.2).join("");
    const width = r() < 0.5 ? String(Math.floor(r() * 13)) : "";
    const precision = r() < 0.4 ? `.${Math.floor(r() * 10)}` : "";
    const arg = CONVERSIONS[conv].sample(rng(Math.floor(r() * 2 ** 31)));
    if (r() < 0.15) {
      const fmt: Wire = { t: "str", v: `<%<v>${flags}${width}${precision}${conv}>` };
      return { t: "arr", v: [fmt, { t: "hash", v: [[{ t: "sym", v: "v" }, arg]] }] };
    }
    return { t: "arr", v: [{ t: "str", v: `<%${flags}${width}${precision}${conv}>` }, arg] };
  },
};

export default defineSpec({
  name: "Kernel#format",
  ts: (pair: [string, unknown]) =>
    typeof pair[1] === "object" && pair[1] !== null && "v" in pair[1]
      ? format(pair[0], { ":v": pair[1].v })
      : format(pair[0], pair[1]),
  rb: "->(pair) { format(*pair) }",
  args: [directive],
  count: 2000,
});
