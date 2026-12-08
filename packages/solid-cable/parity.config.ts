import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "solid-cable", tsRoot: "packages/solid-cable/lib", testRoot: "packages/solid-cable/test/" }],
} satisfies PackageParityConfig;
