import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "solid-cache", tsRoot: "packages/solid-cache/lib", testRoot: "packages/solid-cache/test/" }],
} satisfies PackageParityConfig;
