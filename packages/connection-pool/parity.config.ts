import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "connection_pool", version: "v3.0.3" }],
  units: [
    {
      name: "connection-pool",
      tsRoot: "packages/connection-pool/lib",
      testRoot: "packages/connection-pool/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  exempt: { inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
