import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "strong-migrations", version: "v3.0.0" }],
  units: [
    {
      name: "strong-migrations",
      tsRoot: "packages/strong-migrations/lib",
      testRoot: "packages/strong-migrations/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
