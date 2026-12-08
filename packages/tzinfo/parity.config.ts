import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "tzinfo", tsRoot: "packages/tzinfo/lib", testRoot: "packages/tzinfo/test/" }],
} satisfies PackageParityConfig;
