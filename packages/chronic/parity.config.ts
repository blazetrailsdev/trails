import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "chronic", version: "v0.10.2" }],
  units: [{ name: "chronic", tsRoot: "packages/chronic/lib", testRoot: "packages/chronic/test/" }],
} satisfies PackageParityConfig;
