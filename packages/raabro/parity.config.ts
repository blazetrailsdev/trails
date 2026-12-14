import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "raabro", version: "v1.4.0" }],
  units: [{ name: "raabro", tsRoot: "packages/raabro/lib", testRoot: "packages/raabro/test/" }],
} satisfies PackageParityConfig;
