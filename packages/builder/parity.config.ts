import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "builder", version: "v3.3.0" }],
  units: [{ name: "builder", tsRoot: "packages/builder/lib", testRoot: "packages/builder/test/" }],
} satisfies PackageParityConfig;
