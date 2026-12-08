import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "chronic", tsRoot: "packages/chronic/lib", testRoot: "packages/chronic/test/" }],
} satisfies PackageParityConfig;
