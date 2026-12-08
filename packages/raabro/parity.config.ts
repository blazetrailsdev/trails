import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "raabro", tsRoot: "packages/raabro/lib", testRoot: "packages/raabro/test/" }],
} satisfies PackageParityConfig;
