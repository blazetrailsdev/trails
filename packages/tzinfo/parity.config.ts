import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "tzinfo", version: "v2.0.6" }],
  marks: ["unexported"],
  units: [{ name: "tzinfo", tsRoot: "packages/tzinfo/lib", testRoot: "packages/tzinfo/test/" }],
} satisfies PackageParityConfig;
