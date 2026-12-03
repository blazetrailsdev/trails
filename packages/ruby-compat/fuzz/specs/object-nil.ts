import { isNil } from "../../lib/object.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Object#nil?",
  ts: (x: unknown) => isNil(x),
  rb: "->(x) { x.nil? }",
  args: [gen.any()],
});
