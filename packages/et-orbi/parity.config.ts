import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "et-orbi", tsRoot: "packages/et-orbi/lib", testRoot: "packages/et-orbi/test/" }],
} satisfies PackageParityConfig;
