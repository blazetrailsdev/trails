import { rbCheckToInt } from "../../lib/kernel-integer.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "rb_check_to_int",
  ts: (x: unknown) => rbCheckToInt(x),
  rb: "->(x) { Integer === x ? x : (x.respond_to?(:to_int) ? x.to_int : nil) }",
  args: [gen.any()],
});
