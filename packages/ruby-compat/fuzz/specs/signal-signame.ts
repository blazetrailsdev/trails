import { signo2signm } from "../../lib/process-adapter.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Signal.signame",
  ts: (n: number) => signo2signm(n),
  rb: "->(n) { Signal.signame(n) }",
  args: [gen.int({ min: -2, max: 70, edges: false })],
});
