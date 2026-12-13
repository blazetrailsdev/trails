import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "solid_cache", version: "v1.0.10" }],
  units: [{ name: "solid-cache", tsRoot: "packages/solid-cache/lib", testRoot: "packages/solid-cache/test/" }],
} satisfies PackageParityConfig;
