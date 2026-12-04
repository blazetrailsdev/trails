import { JSON as RbJSON } from "../../lib/json.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

const scalar = gen.oneOf(
  gen.nil(),
  gen.bool(),
  gen.int(),
  gen.float(),
  gen.string({ charset: "any" }),
  gen.string(),
);
const nested = gen.oneOf(scalar, gen.array(scalar), gen.hash(gen.string({ maxLen: 4 }), scalar));

export default defineSpec({
  name: "JSON.generate",
  ts: (x: unknown) => RbJSON.generate(x),
  rb: "->(x) { JSON.generate(x) }",
  args: [gen.oneOf(nested, gen.array(nested), gen.hash(gen.string({ maxLen: 4 }), nested))],
});
