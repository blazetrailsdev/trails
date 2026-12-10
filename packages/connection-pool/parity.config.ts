import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [
    {
      name: "connection-pool",
      tsRoot: "packages/connection-pool/lib",
      testRoot: "packages/connection-pool/test/",
      privates: true,
    },
  ],
} satisfies PackageParityConfig;
