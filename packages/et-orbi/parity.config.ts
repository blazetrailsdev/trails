import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "et-orbi", version: "v1.4.0" }],
  units: [{ name: "et-orbi", tsRoot: "packages/et-orbi/lib", testRoot: "packages/et-orbi/test/" }],
} satisfies PackageParityConfig;
