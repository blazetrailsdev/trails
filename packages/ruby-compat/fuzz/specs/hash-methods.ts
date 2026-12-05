import { Hash } from "../../lib/hash.js";
import { rbInspect } from "../../lib/object.js";
import { rbHash } from "../../lib/rb-hash.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

type H = Hash<unknown, unknown>;
const toH = (pairs: [unknown, unknown][]): H => {
  const h = new Hash<unknown, unknown>();
  for (const [k, v] of pairs) h.store(k, v);
  return h;
};
const first = (h: H): unknown => [...h.keys()][0] ?? null;

const METHODS: Record<string, [(h: H, g: H) => unknown, string]> = {
  inspect: [(h) => rbInspect(h), "h.inspect"],
  to_a: [(h) => h.toA(), "h.to_a"],
  length: [(h) => h.length(), "h.length"],
  empty: [(h) => h.isEmpty(), "h.empty?"],
  eq: [(h, g) => h.equals(g), "h == g"],
  hash_eq: [(h, g) => rbHash(h) === rbHash(g), "h.hash == g.hash"],
  merge: [(h, g) => h.merge(g), "h.merge(g)"],
  update: [(h, g) => h.merge().update(g), "h.merge.update(g)"],
  replace: [(h, g) => h.merge().replace(g), "h.merge.replace(g)"],
  key: [(h, g) => h.isKey(first(g)), "h.key?(g.keys.first)"],
  include: [(h, g) => h.isInclude(first(g)), "h.include?(g.keys.first)"],
  member: [(h, g) => h.isMember(first(g)), "h.member?(g.keys.first)"],
  value: [(h, g) => h.hasValue([...g.values()][0] ?? null), "h.value?(g.values.first)"],
  key_of: [(h, g) => h.key([...g.values()][0] ?? null), "h.key(g.values.first)"],
  aref: [(h, g) => h.get(first(g)) ?? null, "h[g.keys.first]"],
  fetch: [(h, g) => h.fetch(first(g), "none"), "h.fetch(g.keys.first, 'none')"],
  fetch_values: [(h) => h.fetchValues(...h.keys()), "h.fetch_values(*h.keys)"],
  values_at: [(h, g) => h.valuesAt(...g.keys()), "h.values_at(*g.keys)"],
  slice: [(h, g) => h.slice(...g.keys()), "h.slice(*g.keys)"],
  except: [(h, g) => h.except(...g.keys()), "h.except(*g.keys)"],
  assoc: [(h, g) => h.assoc(first(g)), "h.assoc(g.keys.first)"],
  rassoc: [(h, g) => h.rassoc([...g.values()][0] ?? null), "h.rassoc(g.values.first)"],
  dig: [(h, g) => h.dig(first(g)), "h.dig(g.keys.first)"],
  invert: [(h) => h.invert(), "h.invert"],
  flatten: [(h) => h.flatten(), "h.flatten"],
  flatten2: [(h) => h.flatten(2), "h.flatten(2)"],
  flatten0: [(h) => h.flatten(0), "h.flatten(0)"],
  flattenneg: [(h) => h.flatten(-1), "h.flatten(-1)"],
  compact: [(h) => h.compact(), "h.compact"],
  compact_bang: [(h) => h.merge().compactBang(), "h.merge.compact!"],
  shift: [(h) => h.merge().shift() ?? null, "h.merge.shift"],
  delete: [(h, g) => h.merge().delete(first(g)), "h.merge.delete(g.keys.first)"],
  store: [(h, g) => h.merge().store(first(g), 1), "h.merge.tap { |x| x.store(g.keys.first, 1) }"],
  to_h: [(h) => h.toH(), "h.to_h"],
  transform_values: [(h) => h.transformValues((v) => [v]), "h.transform_values { |v| [v] }"],
  transform_keys: [(h) => h.transformKeys((k) => [k, "!"]), 'h.transform_keys { |k| [k, "!"] }'],
  delete_if: [
    (h) => h.merge().deleteIf((_k, v) => v == null),
    "h.merge.delete_if { |_k, v| v.nil? }",
  ],
  keep_if: [(h) => h.merge().keepIf((_k, v) => v == null), "h.merge.keep_if { |_k, v| v.nil? }"],
  reject_bang: [
    (h) => h.merge().rejectBang((_k, v) => v == null),
    "h.merge.reject! { |_k, v| v.nil? }",
  ],
  select_bang: [
    (h) => h.merge().selectBang((_k, v) => v == null),
    "h.merge.select! { |_k, v| v.nil? }",
  ],
  merge_bang: [(h, g) => h.merge().mergeBang(g), "h.merge.merge!(g)"],
  transform_keys_bang: [
    (h) => h.merge().transformKeysBang((k) => [k]),
    "h.merge.transform_keys! { |k| [k] }",
  ],
  transform_values_bang: [
    (h) => h.merge().transformValuesBang((v) => [v]),
    "h.merge.transform_values! { |v| [v] }",
  ],
  has_key: [(h, g) => h.hasKey(first(g)), "h.has_key?(g.keys.first)"],
  each: [
    (h) => {
      const out: unknown[] = [];
      h.each((k: unknown, v: unknown) => out.push([v, k]));
      return out;
    },
    "out = []; h.each { |k, v| out << [v, k] }; out",
  ],
  default: [
    (h, g) => {
      const u = h.merge();
      u.setDefault(first(g));
      return [u.default() ?? null, u.get(["missing"]) ?? null];
    },
    "u = h.merge; u.default = g.keys.first; [u.default, u[['missing']]]",
  ],
  to_hash: [(h) => h.toHash(), "h.to_hash"],
  freeze: [
    (h) => {
      const u = h.merge().freeze();
      return [
        u.isFrozen(),
        (() => {
          try {
            u.store(1, 1);
            return "stored";
          } catch (e) {
            return (e as Error).constructor.name;
          }
        })(),
      ];
    },
    "u = h.merge.freeze; [u.frozen?, (begin; u.store(1, 1); 'stored'; rescue => e; e.class.name; end)]",
  ],
  deconstruct_keys: [(h) => h.deconstructKeys(null), "h.deconstruct_keys(nil)"],
  compare_by_identity: [
    (h, g) => {
      const u = h.merge().compareByIdentity();
      return [u.isCompareByIdentity(), u.isKey(first(g)), u.length()];
    },
    "u = h.merge.compare_by_identity; [u.compare_by_identity?, u.key?(g.keys.first), u.length]",
  ],
};

const value = gen.oneOf(gen.nil(), gen.int({ min: -3, max: 3 }), gen.string({ maxLen: 2 }));
const key = gen.oneOf(
  gen.string({ charset: "alpha", maxLen: 1 }),
  gen.int({ min: -2, max: 2, edges: false }),
  gen.nil(),
  gen.array(gen.int({ min: 0, max: 2, edges: false }), 2),
);
const entry = gen.oneOf(value, gen.array(value, 2));
const hash = gen.array(
  { edges: [], sample: (r) => ({ t: "arr", v: [key.sample(r), entry.sample(r)] }) },
  4,
);

export default defineSpec({
  name: "Hash methods",
  ts: (m: string, h: [unknown, unknown][], g: [unknown, unknown][]) =>
    METHODS[m][0](toH(h), toH(g)),
  rb: "->(m, h, g) { HASH_METHODS.fetch(m).call(h.to_h, g.to_h) }",
  rbSetup: `HASH_METHODS = {${Object.entries(METHODS)
    .map(([k, [, rb]]) => `${JSON.stringify(k)} => ->(h, g) { ${rb} }`)
    .join(", ")}}`,
  args: [gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))), hash, hash],
  count: 2000,
});
