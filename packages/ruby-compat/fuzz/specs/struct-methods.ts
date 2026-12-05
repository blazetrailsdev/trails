import { rbObjAsString as toS, rbInspect } from "../../lib/object.js";
import { rbStructInitialize, rstructGet, Struct } from "../../lib/struct.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

const Pair = Struct.new("a", "b");
const pair = (v: unknown[]) => new Pair(...v);
const Kw = Struct.new("a", "b", { keywordInit: true });
const kw = (v: unknown[]) =>
  Object.fromEntries(v.map((x, i): [string, unknown] => [["a", "b", "c"][i], x]));

const METHODS: Record<string, [(v: unknown[], w: unknown[]) => unknown, string]> = {
  new: [(v) => pair(v).toA(), "PAIR.new(*v).to_a"],
  members: [(v) => pair(v).members(), "PAIR.new(*v).members.map(&:to_s)"],
  to_h: [(v) => pair(v).toH(), "PAIR.new(*v).to_h.transform_keys(&:to_s)"],
  inspect: [(v) => rbInspect(pair(v)), "PAIR_ANON[0].new(*v).inspect"],
  inspect_nested: [
    (v, w) => rbInspect(new Pair(pair(v), pair(w))),
    "PAIR_ANON[0].new(PAIR_ANON[0].new(*v), PAIR_ANON[0].new(*w)).inspect",
  ],
  eq: [(v, w) => pair(v).equals(pair(w)), "PAIR.new(*v) == PAIR.new(*w)"],
  eql: [(v, w) => pair(v).eql(pair(w)), "PAIR.new(*v).eql?(PAIR.new(*w))"],
  hash_eq: [(v, w) => pair(v).hash() === pair(w).hash(), "PAIR.new(*v).hash == PAIR.new(*w).hash"],
  aref: [(v) => rstructGet(pair(v), 1), "PAIR.new(*v)[1]"],
  initialize: [
    (v, w) => {
      const s = pair(v);
      rbStructInitialize(s, w);
      return s.toA();
    },
    "s = PAIR.new(*v); s.send(:initialize, *w); s.to_a",
  ],
  dup: [
    (v, w) => pair(v).initializeCopy(pair(w)).toA(),
    "PAIR.new(*v).send(:initialize_copy, PAIR.new(*w)).to_a",
  ],
  writer: [
    (v, w) => {
      const s = pair(v);
      s.b = w[0] ?? null;
      return s.toA();
    },
    "s = PAIR.new(*v); s.b = w[0]; s.to_a",
  ],
  to_h_block: [
    (v) => pair(v).toH((k, x) => [`${k}!`, x]),
    'PAIR.new(*v).to_h { |k, x| ["#{k}!", x] }',
  ],
  to_s: [(v) => toS(pair(v)), "PAIR_ANON[0].new(*v).to_s"],
  keyword_init: [
    (v) => (v.length ? new Kw(kw(v)) : new Kw()).toA(),
    "KW.new(**v.each_with_index.to_h { |x, i| [%i[a b c][i], x] }).to_a",
  ],
  keyword_init_positional: [(v) => new Kw(...v).toA(), "KW.new(*v).to_a"],
  keyword_init_nil: [
    (v) => (v.length ? new Pair(kw(v)) : new Pair()).toA(),
    "(v.empty? ? PAIR.new : PAIR.new(v.each_with_index.to_h { |x, i| [%w[a b c][i], x] })).to_a",
  ],
  keyword_init_p: [
    () => [Kw.keywordInit(), Pair.keywordInit()],
    "[KW.keyword_init?, PAIR.keyword_init?]",
  ],
  reader: [(v) => (pair(v) as unknown as { b: unknown }).b, "PAIR.new(*v).b"],
};

const elem = gen.oneOf(
  gen.nil(),
  gen.int({ min: -2, max: 2 }),
  gen.float({ integral: false }),
  gen.string({ charset: "alpha", maxLen: 2 }),
);

export default defineSpec({
  name: "Struct methods",
  ts: (m: string, v: unknown[], w: unknown[]) => METHODS[m][0](v, w),
  rb: "->(m, v, w) { STRUCT_METHODS.fetch(m).call(v, w) }",
  rbSetup: `PAIR = Struct.new(:a, :b); KW = Struct.new(:a, :b, keyword_init: true); PAIR_ANON = [Struct.new(:a, :b)]; STRUCT_METHODS = {${Object.entries(
    METHODS,
  )
    .map(([k, [, rb]]) => `${JSON.stringify(k)} => ->(v, w) { ${rb} }`)
    .join(", ")}}`,
  args: [
    gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))),
    gen.array(elem, 3),
    gen.array(elem, 2),
  ],
  count: 2000,
});
