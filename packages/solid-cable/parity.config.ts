import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "solid_cable", version: "v3.0.12" }],
  units: [{ name: "solid-cable", tsRoot: "packages/solid-cable/lib", testRoot: "packages/solid-cable/test/" }],
} satisfies PackageParityConfig;
