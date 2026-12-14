import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "devise", version: "v5.0.4" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "devise", tsRoot: "packages/devise/lib", testRoot: "packages/devise/test/" }],
} satisfies PackageParityConfig;
