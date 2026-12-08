import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "responders", tsRoot: "packages/responders/lib", testRoot: "packages/responders/test/" }],
} satisfies PackageParityConfig;
